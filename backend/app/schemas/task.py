from datetime import date, datetime

from pydantic import BaseModel, Field

from app.core.enums import Priority, TaskStatus
from app.schemas.organization import UserOut


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = ""
    status: TaskStatus = TaskStatus.TODO
    priority: Priority = Priority.MEDIUM
    start_date: date | None = None
    end_date: date | None = None
    parent_id: str | None = None
    is_milestone: bool = False
    assignee_ids: list[str] = Field(default_factory=list)
    depends_on_ids: list[str] = Field(default_factory=list)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    status: TaskStatus | None = None
    priority: Priority | None = None
    start_date: date | None = None
    end_date: date | None = None
    parent_id: str | None = None
    is_milestone: bool | None = None
    assignee_ids: list[str] | None = None
    depends_on_ids: list[str] | None = None


class TaskOut(BaseModel):
    id: str
    project_id: str
    parent_id: str | None
    title: str
    description: str
    status: str
    priority: str
    start_date: date | None
    end_date: date | None
    is_milestone: bool
    position: int
    assignees: list[UserOut] = Field(default_factory=list)
    depends_on_ids: list[str] = Field(default_factory=list)
    subtask_count: int = 0
    subtask_done_count: int = 0
    comment_count: int = 0
    spent_minutes: int = 0
    is_overdue: bool = False
    created_at: datetime
    updated_at: datetime


class CommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)


class CommentOut(BaseModel):
    id: str
    content: str
    author: UserOut | None = None
    created_at: datetime


class TimeEntryCreate(BaseModel):
    minutes: int = Field(gt=0, le=60 * 24 * 30)
    work_date: date | None = None
    note: str = Field(default="", max_length=500)


class TimeEntryOut(BaseModel):
    id: str
    minutes: int
    work_date: date
    note: str
    user: UserOut | None = None
    created_at: datetime


class DashboardOut(BaseModel):
    active_projects: int
    total_projects: int
    open_tasks: int
    overdue_tasks: int
    done_tasks: int
    completion_percent: int
    my_tasks: list[TaskOut] = Field(default_factory=list)
    recent_projects: list[dict] = Field(default_factory=list)
