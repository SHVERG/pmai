from datetime import date, datetime

from pydantic import BaseModel, Field

from app.core.enums import Priority, ProjectStatus
from app.schemas.organization import CategoryOut, UserOut


class PlanTaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = ""
    duration_days: int = Field(default=1, ge=0, le=365)
    priority: Priority = Priority.MEDIUM
    subtasks: list["PlanTaskIn"] = Field(default_factory=list)


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = ""
    goal: str = ""
    expected_results: str = ""
    status: ProjectStatus = ProjectStatus.PLANNED
    priority: Priority = Priority.MEDIUM
    category_id: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    member_ids: list[str] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    goal: str | None = None
    expected_results: str | None = None
    status: ProjectStatus | None = None
    priority: Priority | None = None
    category_id: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    is_archived: bool | None = None


class ProjectOut(BaseModel):
    id: str
    organization_id: str
    name: str
    description: str
    goal: str
    expected_results: str
    status: str
    priority: str
    category: CategoryOut | None = None
    start_date: date | None
    end_date: date | None
    is_archived: bool
    progress: int
    task_count: int
    done_count: int
    members: list[UserOut] = Field(default_factory=list)
    created_by: UserOut | None = None
    created_at: datetime
    updated_at: datetime


class ProjectMemberAdd(BaseModel):
    user_id: str


class ProjectFromPlan(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = ""
    goal: str = ""
    expected_results: str = ""
    priority: Priority = Priority.MEDIUM
    category_id: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    tasks: list[PlanTaskIn] = Field(default_factory=list)


class GanttTaskOut(BaseModel):
    id: str
    parent_id: str | None = None
    title: str
    status: str
    priority: str
    start_date: date | None = None
    end_date: date | None = None
    duration_days: int = 0
    is_milestone: bool = False
    is_critical: bool = False
    slack_days: int = 0
    depends_on_ids: list[str] = Field(default_factory=list)
    assignees: list[UserOut] = Field(default_factory=list)


class GanttOut(BaseModel):
    project_id: str
    start_date: date | None = None
    end_date: date | None = None
    tasks: list[GanttTaskOut] = Field(default_factory=list)
    critical_path: list[str] = Field(default_factory=list)
    critical_path_days: int = 0
    warning: str = ""


PlanTaskIn.model_rebuild()

