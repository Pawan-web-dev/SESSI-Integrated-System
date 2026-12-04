"""Super admin dashboard: the whole system at a glance, one line per Directorate."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AdminUser, Directorate, PartnerKey
from app.services import directorates


def overview(db: Session) -> dict:
    establishments, pending, employees, staff = directorates._counts(db)  # noqa: SLF001 - same package, same numbers as the Directorates page
    rows = [{'code': d.code, 'name': d.name, 'active': d.active, 'establishments': establishments.get(d.code, 0),
             'pending_applications': pending.get(d.code, 0), 'employees': employees.get(d.code, 0), 'staff': staff.get(d.code, 0)}
            for d in db.scalars(select(Directorate).order_by(Directorate.code))]
    return {
        'directorates': len(rows),
        'active_directorates': sum(1 for r in rows if r['active']),
        'staff_accounts': db.scalar(select(func.count()).select_from(AdminUser).where(AdminUser.active.is_(True))) or 0,
        'establishments': sum(r['establishments'] for r in rows),
        'pending_applications': sum(r['pending_applications'] for r in rows),
        'employees': sum(r['employees'] for r in rows),
        'partner_keys_active': db.scalar(select(func.count()).select_from(PartnerKey).where(PartnerKey.active.is_(True))) or 0,
        'per_directorate': rows,
    }
