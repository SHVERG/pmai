from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import OrgContext, get_org_context
from app.core.enums import ProjectStatus, Role, TaskStatus
from app.db.session import get_db
from app.models import Project, ProjectMember, Task, TaskAssignee
from app.schemas.task import DashboardOut
from app.services.serializers import project_out, task_out

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardOut)
def dashboard(
    ctx: OrgContext = Depends(get_org_context), db: Session = Depends(get_db)
) -> DashboardOut:
    stmt = select(Project).where(
        Project.organization_id == ctx.organization_id, Project.is_archived.is_(False)
    )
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
            Project.id.in_(member_projects) | Project.id.in_(assigned_projects)
        )

    projects = db.execute(stmt.order_by(Project.updated_at.desc())).scalars().all()
    project_ids = [project.id for project in projects]

    tasks = (
        db.execute(select(Task).where(Task.project_id.in_(project_ids))).scalars().all()
        if project_ids
        else []
    )
    today = date.today()
    open_tasks = [task for task in tasks if task.status != TaskStatus.DONE]
    done_tasks = [task for task in tasks if task.status == TaskStatus.DONE]
    overdue = [
        task
        for task in open_tasks
        if task.end_date is not None and task.end_date < today
    ]

    my_tasks = (
        db.execute(
            select(Task)
            .where(
                Task.project_id.in_(project_ids),
                Task.status != TaskStatus.DONE,
                Task.id.in_(
                    select(TaskAssignee.task_id).where(TaskAssignee.user_id == ctx.user_id)
                ),
            )
            .order_by(Task.end_date.is_(None), Task.end_date, Task.priority.desc())
            .limit(10)
        )
        .scalars()
        .all()
        if project_ids
        else []
    )

    completion = round(len(done_tasks) / len(tasks) * 100) if tasks else 0

    return DashboardOut(
        active_projects=sum(
            1 for project in projects if project.status == ProjectStatus.ACTIVE.value
        ),
        total_projects=len(projects),
        open_tasks=len(open_tasks),
        overdue_tasks=len(overdue),
        done_tasks=len(done_tasks),
        completion_percent=completion,
        my_tasks=[task_out(task) for task in my_tasks],
        recent_projects=[
            {
                "id": project.id,
                "name": project.name,
                "status": project.status,
                "progress": project_out(project).progress,
                "end_date": project.end_date.isoformat() if project.end_date else None,
            }
            for project in projects[:5]
        ],
    )
