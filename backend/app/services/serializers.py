from datetime import date

from app.core.enums import Priority, TaskStatus
from app.models import Comment, Project, Task, TimeEntry, User
from app.schemas.organization import CategoryOut, UserOut
from app.schemas.project import ProjectOut
from app.schemas.task import CommentOut, TaskOut, TimeEntryOut


def user_out(user: User | None) -> UserOut | None:
    if user is None:
        return None
    return UserOut(id=user.id, email=user.email, full_name=user.full_name, is_active=user.is_active)


def task_out(task: Task) -> TaskOut:
    assignees = [user_out(link.user) for link in task.assignees if link.user is not None]
    children = task.children
    spent_minutes = sum(entry.minutes for entry in task.time_entries)
    is_overdue = bool(
        task.end_date and task.end_date < date.today() and task.status != TaskStatus.DONE
    )
    return TaskOut(
        id=task.id,
        project_id=task.project_id,
        parent_id=task.parent_id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        start_date=task.start_date,
        end_date=task.end_date,
        is_milestone=task.is_milestone,
        position=task.position,
        assignees=[a for a in assignees if a is not None],
        depends_on_ids=[d.depends_on_task_id for d in task.dependencies],
        subtask_count=len(children),
        subtask_done_count=sum(1 for child in children if child.status == TaskStatus.DONE),
        comment_count=len(task.comments),
        spent_minutes=spent_minutes,
        is_overdue=is_overdue,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def project_out(project: Project) -> ProjectOut:
    tasks = project.tasks
    task_count = len(tasks)
    done_count = sum(1 for task in tasks if task.status == TaskStatus.DONE)
    progress = round(done_count / task_count * 100) if task_count else 0
    members = [user_out(link.user) for link in project.members if link.user is not None]
    category = project.category
    return ProjectOut(
        id=project.id,
        organization_id=project.organization_id,
        name=project.name,
        description=project.description,
        goal=project.goal,
        expected_results=project.expected_results,
        status=project.status,
        priority=project.priority or Priority.MEDIUM.value,
        category=CategoryOut.model_validate(category) if category else None,
        start_date=project.start_date,
        end_date=project.end_date,
        is_archived=project.is_archived,
        progress=progress,
        task_count=task_count,
        done_count=done_count,
        members=[m for m in members if m is not None],
        created_by=user_out(project.created_by) if project.created_by_id else None,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def comment_out(comment: Comment) -> CommentOut:
    return CommentOut(
        id=comment.id,
        content=comment.content,
        author=user_out(comment.author),
        created_at=comment.created_at,
    )


def time_entry_out(entry: TimeEntry) -> TimeEntryOut:
    return TimeEntryOut(
        id=entry.id,
        minutes=entry.minutes,
        work_date=entry.work_date,
        note=entry.note,
        user=user_out(entry.user),
        created_at=entry.created_at,
    )
