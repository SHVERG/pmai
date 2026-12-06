from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import OrgContext, get_org_context
from app.core.enums import Priority, Role, TaskStatus
from app.db.base import utcnow
from app.db.session import get_db
from app.models import (
    Comment,
    Membership,
    ProjectMember,
    Task,
    TaskAssignee,
    TaskDependency,
    TimeEntry,
)
from app.schemas.task import (
    CommentCreate,
    CommentOut,
    TaskCreate,
    TaskOut,
    TaskUpdate,
    TimeEntryCreate,
    TimeEntryOut,
)
from app.services.audit import log_from_ctx
from app.services.permissions import (
    get_project_for_read,
    get_project_for_write,
    get_task_for_read,
    get_task_for_write,
    require_min_role,
)
from app.services.serializers import comment_out, task_out, time_entry_out

router = APIRouter(tags=["tasks"])


def _ensure_org_users(db: Session, ctx: OrgContext, user_ids: list[str]) -> None:
    if not user_ids:
        return
    valid_ids = set(
        db.execute(
            select(Membership.user_id).where(
                Membership.organization_id == ctx.organization_id,
                Membership.user_id.in_(user_ids),
            )
        )
        .scalars()
        .all()
    )
    if set(user_ids) - valid_ids:
        raise HTTPException(status_code=422, detail="Исполнитель не состоит в организации")


def _add_project_members(db: Session, project_id: str, user_ids: list[str]) -> None:
    existing = set(
        db.execute(select(ProjectMember.user_id).where(ProjectMember.project_id == project_id))
        .scalars()
        .all()
    )
    for user_id in user_ids:
        if user_id not in existing:
            db.add(ProjectMember(project_id=project_id, user_id=user_id))


def _set_assignees(db: Session, task: Task, user_ids: list[str]) -> None:
    for link in list(task.assignees):
        db.delete(link)
    db.flush()
    for user_id in dict.fromkeys(user_ids):
        db.add(TaskAssignee(task_id=task.id, user_id=user_id))


def _validate_dependencies(
    db: Session, task: Task, depends_on_ids: list[str]
) -> None:
    clean = [dep_id for dep_id in dict.fromkeys(depends_on_ids) if dep_id != task.id]
    if not clean:
        return
    rows = db.execute(
        select(Task.id).where(Task.id.in_(clean), Task.project_id == task.project_id)
    ).scalars()
    valid = set(rows.all())
    if set(clean) - valid:
        raise HTTPException(
            status_code=422, detail="Зависимости должны относиться к тому же проекту"
        )


@router.get("/projects/{project_id}/tasks", response_model=list[TaskOut])
def list_tasks(
    project_id: str,
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    priority: Priority | None = None,
    assignee_id: str | None = None,
    search: str | None = None,
    parent_id: str | None = None,
    only_root: bool = False,
    mine: bool = False,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    get_project_for_read(db, ctx, project_id)

    stmt = select(Task).where(Task.project_id == project_id)
    if status_filter is not None:
        stmt = stmt.where(Task.status == status_filter.value)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority.value)
    if search:
        stmt = stmt.where(Task.title.ilike(f"%{search.strip()}%"))
    if parent_id:
        stmt = stmt.where(Task.parent_id == parent_id)
    elif only_root:
        stmt = stmt.where(Task.parent_id.is_(None))
    if assignee_id:
        stmt = stmt.where(
            Task.id.in_(
                select(TaskAssignee.task_id).where(TaskAssignee.user_id == assignee_id)
            )
        )
    if mine:
        stmt = stmt.where(
            Task.id.in_(
                select(TaskAssignee.task_id).where(TaskAssignee.user_id == ctx.user_id)
            )
        )
    tasks = db.execute(stmt.order_by(Task.position, Task.created_at)).scalars().all()
    return [task_out(task) for task in tasks]


