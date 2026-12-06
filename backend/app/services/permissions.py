from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import OrgContext
from app.core.enums import ROLE_RANK, Role
from app.models import Project, ProjectMember, Task, TaskAssignee


def require_min_role(ctx: OrgContext, role: Role | str) -> None:
    """Проверка роли на backend (NFR-012, раздел 3.1 «безопасность ИИ»)."""
    required = ROLE_RANK[str(role)]
    actual = ROLE_RANK.get(ctx.role, 0)
    if actual < required:
        raise HTTPException(status_code=403, detail="Недостаточно прав для этой операции")


def is_project_member(db: Session, project_id: str, user_id: str) -> bool:
    membership = db.execute(
        select(ProjectMember.id).where(
            ProjectMember.project_id == project_id, ProjectMember.user_id == user_id
        )
    ).first()
    if membership:
        return True
    assigned = db.execute(
        select(TaskAssignee.id)
        .join(Task, Task.id == TaskAssignee.task_id)
        .where(Task.project_id == project_id, TaskAssignee.user_id == user_id)
        .limit(1)
    ).first()
    return assigned is not None


def get_project_for_read(db: Session, ctx: OrgContext, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.organization_id != ctx.organization_id:
        raise HTTPException(status_code=404, detail="Проект не найден")
    if ctx.role == Role.MEMBER and not is_project_member(db, project.id, ctx.user_id):
        raise HTTPException(status_code=403, detail="Нет доступа к проекту")
    return project


def get_project_for_write(db: Session, ctx: OrgContext, project_id: str) -> Project:
    require_min_role(ctx, Role.MANAGER)
    return get_project_for_read(db, ctx, project_id)


def get_task_for_read(db: Session, ctx: OrgContext, task_id: str) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задача не найдена")
    get_project_for_read(db, ctx, task.project_id)
    return task


def get_task_for_write(db: Session, ctx: OrgContext, task_id: str) -> Task:
    task = get_task_for_read(db, ctx, task_id)
    if ctx.role == Role.MEMBER:
        assigned = db.execute(
            select(TaskAssignee.id).where(
                TaskAssignee.task_id == task.id, TaskAssignee.user_id == ctx.user_id
            )
        ).first()
        if not assigned:
            raise HTTPException(
                status_code=403, detail="Участник может изменять только назначенные ему задачи"
            )
    return task
