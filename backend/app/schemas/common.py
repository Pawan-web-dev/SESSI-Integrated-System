"""Shared request / response shapes: sign-in, master data, messages."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class Message(BaseModel):
    message: str


class EmployerLoginIn(BaseModel):
    login_id: str = Field(description='Employer No. (EIN), CNIC, e-mail or mobile', examples=['101-10-000001'])
    password: str


class AdminLoginIn(BaseModel):
    username: str
    password: str


class AdminPasswordResetRequestIn(BaseModel):
    username: str


class AdminPasswordResetConfirmIn(BaseModel):
    username: str
    code: str
    new_password: str


class AdminProfileUpdateIn(BaseModel):
    """Own details. Changing the e-mail or mobile number (where reset codes go) needs the current password."""
    current_password: str
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    mobile: str | None = None


class AdminProfileOut(BaseModel):
    """Who is signed in to a staff portal, and what they may open."""
    username: str
    name: str
    role: str
    directorate_code: str | None = None
    directorate_name: str | None = None
    must_change_password: bool = False
    email: str | None = None
    mobile: str | None = None
    last_login_at: datetime | None = None


class AdminChangePasswordIn(BaseModel):
    current_password: str
    new_password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = 'bearer'
    name: str
    employer_no: str | None = None
    role: str | None = None
    # staff sign-in only
    directorate_code: str | None = None
    directorate_name: str | None = None
    must_change_password: bool = False


class ResetRequestIn(BaseModel):
    login_id: str


class ResetRequestOut(BaseModel):
    message: str
    sent_to: str


class ResetConfirmIn(BaseModel):
    login_id: str
    code: str = Field(min_length=6, max_length=6)
    new_password: str


class DirectorateOut(BaseModel):
    code: str
    name: str
    districts: list[str]


class IndustryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str
    approval_required: bool


class OutboxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    mobile: str | None
    email: str | None
    subject: str
    body: str
    created_at: datetime


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    actor: str
    action: str
    entity: str
    entity_id: str
    details: dict | None
    created_at: datetime
