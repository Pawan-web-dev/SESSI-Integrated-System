"""Directorates (managed by the super admin): their code, name, the districts they serve, and whether they are active.

A Directorate is never deleted: its establishments keep its code in their EIN for life. To stop using one, make it inactive: its staff can no
longer sign in and no new registration is assigned to it.
"""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AdminUser, Directorate, DirectorateDistrict, Employee, Employer, RegistrationApplication
from app.models.employer import PENDING
from app.schemas.super_admin import DirectorateIn, DirectorateUpdateIn
from app.services.errors import NotFound, ServiceError
from app.services.master_data import SINDH_DIVISIONS
from app.services.notify import audit

KNOWN_DISTRICTS = {d for districts in SINDH_DIVISIONS.values() for d in districts}


def _counts(db: Session) -> tuple[dict[str, int], dict[str, int], dict[str, int], dict[str, int]]:
    """Per Directorate code: establishments, pending applications, employees, staff accounts."""
    establishments = dict(db.execute(select(Employer.directorate_code, func.count()).group_by(Employer.directorate_code)).all())
    pending = dict(db.execute(select(Employer.directorate_code, func.count()).select_from(RegistrationApplication)
                              .join(Employer, Employer.id == RegistrationApplication.employer_id)
                              .where(RegistrationApplication.status == PENDING).group_by(Employer.directorate_code)).all())
    employees = dict(db.execute(select(Employer.directorate_code, func.count()).select_from(Employee)
                                .join(Employer, Employer.id == Employee.employer_id).group_by(Employer.directorate_code)).all())
    staff = dict(db.execute(select(AdminUser.directorate_code, func.count()).where(AdminUser.directorate_code.is_not(None))
                            .group_by(AdminUser.directorate_code)).all())
    return establishments, pending, employees, staff


def list_directorates(db: Session) -> list[dict]:
    establishments, pending, _, staff = _counts(db)
    return [{'code': d.code, 'name': d.name, 'active': d.active, 'districts': [x.district for x in d.districts],
             'establishments': establishments.get(d.code, 0), 'pending_applications': pending.get(d.code, 0), 'staff': staff.get(d.code, 0)}
            for d in db.scalars(select(Directorate).order_by(Directorate.code))]


def _one(db: Session, code: str) -> dict:
    db.expire_all()  # the session keeps loaded objects after a commit: re-read the district links that were just changed
    return next(r for r in list_directorates(db) if r['code'] == code)


def get(db: Session, code: str) -> Directorate:
    row = db.get(Directorate, code)
    if not row:
        raise NotFound('Directorate not found.')
    return row


def _check_districts(db: Session, code: str, districts: list[str]) -> list[str]:
    clean = list(dict.fromkeys(d.strip() for d in districts if d.strip()))
    unknown = [d for d in clean if d not in KNOWN_DISTRICTS]
    if unknown:
        raise ServiceError('Unknown district: ' + ', '.join(unknown) + '.')
    for d in clean:
        owner = db.get(DirectorateDistrict, d)
        if owner and owner.directorate_code != code:
            raise ServiceError(f'{d} already belongs to the Directorate {owner.directorate_code} ({owner.directorate.name}). Remove it there first.', 409)
    return clean


def _set_districts(db: Session, row: Directorate, districts: list[str]) -> None:
    keep = set(districts)
    for link in list(row.districts):
        if link.district not in keep:
            db.delete(link)
    have = {link.district for link in row.districts}
    for d in districts:
        if d not in have:
            db.add(DirectorateDistrict(district=d, directorate_code=row.code))


def create(db: Session, admin: AdminUser, data: DirectorateIn) -> dict:
    if db.get(Directorate, data.code):
        raise ServiceError(f'A Directorate with code {data.code} already exists.', 409)
    name = data.name.strip()
    if db.scalars(select(Directorate.code).where(func.lower(Directorate.name) == name.lower())).first():
        raise ServiceError('A Directorate with this name already exists.', 409)
    districts = _check_districts(db, data.code, data.districts)
    row = Directorate(code=data.code, name=name, active=True)
    db.add(row)
    db.flush()
    _set_districts(db, row, districts)
    audit(db, f'admin:{admin.username}', 'directorate.created', 'directorate', row.code, {'name': name, 'districts': districts})
    db.commit()
    return _one(db, row.code)


def update(db: Session, admin: AdminUser, code: str, data: DirectorateUpdateIn) -> dict:
    row = get(db, code)
    changes: dict = {}
    if data.name is not None and data.name.strip() != row.name:
        name = data.name.strip()
        if db.scalars(select(Directorate.code).where(func.lower(Directorate.name) == name.lower(), Directorate.code != code)).first():
            raise ServiceError('A Directorate with this name already exists.', 409)
        row.name = changes['name'] = name
    if data.active is not None and data.active != row.active:
        row.active = changes['active'] = data.active
    if data.districts is not None:
        districts = _check_districts(db, code, data.districts)
        _set_districts(db, row, districts)
        changes['districts'] = districts
    if changes:
        audit(db, f'admin:{admin.username}', 'directorate.updated', 'directorate', code, changes)
        db.commit()
    return _one(db, code)