@router.post(
    "/projects/{project_id}/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED
)
def create_task(
    project_id: str,
    payload: TaskCreate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> TaskOut:
    project = get_project_for_write(db, ctx, project_id)

    if payload.parent_id:
        parent = db.get(Task, payload.parent_id)
        if parent is None or parent.project_id != project.id:
            raise HTTPException(status_code=422, detail="Родительская задача не найдена в проекте")

    _ensure_org_users(db, ctx, payload.assignee_ids)

    position = db.scalar(
        select(func.coalesce(func.max(Task.position), 0)).where(Task.project_id == project.id)
    )
    task = Task(
        project_id=project.id,
        parent_id=payload.parent_id,
        title=payload.title.strip(),
        description=payload.description,
        status=payload.status.value,
        priority=payload.priority.value,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_milestone=payload.is_milestone,
        position=(position or 0) + 1,
        created_by_id=ctx.user_id,
        completed_at=utcnow() if payload.status == TaskStatus.DONE else None,
    )
    db.add(task)
    db.flush()

    _set_assignees(db, task, payload.assignee_ids)
    _add_project_members(db, project.id, payload.assignee_ids)
    _validate_dependencies(db, task, payload.depends_on_ids)
    for dep_id in dict.fromkeys(payload.depends_on_ids):
        if dep_id != task.id:
            db.add(TaskDependency(task_id=task.id, depends_on_task_id=dep_id))

    log_from_ctx(db, ctx, "task.created", "task", task.id, {"title": task.title})
    db.commit()
    db.refresh(task)
    return task_out(task)


@router.get("/tasks/{task_id}", response_model=TaskOut)
def get_task(
    task_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> TaskOut:
    task = get_task_for_read(db, ctx, task_id)
    return task_out(task)


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(
    task_id: str,
    payload: TaskUpdate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> TaskOut:
    task = get_task_for_write(db, ctx, task_id)
    data = payload.model_dump(exclude_unset=True)

    if ctx.role == Role.MEMBER:
        forbidden = set(data) - {"status"}
        if forbidden:
            raise HTTPException(
                status_code=403,
                detail="Участник может изменять только статус назначенной ему задачи",
            )

    if "parent_id" in data and data["parent_id"]:
        if data["parent_id"] == task.id:
            raise HTTPException(status_code=422, detail="Задача не может быть родителем самой себя")
        parent = db.get(Task, data["parent_id"])
        if parent is None or parent.project_id != task.project_id:
            raise HTTPException(status_code=422, detail="Родительская задача не найдена в проекте")

    if data.get("assignee_ids") is not None:
        _ensure_org_users(db, ctx, data["assignee_ids"])
        _set_assignees(db, task, data["assignee_ids"])
        _add_project_members(db, task.project_id, data["assignee_ids"])

    if data.get("depends_on_ids") is not None:
        _validate_dependencies(db, task, data["depends_on_ids"])
        for dep in list(task.dependencies):
            db.delete(dep)
        db.flush()
        for dep_id in dict.fromkeys(data["depends_on_ids"]):
            if dep_id != task.id:
                db.add(TaskDependency(task_id=task.id, depends_on_task_id=dep_id))

    for field in ("title", "description", "start_date", "end_date", "parent_id", "is_milestone"):
        if field in data and data[field] is not None:
            setattr(task, field, data[field])

    if "priority" in data and data["priority"] is not None:
        task.priority = payload.priority.value
    if "status" in data and data["status"] is not None:
        task.status = payload.status.value
        if payload.status == TaskStatus.DONE and task.completed_at is None:
            task.completed_at = utcnow()
        elif payload.status != TaskStatus.DONE:
            task.completed_at = None

    log_from_ctx(
        db,
        ctx,
        "task.updated",
        "task",
        task.id,
        {key: str(value) for key, value in data.items() if key not in {"assignee_ids", "depends_on_ids"}},
    )
    db.commit()
    db.refresh(task)
    return task_out(task)


@router.delete("/tasks/{task_id}", response_model=dict)
def delete_task(
    task_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    require_min_role(ctx, Role.MANAGER)
    task = get_task_for_read(db, ctx, task_id)
    log_from_ctx(db, ctx, "task.deleted", "task", task.id, {"title": task.title})
    db.delete(task)
    db.commit()
    return {"message": "Задача удалена"}


# --- Комментарии ---


@router.get("/tasks/{task_id}/comments", response_model=list[CommentOut])
def list_comments(
    task_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[CommentOut]:
    get_task_for_read(db, ctx, task_id)
    comments = (
        db.execute(
            select(Comment)
            .where(Comment.task_id == task_id)
            .order_by(Comment.created_at)
        )
        .scalars()
        .all()
    )
    return [comment_out(item) for item in comments]


@router.post("/tasks/{task_id}/comments", response_model=CommentOut, status_code=201)
def add_comment(
    task_id: str,
    payload: CommentCreate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> CommentOut:
    task = get_task_for_read(db, ctx, task_id)
    comment = Comment(task_id=task.id, author_id=ctx.user_id, content=payload.content.strip())
    db.add(comment)
    log_from_ctx(db, ctx, "comment.created", "task", task.id)
    db.commit()
    db.refresh(comment)
    return comment_out(comment)


@router.delete("/comments/{comment_id}", response_model=dict)
def delete_comment(
    comment_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    comment = db.get(Comment, comment_id)
    if comment is None:
        raise HTTPException(status_code=404, detail="Комментарий не найден")
    task = get_task_for_read(db, ctx, comment.task_id)
    if comment.author_id != ctx.user_id:
        require_min_role(ctx, Role.MANAGER)
    db.delete(comment)
    log_from_ctx(db, ctx, "comment.deleted", "task", task.id)
    db.commit()
    return {"message": "Комментарий удалён"}


# --- Учёт времени ---


@router.get("/tasks/{task_id}/time-entries", response_model=list[TimeEntryOut])
def list_time_entries(
    task_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[TimeEntryOut]:
    get_task_for_read(db, ctx, task_id)
    entries = (
        db.execute(
            select(TimeEntry)
            .where(TimeEntry.task_id == task_id)
            .order_by(TimeEntry.work_date.desc())
        )
        .scalars()
        .all()
    )
    return [time_entry_out(item) for item in entries]


@router.post("/tasks/{task_id}/time-entries", response_model=TimeEntryOut, status_code=201)
def add_time_entry(
    task_id: str,
    payload: TimeEntryCreate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> TimeEntryOut:
    task = get_task_for_read(db, ctx, task_id)
    entry = TimeEntry(
        task_id=task.id,
        user_id=ctx.user_id,
        minutes=payload.minutes,
        work_date=payload.work_date or date.today(),
        note=payload.note,
    )
    db.add(entry)
    log_from_ctx(db, ctx, "time.logged", "task", task.id, {"minutes": payload.minutes})
    db.commit()
    db.refresh(entry)
    return time_entry_out(entry)
