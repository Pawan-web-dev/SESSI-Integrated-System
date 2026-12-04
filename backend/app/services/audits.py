"""Annual audit.

Flow:
  1. An ESSI officer opens the audit for a year (one establishment, or all approved ones) with a due date.
     The company sees a pop-up on its dashboard.
  2. The company uploads the four documents (FBR report, bank statement, attendance of workers, SECP certificate)
     and submits them. Until all four are uploaded it cannot submit.
  3. The officer checks the documents and enters the contribution that should have been paid for the year.
     The system compares it with what the company actually paid that year (paid challans):
       - nothing short            -> Compliant
       - paid less than assessed  -> Payment Due: shortfall + penalty (AUDIT_PENALTY_RATE of the shortfall)
  4. When the money is received the officer marks the audit Settled.
The officer may also send the file back (Documents Pending) when a document is missing or unreadable.
"""
import secrets
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.base import utcnow
from app.models import Audit, AuditDocument, Challan, Contribution, Employer
from app.models.audit import AUDIT_DOCUMENTS, COMPLIANT, DOCS_PENDING, PAYMENT_DUE, SETTLED, UNDER_REVIEW
from app.models.employer import APPROVED
from app.services.errors import NotFound, ServiceError
from app.services.files import save_file
from app.services.formatting import month_label
from app.services.notify import audit as audit_log, send_message
from app.services.scope import ALL, Scope


# ---------------------------------------------------------------- lookup
def _ref(db: Session) -> str:
    year = utcnow().year
    while True:
        ref = f'AUD-{year}-{secrets.randbelow(10000):04d}'
        if not db.scalars(select(Audit.id).where(Audit.ref == ref)).first():
            return ref


def list_audits(db: Session, employer: Employer | None = None, status: str | None = None, scope: Scope = ALL) -> list[Audit]:
    stmt = select(Audit).order_by(Audit.year.desc(), Audit.id.desc())
    if scope.limited:
        stmt = scope.employers(stmt.join(Employer, Employer.id == Audit.employer_id))
    if employer:
        stmt = stmt.where(Audit.employer_id == employer.id)
    if status:
        stmt = stmt.where(Audit.status == status)
    return list(db.scalars(stmt))


def get_audit(db: Session, audit_id: int, employer: Employer | None = None, scope: Scope = ALL) -> Audit:
    a = db.get(Audit, audit_id)
    if not a or (employer and a.employer_id != employer.id) or not scope.allows(db.get(Employer, a.employer_id)):
        raise NotFound('Audit not found.')
    return a


def get_document(a: Audit, document_id: int) -> AuditDocument:
    doc = next((d for d in a.documents if d.id == document_id), None)
    if not doc:
        raise NotFound('Document not found.')
    return doc


# ---------------------------------------------------------------- views
def audit_view(a: Audit) -> dict:
    have = {d.doc_type for d in a.documents}
    return {
        'id': a.id, 'ref': a.ref, 'year': a.year, 'due_date': a.due_date, 'status': a.status, 'submitted_at': a.submitted_at, 'popup_enabled': a.popup_enabled,
        'documents': [{'id': d.id, 'doc_type': d.doc_type, 'label': AUDIT_DOCUMENTS.get(d.doc_type, d.doc_type), 'file_name': d.file_name,
                       'content_type': d.file.content_type, 'size': d.file.size, 'uploaded_at': d.created_at} for d in a.documents],
        'missing': [label for key, label in AUDIT_DOCUMENTS.items() if key not in have],
        'assessed_contribution': a.assessed_contribution, 'paid_contribution': a.paid_contribution, 'shortfall': a.shortfall,
        'penalty': a.penalty, 'total_due': a.total_due, 'remarks': a.remarks, 'settled_at': a.settled_at, 'settlement_ref': a.settlement_ref,
    }


def admin_view(a: Audit) -> dict:
    return {**audit_view(a), 'employer_id': a.employer_id, 'employer_no': a.employer.ein, 'employer_name': a.employer.name}


def _year_contributions(db: Session, employer_id: int, year: int) -> list[Contribution]:
    return list(db.scalars(select(Contribution).where(Contribution.employer_id == employer_id, Contribution.month >= date(year, 1, 1),
                                                      Contribution.month <= date(year, 12, 1)).order_by(Contribution.month)))


def _paid_total(contributions: list[Contribution]) -> int:
    return sum(c.amount for c in contributions if c.challan and c.challan.status == 'paid')


def admin_detail(db: Session, a: Audit) -> dict:
    contributions = _year_contributions(db, a.employer_id, a.year)
    return {
        **admin_view(a),
        'declared_contribution': sum(c.amount for c in contributions), 'paid_contribution_now': _paid_total(contributions),
        'months': [{'month': month_label(c.month), 'amount': c.amount, 'paid': bool(c.challan and c.challan.status == 'paid')} for c in contributions],
        'penalty_rate': get_settings().audit_penalty_rate,
    }


