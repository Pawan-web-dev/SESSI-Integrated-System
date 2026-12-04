"""Shared FastAPI dependencies: database session and the signed-in employer / admin."""
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Security, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.roles import HEAD_OFFICE_ROLES, Role
from app.core.security import decode_token
from app.db.base import as_utc
from app.db.session import get_db
from app.models import AdminUser, Employer, EmployerUser, PartnerKey
from app.models.employer import APPROVED
from app.services import partner_keys
from app.services.scope import Scope, scope_of

DB = Annotated[Session, Depends(get_db)]
bearer = HTTPBearer(auto_error=False)
api_key = APIKeyHeader(name='X-API-Key', auto_error=False, description='Partner key issued by ESSI (Admin panel → Partner access)')


def _payload(credentials: HTTPAuthorizationCredentials | None, kind: str) -> dict:
    payload = decode_token(credentials.credentials, kind) if credentials else None
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Please sign in again.', headers={'WWW-Authenticate': 'Bearer'})
    return payload


@dataclass
class EmployerSession:
    user: EmployerUser
    employer: Employer

    @property
    def actor(self) -> str:
        return f'employer:{self.employer.ein}'


def current_employer(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> EmployerSession:
    payload = _payload(credentials, 'employer')
    user = db.get(EmployerUser, int(payload['sub']))
    if not user or user.employer.status != APPROVED:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Please sign in again.')
    return EmployerSession(user=user, employer=user.employer)


def current_admin_any_state(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> AdminUser:
    """The signed-in staff member, even when they still have to choose a new password (used by the profile and change-password calls)."""
    payload = _payload(credentials, 'admin')
    admin = db.get(AdminUser, int(payload['sub']))
    if not admin or not admin.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Please sign in again.')
    if admin.password_changed_at and int(payload.get('iat', 0)) < int(as_utc(admin.password_changed_at).timestamp()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Your password was changed. Please sign in again.')
    if admin.role == Role.DIRECTORATE and not (admin.directorate and admin.directorate.active):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Your Directorate is not active. Please contact the super admin.')
    return admin


def current_admin(admin: Annotated[AdminUser, Depends(current_admin_any_state)]) -> AdminUser:
    """The signed-in staff member. A new or reset account must choose its own password before anything else."""
    if admin.must_change_password:
        raise HTTPException(status.HTTP_403_FORBIDDEN, 'Please choose a new password first.')
    return admin


def require_roles(*roles: str):
    """Dependency factory: only these roles may call the endpoint (403 for everyone else)."""

    def check(admin: Annotated[AdminUser, Depends(current_admin)]) -> AdminUser:
        if admin.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, 'Your role is not allowed to do this.')
        return admin

    return check


def current_scope(admin: Annotated[AdminUser, Depends(current_admin)]) -> Scope:
    """The establishments this staff member may see (see app/services/scope.py)."""
    return scope_of(admin)


def current_partner(db: DB, key: Annotated[str | None, Security(api_key)]) -> PartnerKey:
    partner = partner_keys.authenticate(db, key)
    if not partner:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'A valid partner key is needed in the X-API-Key header.')
    return partner


CurrentEmployer = Annotated[EmployerSession, Depends(current_employer)]
CurrentAdmin = Annotated[AdminUser, Depends(current_admin)]  # any staff role
CurrentAdminAnyState = Annotated[AdminUser, Depends(current_admin_any_state)]
CurrentScope = Annotated[Scope, Depends(current_scope)]
SuperAdmin = Annotated[AdminUser, Depends(require_roles(Role.SUPER_ADMIN))]
HeadOffice = Annotated[AdminUser, Depends(require_roles(*HEAD_OFFICE_ROLES))]  # not a Directorate's staff
CurrentPartner = Annotated[PartnerKey, Depends(current_partner)]


def admin_actor(admin: AdminUser) -> str:
    return f'admin:{admin.username}'
