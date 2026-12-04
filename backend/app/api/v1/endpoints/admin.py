"""ESSI officers: sign-in, dashboard, establishments and workers (with dependents), registration review (issues the EIN), change-request review, audit trail."""
from fastapi import APIRouter, Query, status as http_status
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.api.deps import DB, CurrentAdmin, CurrentAdminAnyState, CurrentScope, HeadOffice, admin_actor
from app.models import AuditLog, Employer
from app.models.change_request import PENDING_REVIEW
from app.schemas.admin import AdminDashboardOut, AdminEmployerDetailOut, AdminEmployerOut, AdminWorkerDetailOut, AdminWorkerListOut
from app.schemas.audit import AdminAuditDetailOut, AdminAuditOut, AuditAssessIn, AuditCreatedOut, AuditCreateIn, AuditReturnIn, AuditSettleIn
from app.schemas.common import (
    AdminChangePasswordIn, AdminLoginIn, AdminPasswordResetConfirmIn, AdminPasswordResetRequestIn, AdminProfileOut, AdminProfileUpdateIn, AuditOut, Message, TokenOut,
)
from app.schemas.employer import ChangeRequestDecisionIn, ChangeRequestOut, DependentIn, DependentOut
from app.schemas.partner import EligibilityOut, PartnerKeyCreatedOut, PartnerKeyIn, PartnerKeyOut
from app.schemas.registration import ApplicationDetailOut, ApplicationListOut, ProgressIn, RejectIn, ReturnIn
from app.services import admin_overview, audits, auth, change_requests, eligibility, employees, partner_keys, registration
from app.services.files import file_response
from app.services.notify import audit

router = APIRouter(prefix='/admin')


@router.post('/login', response_model=TokenOut, tags=['Admin'])
def login(body: AdminLoginIn, db: DB):
    token, admin = auth.login_admin(db, body.username, body.password)
    return TokenOut(access_token=token, name=admin.full_name, role=admin.role, directorate_code=admin.directorate_code,
                    directorate_name=admin.directorate.name if admin.directorate else None, must_change_password=admin.must_change_password)


def _profile(admin) -> AdminProfileOut:
    return AdminProfileOut(username=admin.username, name=admin.full_name, role=admin.role, directorate_code=admin.directorate_code,
                           directorate_name=admin.directorate.name if admin.directorate else None, must_change_password=admin.must_change_password,
                           email=admin.email, mobile=admin.mobile, last_login_at=admin.last_login_at)


@router.get('/profile', response_model=AdminProfileOut, tags=['Admin – my account'])
def profile(admin: CurrentAdminAnyState):
    """Who is signed in and what they may open: the portals use this to show the right menu."""
    return _profile(admin)


@router.put('/profile', response_model=AdminProfileOut, tags=['Admin – my account'])
def update_profile(body: AdminProfileUpdateIn, admin: CurrentAdmin, db: DB):
    """Change your own name, e-mail or mobile number (where the password reset code is sent). Needs your current password."""
    return _profile(auth.update_own_profile(db, admin, body.current_password, body.full_name, body.email, body.mobile))


@router.post('/change-password', response_model=TokenOut, tags=['Admin – my account'])
def change_password(body: AdminChangePasswordIn, admin: CurrentAdminAnyState, db: DB):
    """Choose a new password. Every other session of the account is signed out; the answer holds a fresh token for this one."""
    auth.change_admin_password(db, admin, body.current_password, body.new_password)
    return TokenOut(access_token=auth.admin_token(admin), name=admin.full_name, role=admin.role, directorate_code=admin.directorate_code,
                    directorate_name=admin.directorate.name if admin.directorate else None, must_change_password=False)


@router.post('/password-reset/request', response_model=Message, tags=['Admin – my account'])
def password_reset_request(body: AdminPasswordResetRequestIn, db: DB):
    """Forgot password: a 6-digit code is sent to the e-mail / mobile on the account. The answer is the same for every username."""
    auth.request_admin_password_reset(db, body.username)
    return Message(message='If this account has an e-mail address or mobile number, a 6-digit code was sent to it.')


@router.post('/password-reset/confirm', response_model=Message, tags=['Admin – my account'])
def password_reset_confirm(body: AdminPasswordResetConfirmIn, db: DB):
    auth.reset_admin_password(db, body.username, body.code, body.new_password)
    return Message(message='Password changed. Sign in with your new password.')