# ---------------------------------------------------------------- ESSI opens audits
def open_audits(db: Session, year: int, due_date: date, employer_id: int | None, actor: str, scope: Scope = ALL) -> tuple[int, int]:
    """Create the audit for one establishment, or for every approved one. Returns (created, skipped)."""
    if due_date < utcnow().date():
        raise ServiceError('The due date cannot be in the past.')
    if employer_id is not None:
        employer = db.get(Employer, employer_id)
        if not scope.allows(employer) or employer.status != APPROVED:
            raise ServiceError('Choose an approved establishment.')
        targets = [employer]
    else:
        targets = list(db.scalars(scope.employers(select(Employer)).where(Employer.status == APPROVED)))
    existing = set(db.scalars(select(Audit.employer_id).where(Audit.year == year)))
    created = 0
    for employer in targets:
        if employer.id in existing:
            continue
        a = Audit(ref=_ref(db), employer_id=employer.id, year=year, due_date=due_date, status=DOCS_PENDING)
        db.add(a)
        db.flush()
        if employer.users:
            user = employer.users[0]
            send_message(db, f'Annual audit {year}', f'ESSI Sindh: Annual audit {year} ({a.ref}) is open for your establishment. Upload your FBR report, '
                         f'bank statement, attendance of workers and SECP certificate in the portal by {due_date:%d-%b-%Y}.', user.mobile, user.email, employer.id)
        audit_log(db, actor, 'audit.opened', 'audit', a.ref, {'year': year, 'ein': employer.ein})
        created += 1
    db.commit()
    return created, len(targets) - created


# ---------------------------------------------------------------- company
def upload_document(db: Session, a: Audit, doc_type: str, data: bytes, file_name: str | None, actor: str) -> Audit:
    if doc_type not in AUDIT_DOCUMENTS:
        raise ServiceError('Unknown document type.')
    if a.status != DOCS_PENDING:
        raise ServiceError('Documents can no longer be changed for this audit.', 409)
    stored = save_file(db, data, file_name, uploaded_by=actor, folder='audit')
    current = next((d for d in a.documents if d.doc_type == doc_type), None)
    if current:  # replacing: the old file stays in storage, the audit points at the new one
        current.file, current.file_name, current.created_at = stored, stored.original_name, utcnow()
    else:
        a.documents.append(AuditDocument(doc_type=doc_type, file_name=stored.original_name, file=stored))
    audit_log(db, actor, 'audit.document_uploaded', 'audit', a.ref, {'doc_type': doc_type})
    db.commit()
    return a


def submit(db: Session, a: Audit, actor: str) -> Audit:
    if a.status != DOCS_PENDING:
        raise ServiceError('This audit has already been submitted.', 409)
    missing = [label for key, label in AUDIT_DOCUMENTS.items() if key not in {d.doc_type for d in a.documents}]
    if missing:
        raise ServiceError('Upload these documents first: ' + ', '.join(missing) + '.')
    a.status, a.submitted_at = UNDER_REVIEW, utcnow()
    a.remarks = None
    audit_log(db, actor, 'audit.submitted', 'audit', a.ref, {'year': a.year})
    db.commit()
    return a


# ---------------------------------------------------------------- ESSI officer
def return_to_company(db: Session, a: Audit, remarks: str, actor: str) -> Audit:
    if a.status != UNDER_REVIEW:
        raise ServiceError('Only an audit under review can be sent back.', 409)
    a.status, a.remarks, a.submitted_at = DOCS_PENDING, remarks.strip(), None
    user = a.employer.users[0] if a.employer.users else None
    if user:
        send_message(db, f'Audit {a.ref}: documents needed', f'ESSI Sindh: Your annual audit {a.year} ({a.ref}) needs your attention: {a.remarks} '
                     'Please correct the documents in the portal and submit again.', user.mobile, user.email, a.employer_id)
    audit_log(db, actor, 'audit.returned', 'audit', a.ref, {'remarks': a.remarks})
    db.commit()
    return a


def assess(db: Session, a: Audit, assessed: int, remarks: str, actor: str) -> Audit:
    """Compare what should have been paid with what was paid. Short -> shortfall + penalty is due."""
    if a.status != UNDER_REVIEW:
        raise ServiceError('Only an audit under review can be assessed.', 409)
    paid = _paid_total(_year_contributions(db, a.employer_id, a.year))
    shortfall = max(0, assessed - paid)
    penalty = round(shortfall * get_settings().audit_penalty_rate)
    a.assessed_contribution, a.paid_contribution, a.shortfall, a.penalty, a.total_due = assessed, paid, shortfall, penalty, shortfall + penalty
    a.remarks, a.assessed_by, a.assessed_at = remarks.strip() or None, actor, utcnow()
    a.status = PAYMENT_DUE if shortfall else COMPLIANT
    user = a.employer.users[0] if a.employer.users else None
    if user:
        if shortfall:
            text = (f'ESSI Sindh: Annual audit {a.year} ({a.ref}): contribution short by PKR {shortfall:,}. With penalty PKR {penalty:,} '
                    f'the amount due is PKR {a.total_due:,}. Details are in the portal.')
        else:
            text = f'ESSI Sindh: Annual audit {a.year} ({a.ref}) is complete. Your payments are correct; nothing more is due.'
        send_message(db, f'Audit {a.ref}: {a.status}', text, user.mobile, user.email, a.employer_id)
    audit_log(db, actor, 'audit.assessed', 'audit', a.ref, {'assessed': assessed, 'paid': paid, 'shortfall': shortfall, 'penalty': penalty})
    db.commit()
    return a


