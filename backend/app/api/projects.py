from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.deps import OrgContext, get_org_context
from app.core.enums import ProjectStatus, Role, TaskStatus
from app.db.session import get_db
from app.models import (
    AuditLog,
    Membership,
    Project,
    ProjectCategory,
    ProjectMember,
    Task,
    TaskAssignee,
    User,
)
from app.schemas.organization import AuditEntryOut, UserOut
from app.schemas.project import (
    GanttOut,
    ProjectCreate,
    ProjectFromPlan,
    ProjectMemberAdd,
    ProjectOut,
    ProjectUpdate,
)
from app.services.audit import log_from_ctx
from app.services.permissions import get_project_for_read, get_project_for_write, require_min_role
from app.services.schedule import build_gantt
from app.services.serializers import project_out

router = APIRouter(prefix="/projects", tags=["projects"])


def _validate_category(db: Session, ctx: OrgContext, category_id: str | None) -> None:
    if not category_id:
        return
    category = db.get(ProjectCategory, category_id)
    if category is None or category.organization_id != ctx.organization_id:
        raise HTTPException(status_code=422, detail="Категория не найдена в организации")


def _ensure_members(db: Session, ctx: OrgContext, user_ids: list[str]) -> None:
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
    unknown = set(user_ids) - valid_ids
    if unknown:
        raise HTTPException(status_code=422, detail="Некоторые пользователи не состоят в организации")


def _add_members(db: Session, project: Project, user_ids: list[str]) -> None:
    existing = {
        link.user_id
        for link in db.execute(
            select(ProjectMember).where(ProjectMember.project_id == project.id)
        )
        .scalars()
        .all()
    }
    for user_id in user_ids:
        if user_id not in existing:
            db.add(ProjectMember(project_id=project.id, user_id=user_id))


