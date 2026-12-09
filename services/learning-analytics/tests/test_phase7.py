import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)
headers = {'X-Internal-Token': 'test-only-token'}


@pytest.fixture(autouse=True)
def configure(monkeypatch):
    monkeypatch.setenv('ANALYTICS_INTERNAL_TOKEN', 'test-only-token')


def post(path, data):
    return client.post('/v1/' + path, json=data, headers=headers)


def exam():
    return {'questions': [{'id': 'q1', 'options': ['A', 'B'], 'correctKey': 'A', 'points': 2}, {'id': 'q2', 'options': ['A', 'B'], 'correctKey': 'B', 'points': 1}], 'answers': {'q1': 'A'}, 'passPercent': 70}


def test_mcq_floor_and_missing_answer():
    assert post('grading/mcq', exam()).json() == {'earned': 2, 'total': 3, 'percent': 66.66, 'passed': False}


def test_mcq_pass():
    data = exam(); data['answers']['q2'] = 'B'
    assert post('grading/mcq', data).json()['passed'] is True


def test_invalid_answer():
    data = exam(); data['answers']['q1'] = 'C'
    assert post('grading/mcq', data).status_code == 422


def test_duplicate_question():
    data = exam(); data['questions'].append(data['questions'][0])
    assert post('grading/mcq', data).status_code == 422


def test_rubric():
    assert post('grading/rubric', {'criteria': [{'id':'a','maxPoints':10,'points':9}]}).json()['percent'] == 90


def test_rubric_overflow():
    assert post('grading/rubric', {'criteria': [{'id':'a','maxPoints':10,'points':11}]}).status_code == 422


def test_cohort():
    rows = [{'enrollmentId':'a','requiredLessons':4,'completedRequired':1,'averageScore':40,'daysSinceActivity':8,'status':'ACTIVE'}, {'enrollmentId':'b','requiredLessons':4,'completedRequired':4,'averageScore':80,'daysSinceActivity':1,'status':'COMPLETED'}]
    result = post('analytics/cohort', {'learners':rows}).json()
    assert result['completionRate'] == 50 and result['averageProgress'] == 62.5 and result['averageAssessmentScore'] == 60 and result['atRiskCount'] == 1
    assert len(result['learners'][0]['reasons']) == 2


def test_empty_cohort():
    result = post('analytics/cohort', {'learners':[]}).json()
    assert result['completionRate'] == 0 and result['averageAssessmentScore'] is None


def test_invalid_progress():
    assert post('analytics/cohort', {'learners':[{'enrollmentId':'a','requiredLessons':1,'completedRequired':2,'daysSinceActivity':0,'status':'ACTIVE'}]}).status_code == 422


def test_csv_validation():
    result = post('imports/learners/validate', {'content':'email,name\nA@example.test,Alice\na@example.test,Alice\ninvalid,Bob\nb@example.test,=formula'}).json()
    assert result['accepted'] == [{'email':'a@example.test','name':'Alice'}] and len(result['errors']) == 3


def test_csv_wrong_header():
    assert post('imports/learners/validate', {'content':'wrong,header\na,b'}).status_code == 400


def test_certificate_preview():
    response = post('certificates/prepare', {'serial':'EDU-1','learnerName':'Demo Learner','courseTitle':'Python','issuedAt':'2026-12-09T00:00:00Z'})
    assert response.status_code == 200 and response.json()['previewOnly'] is True


def test_unauthorized():
    assert client.post('/v1/analytics/cohort', json={'learners':[]}).status_code == 401


def test_missing_configuration(monkeypatch):
    monkeypatch.delenv('ANALYTICS_INTERNAL_TOKEN')
    assert post('analytics/cohort', {'learners':[]}).status_code == 503
