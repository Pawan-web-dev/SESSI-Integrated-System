"""Read-only employee list for partner systems (e.g. HIMS). Never includes wages, bank details or photos."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Employee, Employer
from app.models.employer import APPROVED
from app.services import eligibility
from app.services.errors import NotFound
from app.services.notify import audit
from app.services.worker_no import member_worker_no, to_digits


def list_employees(db: Session, actor: str, limit: int, offset: int, status: str | None, updated_since=None) -> dict:
    q = select(Employee, Employer).join(Employer, Employer.id == Employee.employer_id)
    if status:
        q = q.where(Employee.status == status)
    if updated_since:
        q = q.where(func.coalesce(Employee.updated_at, Employee.created_at) >= updated_since)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.execute(q.order_by(Employee.id.desc()).limit(limit).offset(offset)).all()
    items = [{
        'id': e.id, 'worker_id': e.worker_no_digits, 'full_name': e.full_name,
        'father_name': e.father_name, 'gender': e.gender, 'cnic': e.cnic, 'date_of_birth': e.date_of_birth,
        'mobile': e.mobile, 'designation': e.designation, 'employment_type': e.employment_type, 'date_joined': e.date_joined,
        'status': e.status, 'company_name': emp.name, 'company_city': emp.district, 'company_address': emp.address, 'city': e.city, 'current_address': e.current_address,
        'permanent_address': e.permanent_address, 'bank_name': e.bank_name, 'bank_branch': e.bank_branch, 'iban': e.iban,
        'created_at': e.created_at, 'updated_at': e.updated_at or e.created_at,
    } for e, emp in rows]
    audit(db, actor, 'employees.listed', 'employee', 'bulk', {'limit': limit, 'offset': offset, 'returned': len(items)})
    db.commit()
    return {'total': total, 'limit': limit, 'offset': offset, 'items': items}


def _employment(e: Employee, emp: Employer) -> dict:
    return {'company_name': emp.name, 'company_city': emp.district, 'company_address': emp.address, 'designation': e.designation,
            'employment_type': e.employment_type, 'date_joined': e.date_joined, 'status': e.status, 'status_reason': e.status_reason}


def worker_details(db: Session, value: str, actor: str) -> dict:
    """Complete record of one worker, found by Worker ID (261020045736, a family member's 14-digit ID) or CNIC."""
    worker, member = eligibility._find(db, value)
    employments = sorted(worker.employments, key=lambda e: e.id, reverse=True)
    if not employments:
        raise NotFound('No worker has this number.')
    employers = {e.employer_id: db.get(Employer, e.employer_id) for e in employments}
    latest = employments[0]
    active = [e for e in employments if e.status == 'Active' and employers[e.employer_id].status == APPROVED]
    eligible = bool(active)
    reason = ('Covered: currently employed with a registered establishment.' if eligible else
              f'Not covered: the worker is not currently employed with a registered establishment (last status: {latest.status}).')
    family = {}
    for e in employments:
        for d in e.dependents:
            if d.member_no and d.member_no not in family:
                family[d.member_no] = {'family_id': to_digits(member_worker_no(worker.worker_no, d.member_no)), 'name': d.name,
                                       'relation': d.relation, 'cnic': d.cnic, 'date_of_birth': d.date_of_birth, 'gender': d.gender,
                                       'photo': d.photo}
    out = {
        'worker_id': to_digits(worker.worker_no), 'looked_up_id': to_digits(member_worker_no(worker.worker_no, member)) if member else None,
        'full_name': latest.full_name, 'father_name': latest.father_name, 'gender': latest.gender, 'cnic': worker.cnic,
        'date_of_birth': latest.date_of_birth, 'mobile': latest.mobile, 'city': latest.city, 'current_address': latest.current_address,
        'permanent_address': latest.permanent_address, 'bank_name': latest.bank_name, 'bank_branch': latest.bank_branch, 'iban': latest.iban,
        'photo': latest.photo, 'eligible': eligible, 'reason': reason, 'last_paid_month': eligibility._last_paid_month(db, [e.id for e in employments]),
        'employments': [_employment(e, employers[e.employer_id]) for e in employments],
        'family': [family[k] for k in sorted(family)],
    }
    audit(db, actor, 'worker.details_viewed', 'worker', worker.worker_no, {'looked_up': value[:40]})
    db.commit()
    return out
