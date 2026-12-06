from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas import ORMModel


class UserOut(ORMModel):
    id: str
    email: str
    full_name: str
    is_active: bool


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    current_password: str | None = None
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


class OrgMembershipOut(BaseModel):
    id: str
    name: str
    role: str


class MeOut(BaseModel):
    user: UserOut
    organizations: list[OrgMembershipOut]


class MemberOut(BaseModel):
    user: UserOut
    role: str
    created_at: datetime


class CategoryOut(ORMModel):
    id: str
    name: str
    color: str


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    color: str = Field(default="#64748b", max_length=20)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    color: str | None = Field(default=None, max_length=20)


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = ""


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    ai_model: str | None = Field(default=None, max_length=120)


class OrganizationOut(BaseModel):
    id: str
    name: str
    description: str
    ai_model: str | None = None
    role: str
    member_count: int = 0
    project_count: int = 0
    created_at: datetime


class InviteResponse(BaseModel):
    status: str  # added | invited
    message: str
    member: MemberOut | None = None
    invite_token: str | None = None


class InvitationOut(BaseModel):
    id: str
    email: str
    role: str
    status: str
    token: str
    created_at: datetime


class MemberRoleUpdate(BaseModel):
    role: str


class AISettingsOut(BaseModel):
    model: str
    available_model: str
    mock: bool


class AuditEntryOut(BaseModel):
    id: str
    action: str
    entity_type: str
    entity_id: str | None
    details: str | None
    created_at: datetime
    user_name: str | None = None
