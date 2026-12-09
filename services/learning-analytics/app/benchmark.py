from time import perf_counter
from app.calculations import CohortRequest, cohort_report

rows = [{'enrollmentId': str(i), 'requiredLessons': 10, 'completedRequired': i % 11, 'averageScore': 60.0, 'daysSinceActivity': 8, 'status': 'ACTIVE'} for i in range(1000)]
start = perf_counter()
for _ in range(100):
    report = cohort_report(CohortRequest.model_validate({'learners': rows}))
    assert report['enrollmentCount'] == 1000
print(f'100 reports of 1000 synthetic learners: {(perf_counter()-start)*1000/100:.2f} ms/report (local calculation only)')