@router.get("", response_model=list[ProjectOut])
def list_projects(
    status_filter: ProjectStatus | None = Query(default=None, alias="status"),
    category_id: str | None = None,
    search: str | None = None,
    include_archived: bool = False,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[ProjectOut]:
    stmt = select(Project).where(Project.organization_id == ctx.organization_id)
    if not include_archived:
        stmt = stmt.where(Project.is_archived.is_(False))
    if status_filter is not None:
        stmt = stmt.where(Project.status == status_filter.value)
    if category_id:
        stmt = stmt.where(Project.category_id == category_id)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(or_(Project.name.ilike(pattern), Project.description.ilike(pattern)))

    if ctx.role == Role.MEMBER:
        member_projects = select(ProjectMember.project_id).where(
            ProjectMember.user_id == ctx.user_id
        )
        assigned_projects = (
            select(Task.project_id)
            .join(TaskAssignee, TaskAssignee.task_id == Task.id)
            .where(TaskAssignee.user_id == ctx.user_id)
        )
        stmt = stmt.where(
            or_(Project.id.in_(member_projects), Project.id.in_(assigned_projects))
        )

    projects = db.execute(stmt.order_by(Project.updated_at.desc())).scalars().all()
    return [project_out(project) for project in projects]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    require_min_role(ctx, Role.MANAGER)
    _validate_category(db, ctx, payload.category_id)
    _ensure_members(db, ctx, payload.member_ids)

    project = Project(
        organization_id=ctx.organization_id,
        name=payload.name.strip(),
        description=payload.description,
        goal=payload.goal,
        expected_results=payload.expected_results,
        status=payload.status.value,
        priority=payload.priority.value,
        category_id=payload.category_id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        created_by_id=ctx.user_id,
    )
    db.add(project)
    db.flush()

    member_ids = list(dict.fromkeys([ctx.user_id, *payload.member_ids]))
    _add_members(db, project, member_ids)

    log_from_ctx(db, ctx, "project.created", "project", project.id, {"name": project.name})
    db.commit()
    db.refresh(project)
    return project_out(project)


@router.post("/from-plan", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project_from_plan(
    payload: ProjectFromPlan,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """Создаёт проект и задачи из предварительного плана, подтверждённого пользователем."""
    require_min_role(ctx, Role.MANAGER)
    _validate_category(db, ctx, payload.category_id)

    project = Project(
        organization_id=ctx.organization_id,
        name=payload.name.strip(),
        description=payload.description,
        goal=payload.goal,
        expected_results=payload.expected_results,
        status=ProjectStatus.PLANNED.value,
        priority=payload.priority.value,
        category_id=payload.category_id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        created_by_id=ctx.user_id,
    )
    db.add(project)
    db.flush()
    _add_members(db, project, [ctx.user_id])

    cursor: date | None = payload.start_date
    last_end: date | None = payload.end_date
    for index, item in enumerate(payload.tasks):
        start_day = cursor
        end_day = (
            start_day + timedelta(days=max(item.duration_days, 1) - 1)
            if start_day
            else None
        )
        parent = Task(
            project_id=project.id,
            title=item.title,
            description=item.description,
            status=TaskStatus.TODO.value,
            priority=item.priority.value,
            start_date=start_day,
            end_date=end_day,
            position=index,
            created_by_id=ctx.user_id,
        )
        db.add(parent)
        db.flush()
        for sub_index, child in enumerate(item.subtasks):
            db.add(
                Task(
                    project_id=project.id,
                    parent_id=parent.id,
                    title=child.title,
                    description=child.description,
                    status=TaskStatus.TODO.value,
                    priority=child.priority.value,
                    start_date=start_day,
                    end_date=end_day,
                    position=sub_index,
                    created_by_id=ctx.user_id,
                )
            )
        if end_day:
            last_end = end_day
            cursor = end_day + timedelta(days=1)

    if project.end_date is None and last_end is not None:
        project.end_date = last_end

    log_from_ctx(
        db,
        ctx,
        "project.created_from_plan",
        "project",
        project.id,
        {"name": project.name, "tasks": len(payload.tasks)},
    )
    db.commit()
    db.refresh(project)
    return project_out(project)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = get_project_for_read(db, ctx, project_id)
    return project_out(project)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = get_project_for_write(db, ctx, project_id)
    data = payload.model_dump(exclude_unset=True)

    if "category_id" in data:
        _validate_category(db, ctx, data["category_id"])

    for field in (
        "name",
        "description",
        "goal",
        "expected_results",
        "start_date",
        "end_date",
        "is_archived",
    ):
        if field in data and data[field] is not None:
            setattr(project, field, data[field])
    if "status" in data and data["status"] is not None:
        project.status = payload.status.value
    if "priority" in data and data["priority"] is not None:
        project.priority = payload.priority.value
    if "category_id" in data:
        project.category_id = data["category_id"]

    log_from_ctx(
        db,
        ctx,
        "project.updated",
        "project",
        project.id,
        {key: str(value) for key, value in data.items()},
    )
    db.commit()
    db.refresh(project)
    return project_out(project)


@router.delete("/{project_id}", response_model=dict)
def delete_project(
    project_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> dict:
    require_min_role(ctx, Role.ADMIN)
    project = get_project_for_read(db, ctx, project_id)
    log_from_ctx(db, ctx, "project.deleted", "project", project.id, {"name": project.name})
    db.delete(project)
    db.commit()
    return {"message": "Проект удалён"}


@router.get("/{project_id}/gantt", response_model=GanttOut)
def project_gantt(
    project_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> GanttOut:
    project = get_project_for_read(db, ctx, project_id)
    tasks = (
        db.execute(
            select(Task)
            .where(Task.project_id == project.id)
            .order_by(Task.position, Task.created_at)
        )
        .scalars()
        .all()
    )
    return build_gantt(project, list(tasks))


@router.get("/{project_id}/history", response_model=list[AuditEntryOut])
def project_history(
    project_id: str,
    limit: int = 100,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> list[AuditEntryOut]:
    get_project_for_read(db, ctx, project_id)
    task_ids = (
        db.execute(select(Task.id).where(Task.project_id == project_id)).scalars().all()
    )
    conditions = [
        (AuditLog.entity_type == "project") & (AuditLog.entity_id == project_id)
    ]
    if task_ids:
        conditions.append(
            (AuditLog.entity_type == "task") & (AuditLog.entity_id.in_(task_ids))
        )
    rows = db.execute(
        select(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.user_id)
        .where(AuditLog.organization_id == ctx.organization_id, or_(*conditions))
        .order_by(AuditLog.created_at.desc())
        .limit(min(max(limit, 1), 300))
    ).all()
    return [
        AuditEntryOut(
            id=entry.id,
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            details=entry.details,
            created_at=entry.created_at,
            user_name=user.full_name if user else None,
        )
        for entry, user in rows
    ]


@router.post("/{project_id}/members", response_model=ProjectOut)
def add_project_member(
    project_id: str,
    payload: ProjectMemberAdd,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = get_project_for_write(db, ctx, project_id)
    _ensure_members(db, ctx, [payload.user_id])
    _add_members(db, project, [payload.user_id])
    log_from_ctx(db, ctx, "project.member_added", "project", project.id, {"user_id": payload.user_id})
    db.commit()
    db.refresh(project)
    return project_out(project)


@router.delete("/{project_id}/members/{user_id}", response_model=ProjectOut)
def remove_project_member(
    project_id: str,
    user_id: str,
    ctx: OrgContext = Depends(get_org_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = get_project_for_write(db, ctx, project_id)
    link = db.execute(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id, ProjectMember.user_id == user_id
        )
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(status_code=404, detail="Участник не найден в проекте")
    db.delete(link)
    log_from_ctx(db, ctx, "project.member_removed", "project", project.id, {"user_id": user_id})
    db.commit()
    db.refresh(project)
    return project_out(project)
