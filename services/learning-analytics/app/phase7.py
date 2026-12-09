import csv
import hmac
import os
from fastapi import APIRouter, Depends, Header, HTTPException
from .calculations import (MCQRequest, RubricRequest, CohortRequest, CsvRequest, CertificateRequest, Grade, grade_mcq, grade_rubric, cohort_report, validate_csv)


def authorize(x_internal_token: str = Header(default='')):
    token = os.getenv('ANALYTICS_INTERNAL_TOKEN', '')
    if not token:
        raise HTTPException(503, 'Analytics service not configured')
    if not hmac.compare_digest(token.encode(), x_internal_token.encode()):
        raise HTTPException(401, 'Unauthorized')


router = APIRouter(prefix='/v1', dependencies=[Depends(authorize)])


@router.post('/grading/mcq', response_model=Grade)
def mcq(data: MCQRequest):
    return grade_mcq(data)


@router.post('/grading/rubric', response_model=Grade)
def rubric(data: RubricRequest):
    return grade_rubric(data)


@router.post('/analytics/cohort')
def cohort(data: CohortRequest):
    return cohort_report(data)


@router.post('/imports/learners/validate')
def csv_import(data: CsvRequest):
    try:
        return validate_csv(data.content)
    except (ValueError, csv.Error):
        raise HTTPException(400, 'Invalid CSV file') from None


@router.post('/certificates/prepare')
def certificate(data: CertificateRequest):
    return {**data.model_dump(), 'template': 'edusphere-completion-v1', 'previewOnly': True}
