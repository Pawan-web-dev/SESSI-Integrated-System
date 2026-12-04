"""Annual audit request / response shapes."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class AuditDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    doc_type: str
    label: str
    file_name: str
    content_type: str
    size: int
    uploaded_at: datetime


class AuditOut(BaseModel):
    id: int
    ref: str
    year: int
    due_date: date
    status: str
    submitted_at: datetime | None
    popup_enabled: bool = Field(description='Whether the audit pop-up is shown on the company dashboard')
    documents: list[AuditDocumentOut]
    missing: list[str] = Field(description='Labels of the documents still to upload')
    assessed_contribution: int | None
    paid_contribution: int | None
    shortfall: int | None
    penalty: int | None
    total_due: int | None
    remarks: str | None
    settled_at: datetime | None
    settlement_ref: str | None


class AdminAuditOut(AuditOut):
    employer_id: int
    employer_no: str
    employer_name: str


class ContributionMonthOut(BaseModel):
    month: str
    amount: int
    paid: bool


class AdminAuditDetailOut(AdminAuditOut):
    declared_contribution: int = Field(description='Total of the contributions the company submitted for the year')
    paid_contribution_now: int = Field(description='Part of it whose challan is paid')
    months: list[ContributionMonthOut]
    penalty_rate: float


class AuditCreateIn(BaseModel):
    year: int = Field(ge=2000, le=2100)
    due_date: date
    employer_id: int | None = Field(None, description='Leave empty to open the audit for every approved establishment')


class AuditCreatedOut(BaseModel):
    created: int
    skipped: int = Field(description='Establishments that already have an audit for that year')


class AuditAssessIn(BaseModel):
    assessed_contribution: int = Field(ge=0, le=10_000_000_000, description='Contribution that should have been paid for the year (PKR)')
    remarks: str = Field('', max_length=2000)


class AuditReturnIn(BaseModel):
    remarks: str = Field(min_length=3, max_length=2000, description='What the company must correct or add')


class AuditSettleIn(BaseModel):
    reference: str = Field(min_length=2, max_length=60, description='Challan / bank reference of the payment received')


class AuditPopupIn(BaseModel):
    enabled: bool


class AuditPopupBulkIn(AuditPopupIn):
    year: int | None = Field(None, ge=2000, le=2100, description='Applies to every audit of this year; leave empty for every year')


class AuditPopupBulkOut(BaseModel):
    updated: int


class AuditExtendIn(BaseModel):
    due_date: date = Field(description='New due date for the documents; must be after the current one')


class AuditExtendManyIn(AuditExtendIn):
    year: int = Field(ge=2000, le=2100)
    audit_ids: list[int] | None = Field(None, description='Only these audits; leave empty for every audit of the year')


class AuditExtendManyOut(BaseModel):
    updated: int
    skipped: int = Field(description='Audits not changed: documents already submitted, or the date is not later than their current due date')
