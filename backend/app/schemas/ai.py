from datetime import date, datetime

from pydantic import BaseModel, Field

from app.core.enums import Priority
from app.schemas.project import PlanTaskIn


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    conversation_id: str | None = None
    project_id: str | None = None


class AIMessageOut(BaseModel):
    id: str
    role: str
    content: str
    created_at: datetime


class ChatResponse(BaseModel):
    conversation_id: str
    model: str
    message: AIMessageOut


class ConversationOut(BaseModel):
    id: str
    title: str
    project_id: str | None
    last_message: str | None = None
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationOut):
    messages: list[AIMessageOut] = Field(default_factory=list)


class PlanRequest(BaseModel):
    description: str = Field(min_length=10, max_length=8000)
    start_date: date | None = None
    duration_days: int | None = Field(default=None, ge=1, le=3650)


class ProjectPlanOut(BaseModel):
    name: str
    description: str = ""
    goal: str = ""
    expected_results: str = ""
    priority: Priority = Priority.MEDIUM
    start_date: date | None = None
    end_date: date | None = None
    tasks: list[PlanTaskIn] = Field(default_factory=list)
    model: str = ""
    notice: str = ""


class AIStatusOut(BaseModel):
    enabled: bool
    mock: bool
    model: str
    reachable: bool
    detail: str = ""
