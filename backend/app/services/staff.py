"""Staff accounts (managed by the super admin): who may sign in to the Directorate and head-office portals.

The super admin creates an account and receives a temporary password ONCE. The new user must choose their own password at the first
sign-in (AdminUser.must_change_password). Passwords are never stored or shown again; a forgotten one is replaced with `reset_password`.
"""
import secrets
import string

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.roles import ASSIGNABLE_ROLES, Role
from app.core.security import hash_password
from app.db.base import as_utc, utcnow
from app.models import AdminUser, Directorate
from app.schemas.super_admin import StaffIn, StaffUpdateIn
from app.services.errors import NotFound, ServiceError
from app.services.formatting import format_mobile
from app.services.notify import audit


def temporary_password() -> str:
    """12 characters with a capital letter, a lower-case letter and a digit (the portal's password rule), without look-alike characters."""
    upper, lower, digits = 'ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789'
    chars = [secrets.choice(upper), secrets.choice(lower), secrets.choice(digits)] + [secrets.choice(upper + lower + digits) for _ in range(9)]
    secrets.SystemRandom().shuffle(chars)
    return ''.join(chars)


def view(row: AdminUser) -> dict:
    return {'id': row.id, 'username': row.username, 'full_name': row.full_name, 'role': row.role, 'directorate_code': row.directorate_code,
            'directorate_name': row.directorate.name if row.directorate else None, 'email': row.email, 'mobile': row.mobile, 'active': row.active,
            'must_change_password': row.must_change_password, 'locked': bool(row.locked_until and as_utc(row.locked_until) > utcnow()),
            'last_login_at': row.last_login_at, 'created_at': row.created_at}


def _email(db: Session, email: str, except_id: int | None = None) -> str:
    clean = email.strip().lower()
    taken = db.scalars(select(AdminUser.id).where(AdminUser.email == clean)).first()
    if taken and taken != except_id:
        raise ServiceError('This e-mail address is already used by another account.', 409)
    return clean


def _mobile(value: str | None) -> str | None:
    if not value or not value.strip():
        return None
    formatted = format_mobile(value)
    if not formatted:
        raise ServiceError('Enter a valid mobile number, for example 0300-1234567.')
    return formatted


def list_staff(db: Session, directorate_code: str | None = None) -> list[dict]:
    stmt = select(AdminUser).order_by(AdminUser.role, AdminUser.username)
    if directorate_code:
        stmt = stmt.where(AdminUser.directorate_code == directorate_code)
    return [view(r) for r in db.scalars(stmt)]


def _get(db: Session, staff_id: int) -> AdminUser:
    row = db.get(AdminUser, staff_id)
    if not row:
        raise NotFound('Account not found.')
    if row.role == Role.SUPER_ADMIN:  # super admins are managed from the command line only
        raise ServiceError('A super admin account cannot be changed here.', 403)
    return row


def _directorate(db: Session, code: str | None) -> Directorate:
    row = db.get(Directorate, code or '')
    if not row:
        raise ServiceError('Choose the Directorate this account belongs to.')
    if not row.active:
        raise ServiceError(f'{row.name} is not active.', 409)
    return row


def create(db: Session, actor: AdminUser, data: StaffIn) -> tuple[dict, str]:
    username = data.username.strip().lower()
    if data.role not in ASSIGNABLE_ROLES:
        raise ServiceError('Role must be one of: ' + ', '.join(ASSIGNABLE_ROLES) + '.')
    if db.scalars(select(AdminUser.id).where(AdminUser.username == username)).first():
        raise ServiceError('This username is already taken.', 409)
    code = None
    if data.role == Role.DIRECTORATE:
        code = _directorate(db, data.directorate_code).code
    elif data.directorate_code:
        raise ServiceError('Only a Directorate account belongs to a Directorate.')
    email = _email(db, str(data.email))
    mobile = _mobile(data.mobile)
    password = temporary_password()
    row = AdminUser(username=username, full_name=data.full_name.strip(), role=data.role, directorate_code=code, active=True, email=email, mobile=mobile,
                    password_hash=hash_password(password), must_change_password=True)
    db.add(row)
    db.flush()
    audit(db, f'admin:{actor.username}', 'staff.created', 'admin_user', row.id, {'username': username, 'role': data.role, 'directorate': code})
    db.commit()
    return view(row), password


def update(db: Session, actor: AdminUser, staff_id: int, data: StaffUpdateIn) -> dict:
    row = _get(db, staff_id)
    changes: dict = {}
    if data.full_name is not None and data.full_name.strip() != row.full_name:
        row.full_name = changes['full_name'] = data.full_name.strip()
    if data.active is not None and data.active != row.active:
        if row.id == actor.id and not data.active:
            raise ServiceError('You cannot deactivate your own account.')
        row.active = changes['active'] = data.active
    if data.email is not None and data.email.lower() != (row.email or ''):
        row.email = changes['email'] = _email(db, str(data.email), row.id)
    if data.mobile is not None and (_mobile(data.mobile) != row.mobile):
        row.mobile = changes['mobile'] = _mobile(data.mobile)
    if data.directorate_code is not None and data.directorate_code != row.directorate_code:
        if row.role != Role.DIRECTORATE:
            raise ServiceError('Only a Directorate account belongs to a Directorate.')
        row.directorate_code = changes['directorate'] = _directorate(db, data.directorate_code).code
    if changes:
        audit(db, f'admin:{actor.username}', 'staff.updated', 'admin_user', row.id, changes)
        db.commit()
    return view(row)


def reset_password(db: Session, actor: AdminUser, staff_id: int) -> tuple[dict, str]:
    row = _get(db, staff_id)
    password = temporary_password()
    row.password_hash = hash_password(password)
    row.must_change_password = True
    row.password_changed_at = utcnow()  # any session the person still has is signed out
    row.failed_logins, row.locked_until = 0, None
    audit(db, f'admin:{actor.username}', 'staff.password_reset', 'admin_user', row.id, {'username': row.username})
    db.commit()
    return view(row), password


def unlock(db: Session, actor: AdminUser, staff_id: int) -> dict:
    """Lift the sign-in lock (too many wrong passwords) without waiting for it to end."""
    row = _get(db, staff_id)
    row.failed_logins, row.locked_until = 0, None
    audit(db, f'admin:{actor.username}', 'staff.unlocked', 'admin_user', row.id, {'username': row.username})
    db.commit()
    return view(row)