# ---------------------------------------------------------------- dashboard
@router.get('/dashboard', response_model=AdminDashboardOut, tags=['Admin – overview'])
def dashboard(admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Headline figures: establishments, employees, dependents, contributions and the last 6 months."""
    return admin_overview.dashboard(db, scope)


# ---------------------------------------------------------------- establishments and workers
@router.get('/employers', response_model=list[AdminEmployerOut], tags=['Admin – establishments'])
def list_employers(admin: CurrentAdmin, scope: CurrentScope, db: DB, q: str = Query('', max_length=100),
                   status: str | None = Query(None, pattern='^(pending|approved|rejected|closed)$')):
    return admin_overview.list_employers(db, q, status, scope)


@router.get('/employers/{employer_id}', response_model=AdminEmployerDetailOut, tags=['Admin – establishments'])
def get_employer(employer_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    return admin_overview.employer_detail(db, employer_id, scope)


@router.get('/employees', response_model=AdminWorkerListOut, tags=['Admin – workers'])
def list_workers(admin: CurrentAdmin, scope: CurrentScope, db: DB, q: str = Query('', max_length=100), employer_id: int | None = None,
                 status: str | None = Query(None, pattern='^(Active|Inactive|Separated)$'),
                 offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200)):
    """Workers of every establishment. `q` matches name, father's name, CNIC (with or without dashes), worker number or establishment."""
    return admin_overview.list_workers(db, q, employer_id, status, offset, limit, scope)


@router.get('/employees/{employee_id}', response_model=AdminWorkerDetailOut, tags=['Admin – workers'])
def get_worker(employee_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """A worker with all their dependents."""
    return admin_overview.worker_detail(db, admin_overview.get_worker(db, employee_id, scope))


@router.post('/employees/{employee_id}/dependents', response_model=DependentOut, status_code=http_status.HTTP_201_CREATED, tags=['Admin – workers'])
def add_dependent(employee_id: int, body: DependentIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    emp = admin_overview.get_worker(db, employee_id, scope)
    return employees.add_dependent(db, emp, body, admin_actor(admin))


@router.put('/dependents/{dependent_id}', response_model=DependentOut, tags=['Admin – workers'])
def update_dependent(dependent_id: int, body: DependentIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    return employees.update_dependent(db, admin_overview.get_dependent(db, dependent_id, scope), body, admin_actor(admin))


@router.delete('/dependents/{dependent_id}', response_model=Message, tags=['Admin – workers'])
def delete_dependent(dependent_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    employees.delete_dependent(db, admin_overview.get_dependent(db, dependent_id, scope), admin_actor(admin))
    return Message(message='Dependent removed.')


# ---------------------------------------------------------------- partner systems (pharmacy, HMIS)
@router.get('/partner-keys', response_model=list[PartnerKeyOut], tags=['Admin – partner access'])
def list_partner_keys(admin: HeadOffice, db: DB):
    return partner_keys.list_keys(db)


@router.post('/partner-keys', response_model=PartnerKeyCreatedOut, status_code=http_status.HTTP_201_CREATED, tags=['Admin – partner access'])
def create_partner_key(body: PartnerKeyIn, admin: HeadOffice, db: DB):
    """A new key for a pharmacy or hospital system. The key is in this response only: it cannot be shown again."""
    row, key = partner_keys.create_key(db, admin, body.name, body.kind)
    return PartnerKeyCreatedOut(**PartnerKeyOut.model_validate(row).model_dump(), key=key)


@router.post('/partner-keys/{key_id}/revoke', response_model=PartnerKeyOut, tags=['Admin – partner access'])
def revoke_partner_key(key_id: int, admin: HeadOffice, db: DB):
    return partner_keys.revoke_key(db, admin, key_id)


@router.delete('/partner-keys/{key_id}', response_model=Message, tags=['Admin – partner access'])
def delete_partner_key(key_id: int, admin: HeadOffice, db: DB):
    """Permanently remove a revoked key. Its lookups stay in the audit trail."""
    name = partner_keys.delete_key(db, admin, key_id)
    return Message(message=f'The key of {name} was deleted.')


@router.get('/eligibility/{number:path}', response_model=EligibilityOut, tags=['Admin – partner access'])
def check_eligibility(number: str, admin: HeadOffice, db: DB):
    """The same answer a pharmacy or hospital gets, for officers (e.g. to help a partner over the phone)."""
    return eligibility.check(db, number, admin_actor(admin))


# ---------------------------------------------------------------- registrations
@router.get('/applications', response_model=ApplicationListOut, tags=['Admin – registrations'])
def list_applications(admin: CurrentAdmin, scope: CurrentScope, db: DB, status: str = Query('pending', pattern='^(pending|correction|approved|rejected)$')):
    counts, items = registration.list_applications(db, status, scope)
    out = []
    for app in items:
        user = app.employer.users[0] if app.employer.users else None
        out.append({
            'id': app.id, 'app_no': app.app_no, 'status': app.status, 'stage': app.stage, 'employer_name': app.employer.name,
            'applicant': user.full_name if user else app.employer.contact_person, 'cnic': user.cnic if user else '',
            'submitted_at': app.submitted_at, 'employer_no': app.employer.ein, 'rejection_reason': app.rejection_reason,
        })
    return {'counts': counts, 'items': out}


@router.get('/applications/{application_id}', response_model=ApplicationDetailOut, tags=['Admin – registrations'])
def get_application(application_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Includes `employer_no_on_approval`: the EIN this establishment will receive."""
    return registration.application_detail(db, registration.get_application(db, application_id, scope))


@router.get('/applications/{application_id}/documents/{document_id}', tags=['Admin – registrations'],
            response_class=FileResponse, responses={200: {'content': {'application/pdf': {}, 'image/png': {}, 'image/jpeg': {}}}})
def view_document(application_id: int, document_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """The uploaded file, to open in the browser (PDF / image)."""
    doc = registration.get_document(registration.get_application(db, application_id, scope), document_id)
    response = file_response(db, doc.file, doc.file_name)
    audit(db, admin_actor(admin), 'document.viewed', 'application_document', doc.id, {'doc_type': doc.doc_type})
    db.commit()
    return response


@router.post('/applications/{application_id}/progress', response_model=ApplicationDetailOut, tags=['Admin – registrations'])
def post_progress(application_id: int, body: ProgressIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    app = registration.get_application(db, application_id, scope)
    registration.post_progress(db, app, body.stage, body.note, admin_actor(admin))
    return registration.application_detail(db, app)


@router.post('/applications/{application_id}/approve', response_model=ApplicationDetailOut, tags=['Admin – registrations'])
def approve(application_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Approve and issue the permanent Employer Identification Number."""
    app = registration.get_application(db, application_id, scope)
    registration.approve(db, app, admin_actor(admin))
    return registration.application_detail(db, app)


@router.post('/applications/{application_id}/return', response_model=ApplicationDetailOut, tags=['Admin – registrations'])
def return_application(application_id: int, body: ReturnIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Send the application back for correction: same application, with a reason and the documents to upload again."""
    app = registration.get_application(db, application_id, scope)
    registration.return_for_correction(db, app, body.reason, admin_actor(admin), [(d.doc_type, d.note) for d in body.documents])
    return registration.application_detail(db, app)


@router.post('/applications/{application_id}/reject', response_model=ApplicationDetailOut, tags=['Admin – registrations'])
def reject(application_id: int, body: RejectIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    app = registration.get_application(db, application_id, scope)
    registration.reject(db, app, body.reason, admin_actor(admin))
    return registration.application_detail(db, app)


# ---------------------------------------------------------------- change requests
@router.get('/change-requests', response_model=list[ChangeRequestOut], tags=['Admin – change requests'])
def list_change_requests(admin: CurrentAdmin, scope: CurrentScope, db: DB, status: str = Query(PENDING_REVIEW)):
    return [change_requests.request_view(db, r) for r in change_requests.list_requests(db, status=status, scope=scope)]


@router.post('/change-requests/{request_id}/decision', response_model=ChangeRequestOut, tags=['Admin – change requests'])
def decide_change_request(request_id: int, body: ChangeRequestDecisionIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    r = change_requests.get_request(db, request_id, scope=scope)
    change_requests.decide(db, r, body.status, body.remarks, admin_actor(admin))
    return change_requests.request_view(db, r)


# ---------------------------------------------------------------- annual audits
@router.get('/audits', response_model=list[AdminAuditOut], tags=['Admin – annual audits'])
def list_audits(admin: CurrentAdmin, scope: CurrentScope, db: DB, status: str | None = Query(None, pattern='^(Documents Pending|Under Review|Compliant|Payment Due|Settled)$')):
    return [audits.admin_view(a) for a in audits.list_audits(db, status=status, scope=scope)]


@router.post('/audits', response_model=AuditCreatedOut, status_code=http_status.HTTP_201_CREATED, tags=['Admin – annual audits'])
def open_audits(body: AuditCreateIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Open the annual audit of a year for one establishment, or (no employer_id) for every approved one."""
    created, skipped = audits.open_audits(db, body.year, body.due_date, body.employer_id, admin_actor(admin), scope)
    return AuditCreatedOut(created=created, skipped=skipped)


@router.post('/audits/popup', response_model=AuditPopupBulkOut, tags=['Admin – annual audits'])
def set_popup_for_year(body: AuditPopupBulkIn, admin: CurrentAdmin, db: DB):
    """Show or hide the audit pop-up for every company's audit of a year."""
    return AuditPopupBulkOut(updated=audits.set_popup_for_year(db, body.year, body.enabled, admin_actor(admin)))


@router.post('/audits/extend', response_model=AuditExtendManyOut, tags=['Admin – annual audits'])
def extend_audits(body: AuditExtendManyIn, admin: CurrentAdmin, db: DB):
    """Extend the documents due date for every audit of a year, or only for `audit_ids`. Submitted audits are skipped."""
    updated, skipped = audits.extend_many(db, body.year, body.due_date, body.audit_ids, admin_actor(admin))
    return AuditExtendManyOut(updated=updated, skipped=skipped)


@router.post('/audits/{audit_id}/extend', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def extend_audit(audit_id: int, body: AuditExtendIn, admin: CurrentAdmin, db: DB):
    """Extend the due date for the documents (only while they are pending). The company is notified."""
    a = audits.get_audit(db, audit_id)
    audits.extend_due_date(db, a, body.due_date, admin_actor(admin))
    return audits.admin_detail(db, a)


@router.post('/audits/{audit_id}/popup', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def set_audit_popup(audit_id: int, body: AuditPopupIn, admin: CurrentAdmin, db: DB):
    """Show or hide the audit pop-up for one company. The company can still open the Annual Audit page."""
    a = audits.get_audit(db, audit_id)
    audits.set_popup(db, a, body.enabled, admin_actor(admin))
    return audits.admin_detail(db, a)


@router.get('/audits/{audit_id}', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def get_audit(audit_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """The audit with the contributions the company submitted and paid that year."""
    return audits.admin_detail(db, audits.get_audit(db, audit_id, scope=scope))


@router.get('/audits/{audit_id}/documents/{document_id}', tags=['Admin – annual audits'], response_class=FileResponse,
            responses={200: {'content': {'application/pdf': {}, 'image/png': {}, 'image/jpeg': {}}}})
def view_audit_document(audit_id: int, document_id: int, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    doc = audits.get_document(audits.get_audit(db, audit_id, scope=scope), document_id)
    response = file_response(db, doc.file, doc.file_name)
    audit(db, admin_actor(admin), 'document.viewed', 'audit_document', doc.id, {'doc_type': doc.doc_type})
    db.commit()
    return response


@router.post('/audits/{audit_id}/assess', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def assess_audit(audit_id: int, body: AuditAssessIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Enter the contribution that should have been paid. Short payment becomes shortfall + penalty."""
    a = audits.get_audit(db, audit_id, scope=scope)
    audits.assess(db, a, body.assessed_contribution, body.remarks, admin_actor(admin))
    return audits.admin_detail(db, a)


@router.post('/audits/{audit_id}/return', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def return_audit(audit_id: int, body: AuditReturnIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Send the file back to the company because a document is missing or unreadable."""
    a = audits.get_audit(db, audit_id, scope=scope)
    audits.return_to_company(db, a, body.remarks, admin_actor(admin))
    return audits.admin_detail(db, a)


@router.post('/audits/{audit_id}/settle', response_model=AdminAuditDetailOut, tags=['Admin – annual audits'])
def settle_audit(audit_id: int, body: AuditSettleIn, admin: CurrentAdmin, scope: CurrentScope, db: DB):
    """Mark the shortfall + penalty as received."""
    a = audits.get_audit(db, audit_id, scope=scope)
    audits.settle(db, a, body.reference, admin_actor(admin))
    return audits.admin_detail(db, a)


# ---------------------------------------------------------------- audit trail
@router.get('/audit', response_model=list[AuditOut], tags=['Admin – audit'])
def audit_trail(admin: HeadOffice, db: DB, ein: str | None = Query(None, description='Show entries for one employer'), limit: int = Query(100, le=500)):
    stmt = select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    if ein:
        employer = db.scalars(select(Employer).where(Employer.ein == ein)).first()
        if not employer:
            return []
        stmt = stmt.where(((AuditLog.entity == 'employer') & (AuditLog.entity_id == str(employer.id))) | (AuditLog.actor == f'employer:{ein}'))
    return db.scalars(stmt).all()


@router.get('/me', response_model=Message, tags=['Admin'])
def whoami(admin: CurrentAdmin):
    return Message(message=f'Signed in as {admin.full_name} ({admin.role}).')
