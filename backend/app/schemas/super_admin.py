"""Super admin: Directorates and the staff accounts that work in the portals."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------------------------------------------------------------- directorates
class DirectorateIn(BaseModel):
    code: str = Field(pattern=r'^\d{3}$', description='Three digits. It is the first part of every EIN of this Directorate and cannot be changed later.', examples=['102'])
    name: str = Field(min_length=3, max_length=120, examples=['Karachi East Directorate'])
    districts: list[str] = Field(default_factory=list, description='Districts this Directorate serves (a district belongs to one Directorate)')


class DirectorateUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    active: bool | None = None
    districts: list[str] | None = Field(default=None, description='The complete list of districts; the ones left out are released')


class DirectorateOut(BaseModel):
    code: str
    name: str
    active: bool
    districts: list[str]
    establishments: int
    pending_applications: int
    staff: int


# ---------------------------------------------------------------- staff accounts
class StaffIn(BaseModel):
    username: str = Field(min_length=3, max_length=60, pattern=r'^[a-z0-9._-]+$', description='Lower-case letters, digits, dot, dash and underscore', examples=['karachi.east1'])
    full_name: str = Field(min_length=2, max_length=120)
    role: str = Field(description='directorate | admin | officer')
    directorate_code: str | None = Field(default=None, description='Required for the role "directorate"')
    email: EmailStr = Field(description='Where the "forgot password" code is sent')
    mobile: str | None = None


class StaffUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    active: bool | None = None
    directorate_code: str | None = Field(default=None, description='Move a Directorate account to another Directorate')
    email: EmailStr | None = None
    mobile: str | None = None


class StaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str
    role: str
    directorate_code: str | None
    directorate_name: str | None = None
    email: str | None = None
    mobile: str | None = None
    active: bool
    must_change_password: bool
    locked: bool = False
    last_login_at: datetime | None = None
    created_at: datetime


class StaffCreatedOut(StaffOut):
    temporary_password: str = Field(description='Shown only now. Give it to the person: they must choose their own password when they first sign in.')


# ---------------------------------------------------------------- overview
class DirectorateSummaryOut(BaseModel):
    code: str
    name: str
    active: bool
    establishments: int
    pending_applications: int
    employees: int
    staff: int


class SuperOverviewOut(BaseModel):
    directorates: int
    active_directorates: int
    staff_accounts: int
    establishments: int
    pending_applications: int
    employees: int
    partner_keys_active: int
    per_directorate: list[DirectorateSummaryOut]
