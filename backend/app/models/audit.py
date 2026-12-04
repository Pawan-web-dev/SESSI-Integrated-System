"""Annual audit of an establishment: documents it uploads, the auditor's assessment and any shortfall + penalty."""
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.files import StoredFile

# Document types the company must upload: key -> label
AUDIT_DOCUMENTS: dict[str, str] = {
    'fbr': 'FBR report',
    'bank': 'Bank statement',
    'attendance': 'Attendance of workers',
    'secp': 'SECP certificate',
}

DOCS_PENDING = 'Documents Pending'
UNDER_REVIEW = 'Under Review'
COMPLIANT = 'Compliant'
PAYMENT_DUE = 'Payment Due'
SETTLED = 'Settled'


class Audit(TimestampMixin, Base):
    """One annual audit of one establishment. Amounts are whole rupees."""

    __tablename__ = 'audits'
    __table_args__ = (UniqueConstraint('employer_id', 'year'),)

    id: Mapped[int] = mapped_column(primary_key=True)
    ref: Mapped[str] = mapped_column(String(20), unique=True)  # AUD-2026-0001
    employer_id: Mapped[int] = mapped_column(ForeignKey('employers.id'), index=True)
    year: Mapped[int] = mapped_column(Integer)  # calendar year being audited
    due_date: Mapped[date] = mapped_column(Date)  # documents are due by this date
    status: Mapped[str] = mapped_column(String(20), default=DOCS_PENDING, index=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # ESSI switches this off to stop the audit pop-up on the company's dashboard (the Annual Audit page stays available)
    popup_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default='1')

    # filled by the auditor
    assessed_contribution: Mapped[int | None] = mapped_column(Integer)  # what should have been paid for the year
    paid_contribution: Mapped[int | None] = mapped_column(Integer)  # what the system shows as paid for the year
    shortfall: Mapped[int | None] = mapped_column(Integer)
    penalty: Mapped[int | None] = mapped_column(Integer)
    total_due: Mapped[int | None] = mapped_column(Integer)  # shortfall + penalty
    remarks: Mapped[str | None] = mapped_column(Text)
    assessed_by: Mapped[str | None] = mapped_column(String(80))
    assessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    settlement_ref: Mapped[str | None] = mapped_column(String(60))

    employer = relationship('Employer')
    documents: Mapped[list['AuditDocument']] = relationship(back_populates='audit', order_by='AuditDocument.id', cascade='all, delete-orphan')


class AuditDocument(TimestampMixin, Base):
    __tablename__ = 'audit_documents'
    __table_args__ = (UniqueConstraint('audit_id', 'doc_type'),)

    id: Mapped[int] = mapped_column(primary_key=True)
    audit_id: Mapped[int] = mapped_column(ForeignKey('audits.id'), index=True)
    doc_type: Mapped[str] = mapped_column(String(12))  # fbr | bank | attendance | secp
    file_name: Mapped[str] = mapped_column(String(200))
    file_id: Mapped[str] = mapped_column(ForeignKey('stored_files.id'))

    file: Mapped[StoredFile] = relationship()
    audit: Mapped[Audit] = relationship(back_populates='documents')
