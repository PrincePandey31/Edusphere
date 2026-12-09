import csv
import io
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Key = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Choice = Annotated[str, StringConstraints(pattern=r'^[A-Z]$')]
Points = Annotated[int, Field(ge=1, le=1000)]
Percent = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


class Contract(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Question(Contract):
    id: Key
    options: list[Choice] = Field(min_length=2, max_length=26)
    correctKey: Choice
    points: Points

    @model_validator(mode='after')
    def valid_options(self):
        if len(set(self.options)) != len(self.options) or self.correctKey not in self.options:
            raise ValueError('Invalid question options')
        return self


class MCQRequest(Contract):
    questions: list[Question] = Field(min_length=1, max_length=50)
    answers: dict[Key, Choice] = Field(max_length=50)
    passPercent: int = Field(ge=1, le=100, default=70)

    @model_validator(mode='after')
    def valid_answers(self):
        questions = {q.id: q for q in self.questions}
        if len(questions) != len(self.questions) or any(k not in questions or v not in questions[k].options for k, v in self.answers.items()):
            raise ValueError('Invalid question or answer')
        return self


class Grade(Contract):
    earned: int
    total: int
    percent: float
    passed: bool


def grade(earned: int, total: int, threshold: int) -> Grade:
    hundredths = earned * 10000 // total
    return Grade(earned=earned, total=total, percent=hundredths / 100, passed=hundredths >= threshold * 100)


def grade_mcq(data: MCQRequest) -> Grade:
    return grade(sum(q.points for q in data.questions if data.answers.get(q.id) == q.correctKey), sum(q.points for q in data.questions), data.passPercent)


class Criterion(Contract):
    id: Key
    maxPoints: Points
    points: int = Field(ge=0, le=1000)

    @model_validator(mode='after')
    def valid_points(self):
        if self.points > self.maxPoints:
            raise ValueError('Points exceed maximum')
        return self


class RubricRequest(Contract):
    criteria: list[Criterion] = Field(min_length=1, max_length=30)

    @model_validator(mode='after')
    def unique_criteria(self):
        if len({c.id for c in self.criteria}) != len(self.criteria):
            raise ValueError('Duplicate criterion')
        return self


def grade_rubric(data: RubricRequest) -> Grade:
    return grade(sum(c.points for c in data.criteria), sum(c.maxPoints for c in data.criteria), 70)


class LearnerRow(Contract):
    enrollmentId: Key
    requiredLessons: int = Field(ge=0, le=100000)
    completedRequired: int = Field(ge=0, le=100000)
    averageScore: Percent | None = None
    daysSinceActivity: int = Field(ge=0, le=100000)
    status: Literal['ACTIVE', 'COMPLETED']

    @model_validator(mode='after')
    def valid_progress(self):
        if self.completedRequired > self.requiredLessons:
            raise ValueError('Completed exceeds required')
        return self


class CohortRequest(Contract):
    learners: list[LearnerRow] = Field(max_length=1000)

    @model_validator(mode='after')
    def unique_enrollments(self):
        if len({r.enrollmentId for r in self.learners}) != len(self.learners):
            raise ValueError('Duplicate enrollment')
        return self


def learner_report(row: LearnerRow):
    progress = round(100 * row.completedRequired / row.requiredLessons, 2) if row.requiredLessons else 0.0
    reasons = []
    if row.status == 'ACTIVE':
        if progress < 50 and row.daysSinceActivity >= 7:
            reasons.append('LOW_PROGRESS_AND_INACTIVITY')
        if row.averageScore is not None and row.averageScore < 50:
            reasons.append('LOW_ASSESSMENT_SCORE')
    return {'enrollmentId': row.enrollmentId, 'progress': progress, 'averageScore': row.averageScore, 'status': row.status, 'atRisk': bool(reasons), 'reasons': reasons}


def cohort_report(data: CohortRequest):
    rows = [learner_report(r) for r in data.learners]
    n = len(rows)
    completed = sum(r['status'] == 'COMPLETED' for r in rows)
    scores = [r['averageScore'] for r in rows if r['averageScore'] is not None]
    return {'enrollmentCount': n, 'completedCount': completed, 'completionRate': round(100 * completed / n, 2) if n else 0.0, 'averageProgress': round(sum(r['progress'] for r in rows) / n, 2) if n else 0.0, 'averageAssessmentScore': round(sum(scores) / len(scores), 2) if scores else None, 'atRiskCount': sum(r['atRisk'] for r in rows), 'learners': rows}


class CsvRequest(Contract):
    content: str = Field(min_length=1, max_length=200000)


def validate_csv(content: str):
    reader = csv.DictReader(io.StringIO(content.lstrip('\ufeff'), newline=''), strict=True)
    if reader.fieldnames != ['email', 'name']:
        raise ValueError('Expected email,name header')
    accepted, errors, seen = [], [], set()
    for number, row in enumerate(reader, start=2):
        if number > 1001:
            raise ValueError('Maximum 1000 rows')
        email = (row.get('email') or '').strip().lower()
        name = (row.get('name') or '').strip()
        import re
        if None in row or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email) or len(email) > 254 or not name or len(name) > 160 or name[0] in '=+-@' or email[0] in '=+-@':
            errors.append({'row': number, 'reason': 'INVALID_ROW'})
        elif email in seen:
            errors.append({'row': number, 'reason': 'DUPLICATE_EMAIL'})
        else:
            seen.add(email)
            accepted.append({'email': email, 'name': name})
    return {'accepted': accepted, 'errors': errors}


class CertificateRequest(Contract):
    serial: Key
    learnerName: Key
    courseTitle: Annotated[str, StringConstraints(min_length=1, max_length=160)]
    issuedAt: Annotated[str, StringConstraints(min_length=1, max_length=40)]

    @model_validator(mode='after')
    def valid_date(self):
        from datetime import datetime
        value = datetime.fromisoformat(self.issuedAt.replace('Z', '+00:00'))
        if value.tzinfo is None:
            raise ValueError('Timezone required')
        return self
