"""Partner systems (pharmacies, hospital HMIS): check whether a worker or family member is covered by ESSI.

Send the partner key issued by ESSI in the X-API-Key header. The number can be written either way:
    GET /api/v1/eligibility/W-26-102-004573-6        or  /api/v1/eligibility/261020045736        (worker)
    GET /api/v1/eligibility/W-26-102-004573-6-02     or  /api/v1/eligibility/26102004573602      (family member 02)
    GET /api/v1/eligibility/42101-5550001-1                                                     (CNIC)
"""
from datetime import datetime

from fastapi import APIRouter, HTTPException, Query

from app.api.deps import DB, CurrentPartner
from app.schemas.partner import EligibilityOut, PartnerEmployeePage, PartnerWorkerOut
from app.services import eligibility, partner_employees

router = APIRouter(prefix='/eligibility', tags=['Partners – eligibility'])


@router.get('/{number:path}', response_model=EligibilityOut)
def check_eligibility(number: str, partner: CurrentPartner, db: DB):
    """Who the person is and whether they are covered today. Accepts a worker number (W-26-102-004573-6 or 261020045736),
    a family member's number (W-26-102-004573-6/02, W-26-102-004573-6-02 or 26102004573602) or a CNIC."""
    return eligibility.check(db, number, f'partner:{partner.id}:{partner.name}'[:120])


employees_router = APIRouter(prefix='/partner/employees', tags=['Partners – employees (HIMS)'])


@employees_router.get('', response_model=PartnerEmployeePage)
def list_employees(partner: CurrentPartner, db: DB, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0),
                   status: str | None = Query(None, description='Active | Inactive …'),
                   updated_since: datetime | None = Query(None, description='Only records added or changed on/after this time (ISO 8601)')):
    """Employee records, newest first, page by page. Only partner keys of type HMIS may call this."""
    if partner.kind != 'HMIS':
        raise HTTPException(403, 'This key is not allowed to read employee data.')
    return partner_employees.list_employees(db, f'partner:{partner.id}:{partner.name}'[:120], limit, offset, status, updated_since)


@employees_router.get('/{number:path}', response_model=PartnerWorkerOut)
def worker_details(number: str, partner: CurrentPartner, db: DB):
    """Complete record of one worker by Worker ID (261020045736) or CNIC (42101-5550001-1). HMIS and Pharmacy keys."""
    if partner.kind not in ('HMIS', 'Pharmacy'):
        raise HTTPException(403, 'This key is not allowed to read worker details.')
    return partner_employees.worker_details(db, number, f'partner:{partner.id}:{partner.name}'[:120])
