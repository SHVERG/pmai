"""Демонстрационные данные для прототипа.

Запуск (из каталога backend):
    $env:PYTHONPATH='.'
    ..\\.venv\\Scripts\\python.exe -m app.seed

Сид идемпотентен: повторный запуск не создаёт дубликатов.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import Priority, ProjectStatus, Role, TaskStatus
from app.core.security import hash_password
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.models import (
    Comment,
    Membership,
    Organization,
    Project,
    ProjectCategory,
    ProjectMember,
    Task,
    TaskAssignee,
    TaskDependency,
    TimeEntry,
    User,
)

ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "admin12345"
MANAGER_EMAIL = "manager@example.com"
MANAGER_PASSWORD = "manager12345"
MEMBER_EMAIL = "member@example.com"
MEMBER_PASSWORD = "member12345"

TODAY = date(2026, 12, 1)


def _user(db: Session, email: str, full_name: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return user
    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _membership(db: Session, org: Organization, user: User, role: Role) -> Membership:
    membership = db.scalar(
        select(Membership).where(
            Membership.organization_id == org.id, Membership.user_id == user.id
        )
    )
    if membership:
        return membership
    membership = Membership(organization_id=org.id, user_id=user.id, role=role.value)
    db.add(membership)
    db.flush()
    return membership


def _category(db: Session, org: Organization, name: str, color: str) -> ProjectCategory:
    category = db.scalar(
        select(ProjectCategory).where(
            ProjectCategory.organization_id == org.id, ProjectCategory.name == name
        )
    )
    if category:
        return category
    category = ProjectCategory(organization_id=org.id, name=name, color=color)
    db.add(category)
    db.flush()
    return category


def _task(
    db: Session,
    project: Project,
    *,
    title: str,
    status: TaskStatus,
    priority: Priority = Priority.MEDIUM,
    start: date | None = None,
    end: date | None = None,
    position: int = 0,
    description: str = "",
    milestone: bool = False,
    parent: Task | None = None,
    assignees: list[User] | None = None,
    depends_on: list[Task] | None = None,
) -> Task:
    task = db.scalar(select(Task).where(Task.project_id == project.id, Task.title == title))
    if task:
        return task
    task = Task(
        project_id=project.id,
        parent_id=parent.id if parent else None,
        title=title,
        description=description,
        status=status.value,
        priority=priority.value,
        start_date=start,
        end_date=end,
        position=position,
        is_milestone=milestone,
        completed_at=datetime.combine(end, datetime.min.time())
        if status is TaskStatus.DONE and end
        else None,
        created_by_id=project.created_by_id,
    )
    db.add(task)
    db.flush()
    for user in assignees or []:
        db.add(TaskAssignee(task_id=task.id, user_id=user.id))
    for dependency in depends_on or []:
        db.add(TaskDependency(task_id=task.id, depends_on_task_id=dependency.id))
    db.flush()
    return task


def _comment(db: Session, task: Task, author: User, content: str, created_at: datetime) -> None:
    exists = db.scalar(
        select(Comment).where(Comment.task_id == task.id, Comment.content == content)
    )
    if exists:
        return
    db.add(
        Comment(
            task_id=task.id,
            author_id=author.id,
            content=content,
            created_at=created_at,
            updated_at=created_at,
        )
    )


def _time_entry(db: Session, task: Task, user: User, minutes: int, note: str, day: date) -> None:
    exists = db.scalar(
        select(TimeEntry).where(
            TimeEntry.task_id == task.id,
            TimeEntry.user_id == user.id,
            TimeEntry.work_date == day,
        )
    )
    if exists:
        return
    db.add(
        TimeEntry(task_id=task.id, user_id=user.id, minutes=minutes, note=note, work_date=day)
    )


def seed() -> None:
    init_db()
    db = SessionLocal()
    try:
        admin = _user(db, ADMIN_EMAIL, "Анна Администратор", ADMIN_PASSWORD)
        manager = _user(db, MANAGER_EMAIL, "Михаил Руководитель", MANAGER_PASSWORD)
        member = _user(db, MEMBER_EMAIL, "Мария Исполнитель", MEMBER_PASSWORD)

        org = db.scalar(select(Organization).where(Organization.name == "СтройПроект"))
        if not org:
            org = Organization(
                name="СтройПроект",
                description="Демонстрационная организация: проектирование и строительство.",
                ai_model=None,
                created_by_id=admin.id,
            )
            db.add(org)
            db.flush()

        _membership(db, org, admin, Role.ADMIN)
        _membership(db, org, manager, Role.MANAGER)
        _membership(db, org, member, Role.MEMBER)

        construction = _category(db, org, "Строительство", "#f97316")
        it_category = _category(db, org, "ИТ и автоматизация", "#6366f1")
        _category(db, org, "Внутренние процессы", "#10b981")

        if not db.scalar(select(Project).where(Project.organization_id == org.id)):
            warehouse = Project(
                organization_id=org.id,
                name="Складской комплекс «Северный»",
                description=(
                    "Строительство отапливаемого складского комплекса площадью 500 м² "
                    "с административно-бытовым блоком."
                ),
                goal="Ввести складской комплекс в эксплуатацию в согласованный срок и в рамках бюджета.",
                expected_results=(
                    "Готовое здание, подключённые инженерные сети, акт ввода в эксплуатацию, "
                    "передача объекта заказчику."
                ),
                status=ProjectStatus.ACTIVE.value,
                priority=Priority.HIGH.value,
                category_id=construction.id,
                start_date=date(2026, 9, 1),
                end_date=date(2027, 3, 31),
                created_by_id=admin.id,
            )
            db.add(warehouse)
            db.flush()

            for user in (admin, manager, member):
                db.add(ProjectMember(project_id=warehouse.id, user_id=user.id))
            db.flush()

            design = _task(
                db,
                warehouse,
                title="Проектная документация",
                status=TaskStatus.DONE,
                priority=Priority.HIGH,
                start=date(2026, 9, 1),
                end=date(2026, 10, 15),
                position=0,
                description="Разработка и согласование проектной и рабочей документации.",
                assignees=[manager],
            )
            _task(
                db,
                warehouse,
                title="Архитектурные решения",
                status=TaskStatus.DONE,
                start=date(2026, 9, 1),
                end=date(2026, 9, 20),
                position=0,
                parent=design,
                assignees=[member],
            )
            _task(
                db,
                warehouse,
                title="Инженерные разделы (ОВ, ВК, ЭОМ)",
                status=TaskStatus.DONE,
                start=date(2026, 9, 15),
                end=date(2026, 10, 10),
                position=1,
                parent=design,
                assignees=[member],
            )
            permit = _task(
                db,
                warehouse,
                title="Получение разрешения на строительство",
                status=TaskStatus.DONE,
                priority=Priority.CRITICAL,
                start=date(2026, 10, 1),
                end=date(2026, 11, 10),
                position=1,
                milestone=True,
                depends_on=[design],
                assignees=[manager],
            )
            foundation = _task(
                db,
                warehouse,
                title="Земляные работы и фундамент",
                status=TaskStatus.IN_PROGRESS,
                priority=Priority.HIGH,
                start=date(2026, 11, 11),
                end=date(2026, 12, 25),
                position=2,
                description="Подготовка площадки, котлован, монолитная плита и ростверк.",
                depends_on=[permit],
                assignees=[member],
            )
            _task(
                db,
                warehouse,
                title="Геодезическая разбивка",
                status=TaskStatus.DONE,
                start=date(2026, 11, 11),
                end=date(2026, 11, 18),
                position=0,
                parent=foundation,
                assignees=[member],
            )
            _task(
                db,
                warehouse,
                title="Монолитная плита фундамента",
                status=TaskStatus.IN_PROGRESS,
                start=date(2026, 11, 19),
                end=date(2026, 12, 20),
                position=1,
                parent=foundation,
                assignees=[member],
            )
            framework = _task(
                db,
                warehouse,
                title="Монтаж металлокаркаса",
                status=TaskStatus.REVIEW,
                priority=Priority.HIGH,
                start=date(2026, 12, 10),
                end=date(2027, 1, 20),
                position=3,
                depends_on=[foundation],
                assignees=[manager, member],
            )
            _task(
                db,
                warehouse,
                title="Приёмка металлоконструкций",
                status=TaskStatus.TODO,
                start=date(2026, 12, 10),
                end=date(2026, 12, 15),
                position=0,
                parent=framework,
                assignees=[member],
            )
            _task(
                db,
                warehouse,
                title="Кровельные работы и ограждающие конструкции",
                status=TaskStatus.BLOCKED,
                priority=Priority.HIGH,
                start=date(2027, 1, 10),
                end=date(2027, 2, 20),
                position=4,
                description="Блокировано до завершения монтажа каркаса и поставки сэндвич-панелей.",
                depends_on=[framework],
                assignees=[member],
            )
            _task(
                db,
                warehouse,
                title="Инженерные сети и внутренняя отделка",
                status=TaskStatus.TODO,
                start=date(2027, 2, 1),
                end=date(2027, 3, 10),
                position=5,
                depends_on=[framework],
                assignees=[manager],
            )
            _task(
                db,
                warehouse,
                title="Сдача объекта в эксплуатацию",
                status=TaskStatus.TODO,
                priority=Priority.CRITICAL,
                start=date(2027, 3, 11),
                end=date(2027, 3, 31),
                position=6,
                milestone=True,
                depends_on=[permit],
                assignees=[admin],
            )

            _comment(
                db,
                foundation,
                member,
                "Плита забетонирована на 70%. Осталось выполнить уход за бетоном и контроль прочности.",
                datetime(2026, 12, 3, 10, 15),
            )
            _comment(
                db,
                foundation,
                manager,
                "Прошу ускорить набор прочности — каркас уже на площадке.",
                datetime(2026, 12, 4, 9, 40),
            )
            _comment(
                db,
                framework,
                manager,
                "Металлоконструкции приняты по количеству, проверяем сертификаты.",
                datetime(2026, 12, 5, 16, 5),
            )
            _time_entry(db, foundation, member, 480, "Бетонирование плиты", date(2026, 12, 2))
            _time_entry(db, foundation, member, 360, "Армирование", date(2026, 12, 1))
            _time_entry(db, framework, manager, 240, "Приёмка металлоконструкций", date(2026, 12, 5))

            crm = Project(
                organization_id=org.id,
                name="Внедрение CRM для отдела продаж",
                description="Автоматизация воронки продаж и отчётности коммерческого отдела.",
                goal="Сократить цикл сделки на 20% за счёт прозрачной воронки и автоматизации задач.",
                expected_results="Настроенная CRM, обученные сотрудники, регламент работы с лидами.",
                status=ProjectStatus.PLANNED.value,
                priority=Priority.MEDIUM.value,
                category_id=it_category.id,
                start_date=date(2027, 1, 15),
                end_date=date(2027, 5, 30),
                created_by_id=manager.id,
            )
            db.add(crm)
            db.flush()
            for user in (admin, manager):
                db.add(ProjectMember(project_id=crm.id, user_id=user.id))
            db.flush()

            _task(
                db,
                crm,
                title="Сбор требований и аудит процессов",
                status=TaskStatus.TODO,
                priority=Priority.HIGH,
                start=date(2027, 1, 15),
                end=date(2027, 2, 5),
                position=0,
                assignees=[manager],
            )
            _task(
                db,
                crm,
                title="Выбор и настройка CRM-платформы",
                status=TaskStatus.TODO,
                start=date(2027, 2, 6),
                end=date(2027, 3, 20),
                position=1,
                depends_on=[],
                assignees=[manager],
            )
            _task(
                db,
                crm,
                title="Обучение сотрудников и запуск",
                status=TaskStatus.TODO,
                start=date(2027, 4, 1),
                end=date(2027, 5, 30),
                position=2,
                milestone=True,
                assignees=[admin, manager],
            )

            office = Project(
                organization_id=org.id,
                name="Ремонт офиса",
                description="Косметический ремонт офиса на 3 этаже.",
                goal="Обновить рабочее пространство без остановки работы сотрудников.",
                status=ProjectStatus.COMPLETED.value,
                priority=Priority.LOW.value,
                category_id=construction.id,
                start_date=date(2026, 5, 1),
                end_date=date(2026, 8, 15),
                created_by_id=admin.id,
            )
            db.add(office)
            db.flush()
            for user in (admin, member):
                db.add(ProjectMember(project_id=office.id, user_id=user.id))
            db.flush()
            _task(
                db,
                office,
                title="Ремонт и приёмка офиса",
                status=TaskStatus.DONE,
                start=date(2026, 5, 1),
                end=date(2026, 8, 15),
                position=0,
                milestone=True,
                assignees=[member],
            )

            db.flush()

        db.commit()

        projects = db.scalars(
            select(Project).where(Project.organization_id == org.id).order_by(Project.created_at)
        ).all()
        print("Демо-данные готовы.")
        print(f"  Организация: {org.name}")
        print("  Пользователи:")
        print(f"    {ADMIN_EMAIL} / {ADMIN_PASSWORD} — администратор")
        print(f"    {MANAGER_EMAIL} / {MANAGER_PASSWORD} — руководитель проекта")
        print(f"    {MEMBER_EMAIL} / {MEMBER_PASSWORD} — участник")
        print("  Проекты:")
        for project in projects:
            print(f"    - {project.name} ({project.status})")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