def settle(db: Session, a: Audit, reference: str, actor: str, when: datetime | None = None) -> Audit:
    if a.status != PAYMENT_DUE:
        raise ServiceError('Only an audit with a payment due can be settled.', 409)
    a.status, a.settled_at, a.settlement_ref = SETTLED, when or utcnow(), reference.strip()
    audit_log(db, actor, 'audit.settled', 'audit', a.ref, {'reference': a.settlement_ref, 'total_due': a.total_due})
    db.commit()
    return a


def pay(db: Session, a: Audit, channel: str, actor: str) -> Audit:
    """The company pays shortfall + penalty (in production the 1LINK / bank confirmation calls this, like a challan payment)."""
    if a.status != PAYMENT_DUE:
        raise ServiceError('There is no payment due for this audit.', 409)
    now = utcnow()
    a.status, a.settled_at = SETTLED, now
    a.settlement_ref = f'1L-{now:%Y%m%d}-{secrets.randbelow(10 ** 7):07d}'
    user = a.employer.users[0] if a.employer.users else None
    if user:
        send_message(db, f'Audit {a.ref}: payment received', f'ESSI Sindh: Payment of PKR {a.total_due:,} for annual audit {a.year} ({a.ref}) '
                     f'received via {channel}. Reference {a.settlement_ref}. The audit is closed.', user.mobile, user.email, a.employer_id)
    audit_log(db, actor, 'audit.paid', 'audit', a.ref, {'total': a.total_due, 'channel': channel, 'reference': a.settlement_ref})
    db.commit()
    return a


# ---------------------------------------------------------------- pop-up control
def set_popup(db: Session, a: Audit, enabled: bool, actor: str) -> Audit:
    """Show / hide the audit pop-up on this company's dashboard. The Annual Audit page is always available."""
    a.popup_enabled = enabled
    audit_log(db, actor, 'audit.popup_shown' if enabled else 'audit.popup_hidden', 'audit', a.ref, {})
    db.commit()
    return a


def set_popup_for_year(db: Session, year: int | None, enabled: bool, actor: str) -> int:
    """Show / hide the pop-up for every company's audit of a year (every year when `year` is None). Returns how many audits changed."""
    stmt = select(Audit) if year is None else select(Audit).where(Audit.year == year)
    rows = [a for a in db.scalars(stmt) if a.popup_enabled != enabled]
    for a in rows:
        a.popup_enabled = enabled
    audit_log(db, actor, 'audit.popup_shown_all' if enabled else 'audit.popup_hidden_all', 'audit', f'year:{year or "all"}', {'updated': len(rows)})
    db.commit()
    return len(rows)


# ---------------------------------------------------------------- extend the due date
def extend_due_date(db: Session, a: Audit, new_due: date, actor: str) -> Audit:
    """Give the company more time to upload the documents. Only while the documents are still pending."""
    if a.status != DOCS_PENDING:
        raise ServiceError('The due date can only be extended while the documents are pending.', 409)
    if new_due <= a.due_date:
        raise ServiceError(f'The new date must be after the current due date ({a.due_date:%d-%b-%Y}).')
    _extend(db, a, new_due, actor)
    db.commit()
    return a


def _extend(db: Session, a: Audit, new_due: date, actor: str) -> None:
    old, a.due_date = a.due_date, new_due
    user = a.employer.users[0] if a.employer.users else None
    if user:
        send_message(db, f'Audit {a.ref}: due date extended', f'ESSI Sindh: The due date for your annual audit {a.year} ({a.ref}) documents is extended '
                     f'to {new_due:%d-%b-%Y}.', user.mobile, user.email, a.employer_id)
    audit_log(db, actor, 'audit.extended', 'audit', a.ref, {'from': old.isoformat(), 'to': new_due.isoformat()})


def extend_many(db: Session, year: int, new_due: date, audit_ids: list[int] | None, actor: str) -> tuple[int, int]:
    """Extend the due date of every audit of a year (or only `audit_ids`). Returns (updated, skipped)."""
    if new_due <= utcnow().date():
        raise ServiceError('The new due date must be in the future.')
    rows = list(db.scalars(select(Audit).where(Audit.year == year)))
    if audit_ids is not None:
        rows = [a for a in rows if a.id in set(audit_ids)]
    updated = 0
    for a in rows:
        if a.status == DOCS_PENDING and new_due > a.due_date:
            _extend(db, a, new_due, actor)
            updated += 1
    db.commit()
    return updated, len(rows) - updated
