"""Data scope: which establishments a signed-in staff member may see.

Every admin endpoint receives a Scope (from `CurrentScope` in app/api/deps.py) and passes it to the service. A Directorate's staff get
a limited scope (their Directorate's establishments only); head office and the super admin get ALL. Anything outside the scope behaves
as if it did not exist (404), so ids cannot be probed.

    scope.employers(select(Employer))        # keep only the establishments in scope
    scope.employer_ids()                     # sub-query of the establishment ids in scope, or None when unlimited
    scope.require(employer)                  # the establishment, or NotFound when it is out of scope
"""
from dataclasses import dataclass

from sqlalchemy import Select, select

from app.core.roles import Role
from app.models import AdminUser, Employer
from app.services.errors import NotFound, ServiceError


@dataclass(frozen=True)
class Scope:
    directorate_code: str | None = None  # None = every Directorate

    @property
    def limited(self) -> bool:
        return self.directorate_code is not None

    def allows_directorate(self, code: str | None) -> bool:
        return not self.limited or code == self.directorate_code

    def allows(self, employer: Employer | None) -> bool:
        return employer is not None and self.allows_directorate(employer.directorate_code)

    def require(self, employer: Employer | None, what: str = 'Establishment') -> Employer:
        if not self.allows(employer):
            raise NotFound(f'{what} not found.')
        return employer  # type: ignore[return-value]

    def employers(self, stmt: Select) -> Select:
        """`stmt` selects from Employer: keep only the establishments in scope."""
        return stmt.where(Employer.directorate_code == self.directorate_code) if self.limited else stmt

    def employer_ids(self) -> Select | None:
        return select(Employer.id).where(Employer.directorate_code == self.directorate_code) if self.limited else None


ALL = Scope()


def scope_of(admin: AdminUser) -> Scope:
    if admin.role != Role.DIRECTORATE:
        return ALL
    if not admin.directorate_code:  # fail closed: a Directorate account without a Directorate sees nothing, never everything
        raise ServiceError('Your account is not assigned to a Directorate. Please contact the super admin.', 403)
    return Scope(admin.directorate_code)
