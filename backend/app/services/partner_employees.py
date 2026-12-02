"""Read-only employee list for partner systems (e.g. HIMS). Never includes wages, bank details or photos."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Employee, Employer
from app.services.notify import audit


def list_employees(db: Session, actor: str, limit: int, offset: int, status: str | None, updated_since=None) -> dict:
    q = select(Employee, Employer).join(Employer, Employer.id == Employee.employer_id)
    if status:
        q = q.where(Employee.status == status)
    if updated_since:
        q = q.where(func.coalesce(Employee.updated_at, Employee.created_at) >= updated_since)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.execute(q.order_by(Employee.id.desc()).limit(limit).offset(offset)).all()
    items = [{
        'id': e.id, 'worker_no': e.worker_no, 'worker_no_digits': e.worker_no_digits, 'full_name': e.full_name,
        'father_name': e.father_name, 'gender': e.gender, 'cnic': e.cnic, 'date_of_birth': e.date_of_birth,
        'mobile': e.mobile, 'designation': e.designation, 'employment_type': e.employment_type, 'date_joined': e.date_joined,
        'status': e.status, 'company_name': emp.name, 'company_city': emp.district, 'company_address': emp.address, 'city': e.city, 'current_address': e.current_address,
        'permanent_address': e.permanent_address, 'bank_name': e.bank_name, 'bank_branch': e.bank_branch, 'iban': e.iban,
        'created_at': e.created_at, 'updated_at': e.updated_at or e.created_at,
    } for e, emp in rows]
    audit(db, actor, 'employees.listed', 'employee', 'bulk', {'limit': limit, 'offset': offset, 'returned': len(items)})
    db.commit()
    return {'total': total, 'limit': limit, 'offset': offset, 'items': items}
