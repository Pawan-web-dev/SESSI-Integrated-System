"""Super admin: Directorates and the staff accounts of the portals. Every call needs a super admin.

    GET  /super/overview                      the whole system at a glance
    GET/POST /super/directorates              list / create a Directorate
    PUT  /super/directorates/{code}           rename, activate or deactivate, change its districts
    GET/POST /super/staff                     list / create an account (the temporary password is returned once)
    PUT  /super/staff/{id}                    rename, activate or deactivate, move to another Directorate
    POST /super/staff/{id}/reset-password     a new temporary password (returned once)
    POST /super/staff/{id}/unlock             lift a sign-in lock

Partner API keys and the audit trail are the existing /admin/partner-keys and /admin/audit calls, which the super admin may use too.
"""
from fastapi import APIRouter, Query, status as http_status

from app.api.deps import DB, SuperAdmin
from app.schemas.super_admin import (
    DirectorateIn, DirectorateOut, DirectorateUpdateIn, StaffCreatedOut, StaffIn, StaffOut, StaffUpdateIn, SuperOverviewOut,
)
from app.services import directorates, staff, super_overview

router = APIRouter(prefix='/super')


@router.get('/overview', response_model=SuperOverviewOut, tags=['Super admin – overview'])
def overview(admin: SuperAdmin, db: DB):
    return super_overview.overview(db)


# ---------------------------------------------------------------- directorates
@router.get('/directorates', response_model=list[DirectorateOut], tags=['Super admin – directorates'])
def list_directorates(admin: SuperAdmin, db: DB):
    return directorates.list_directorates(db)


@router.post('/directorates', response_model=DirectorateOut, status_code=http_status.HTTP_201_CREATED, tags=['Super admin – directorates'])
def create_directorate(body: DirectorateIn, admin: SuperAdmin, db: DB):
    return directorates.create(db, admin, body)


@router.put('/directorates/{code}', response_model=DirectorateOut, tags=['Super admin – directorates'])
def update_directorate(code: str, body: DirectorateUpdateIn, admin: SuperAdmin, db: DB):
    return directorates.update(db, admin, code, body)


# ---------------------------------------------------------------- staff accounts
@router.get('/staff', response_model=list[StaffOut], tags=['Super admin – staff'])
def list_staff(admin: SuperAdmin, db: DB, directorate_code: str | None = Query(None, max_length=3)):
    return staff.list_staff(db, directorate_code)


@router.post('/staff', response_model=StaffCreatedOut, status_code=http_status.HTTP_201_CREATED, tags=['Super admin – staff'])
def create_staff(body: StaffIn, admin: SuperAdmin, db: DB):
    """Create an account. `temporary_password` is in this answer only: give it to the person, who must change it at first sign-in."""
    row, password = staff.create(db, admin, body)
    return StaffCreatedOut(**row, temporary_password=password)


@router.put('/staff/{staff_id}', response_model=StaffOut, tags=['Super admin – staff'])
def update_staff(staff_id: int, body: StaffUpdateIn, admin: SuperAdmin, db: DB):
    return staff.update(db, admin, staff_id, body)


@router.post('/staff/{staff_id}/unlock', response_model=StaffOut, tags=['Super admin – staff'])
def unlock_staff(staff_id: int, admin: SuperAdmin, db: DB):
    """Lift the sign-in lock of an account (too many wrong passwords)."""
    return staff.unlock(db, admin, staff_id)


@router.post('/staff/{staff_id}/reset-password', response_model=StaffCreatedOut, tags=['Super admin – staff'])
def reset_staff_password(staff_id: int, admin: SuperAdmin, db: DB):
    row, password = staff.reset_password(db, admin, staff_id)
    return StaffCreatedOut(**row, temporary_password=password)
