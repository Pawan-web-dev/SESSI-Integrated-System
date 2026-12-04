"""ESSI staff accounts, outgoing SMS / e-mail, and the audit trail."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin


class AdminUser(TimestampMixin, Base):
    """A staff account of any portal. `role` decides the portal (app/core/roles.py); `directorate_code` limits a Directorate's staff."""

    __tablename__ = 'admin_users'

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(60), unique=True)
    full_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20), default='officer')  # super_admin | admin | officer | directorate
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # directorate staff only: the Directorate whose establishments this account may see
    directorate_code: Mapped[str | None] = mapped_column(ForeignKey('directorates.code'), index=True)
    # where the "forgot password" code is sent
    email: Mapped[str | None] = mapped_column(String(160), unique=True)
    mobile: Mapped[str | None] = mapped_column(String(20))
    # set when the super admin creates the account or resets its password: the person must choose their own password first
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    # sign-in protection: too many wrong passwords lock the account for a short time
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # a token issued before this moment is refused: a changed or reset password signs the account out everywhere
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    directorate = relationship('Directorate')


class OutboxMessage(TimestampMixin, Base):
    """Every SMS / e-mail the system sends. A gateway job will deliver them; in demo mode they are only listed."""

    __tablename__ = 'outbox_messages'

    id: Mapped[int] = mapped_column(primary_key=True)
    employer_id: Mapped[int | None] = mapped_column(ForeignKey('employers.id'), index=True)
    mobile: Mapped[str | None] = mapped_column(String(20), index=True)
    email: Mapped[str | None] = mapped_column(String(160), index=True)
    subject: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    sent: Mapped[bool] = mapped_column(Boolean, default=False)
    # delivery through the SMS gateway / SMTP: queued -> sent | failed (| outbox-only when no gateway is set)
    sms_status: Mapped[str | None] = mapped_column(String(12))
    email_status: Mapped[str | None] = mapped_column(String(12))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(String(300))
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # when the employer opened it in the portal inbox (NULL = unread)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(TimestampMixin, Base):
    """Who did what and when. Rows are never updated or deleted."""

    __tablename__ = 'audit_log'

    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[str] = mapped_column(String(120))  # e.g. "admin:admin", "employer:101-10-000001", "system"
    action: Mapped[str] = mapped_column(String(60), index=True)  # e.g. ein.issued, industry.changed
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(40), index=True)
    details: Mapped[dict | None] = mapped_column(JSON)


PARTNER_KINDS = ('Pharmacy', 'HMIS', 'Other')


class PartnerKey(TimestampMixin, Base):
    """An API key for a partner system (pharmacy, hospital HMIS) that checks whether a worker or family member is covered.

    Only a SHA-256 hash of the key is kept; the key itself is shown once, when it is created. Every lookup made with
    the key is written to the audit trail (action eligibility.checked).
    """

    __tablename__ = 'partner_keys'

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))  # e.g. "Civil Hospital Karachi – HMIS"
    kind: Mapped[str] = mapped_column(String(20))  # Pharmacy | HMIS | Other
    key_prefix: Mapped[str] = mapped_column(String(16))  # first characters, so officers can tell keys apart
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[str] = mapped_column(String(80))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[str | None] = mapped_column(String(80))
