"""Демонстрационные данные для прототипа.

Предметная область: управление IT-проектами в малых и средних командах.

Запуск (из каталога backend):
    $env:PYTHONPATH='.'
    ..\\.venv\\Scripts\\python.exe -m app.seed

Пересоздать проекты и диалоги ИИ:
    ..\\.venv\\Scripts\\python.exe -m app.seed --reset

Сид идемпотентен: повторный запуск не создаёт дубликатов. Флаг --reset
удаляет проекты, категории и диалоги ИИ демонстрационной организации,
после чего создаёт их заново.
"""

from __future__ import annotations

import argparse
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import Priority, ProjectStatus, Role, TaskStatus
from app.core.security import hash_password
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.models import (
    AIConversation,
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

ORG_NAME = "IT-команда «Вектор»"
ORG_DESCRIPTION = (
    "Небольшая продуктовая IT-команда: веб-разработка, мобильные приложения "
    "и инфраструктура."
)
LEGACY_ORG_NAME = "СтройПроект"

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


def _reset_demo_content(db: Session, org: Organization) -> None:
    """Удаляет проекты, категории и диалоги ИИ демонстрационной организации."""
    for conversation in db.scalars(
        select(AIConversation).where(AIConversation.organization_id == org.id)
    ).all():
        db.delete(conversation)
    for project in db.scalars(
        select(Project).where(Project.organization_id == org.id)
    ).all():
        db.delete(project)
    db.flush()
    for category in db.scalars(
        select(ProjectCategory).where(ProjectCategory.organization_id == org.id)
    ).all():
        db.delete(category)
    db.flush()


def _seed_projects(
    db: Session,
    org: Organization,
    admin: User,
    manager: User,
    member: User,
) -> None:
    web = _category(db, org, "Веб-разработка", "#6366f1")
    mobile = _category(db, org, "Мобильная разработка", "#0ea5e9")
    devops = _category(db, org, "DevOps и инфраструктура", "#10b981")

    if db.scalar(select(Project).where(Project.organization_id == org.id)):
        return

    # --- Проект 1: личный кабинет для сети кофеен (активный) ---
    loyalty = Project(
        organization_id=org.id,
        name="Личный кабинет для сети кофеен",
        description=(
            "Разработка личного кабинета и программы лояльности для сети кофеен: "
            "заказы, бонусы, история покупок и уведомления."
        ),
        goal=(
            "Запустить личный кабинет с программой лояльности и снизить нагрузку "
            "на колл-центр на 30%."
        ),
        expected_results=(
            "Веб-кабинет, интеграция с POS и платёжным шлюзом, начисление бонусов, "
            "отчётность для маркетинга, обученная команда поддержки."
        ),
        status=ProjectStatus.ACTIVE.value,
        priority=Priority.HIGH.value,
        category_id=web.id,
        start_date=date(2026, 9, 1),
        end_date=date(2027, 2, 28),
        created_by_id=admin.id,
    )
    db.add(loyalty)
    db.flush()

    for user in (admin, manager, member):
        db.add(ProjectMember(project_id=loyalty.id, user_id=user.id))
    db.flush()

    discovery = _task(
        db,
        loyalty,
        title="Аналитика и проектирование интерфейса",
        status=TaskStatus.DONE,
        priority=Priority.HIGH,
        start=date(2026, 9, 1),
        end=date(2026, 9, 25),
        position=0,
        description="Интервью с заказчиком, сценарии использования и прототипы кабинета.",
        assignees=[manager],
    )
    _task(
        db,
        loyalty,
        title="Интервью с сотрудниками кофеен",
        status=TaskStatus.DONE,
        start=date(2026, 9, 1),
        end=date(2026, 9, 7),
        position=0,
        parent=discovery,
        assignees=[member],
    )
    _task(
        db,
        loyalty,
        title="Прототипы кабинета и программы лояльности",
        status=TaskStatus.DONE,
        start=date(2026, 9, 8),
        end=date(2026, 9, 25),
        position=1,
        parent=discovery,
        assignees=[member],
    )
    backend = _task(
        db,
        loyalty,
        title="Разработка backend API",
        status=TaskStatus.IN_PROGRESS,
        priority=Priority.HIGH,
        start=date(2026, 9, 20),
        end=date(2026, 12, 15),
        position=1,
        description="API заказов, бонусного счёта, истории покупок и уведомлений.",
        depends_on=[discovery],
        assignees=[manager, member],
    )
    _task(
        db,
        loyalty,
        title="Модель данных и миграции",
        status=TaskStatus.DONE,
        start=date(2026, 9, 20),
        end=date(2026, 10, 5),
        position=0,
        parent=backend,
        assignees=[member],
    )
    _task(
        db,
        loyalty,
        title="API заказов и бонусов",
        status=TaskStatus.IN_PROGRESS,
        start=date(2026, 10, 6),
        end=date(2026, 12, 1),
        position=1,
        parent=backend,
        assignees=[member],
    )
    frontend = _task(
        db,
        loyalty,
        title="Разработка веб-интерфейса",
        status=TaskStatus.IN_PROGRESS,
        priority=Priority.HIGH,
        start=date(2026, 10, 1),
        end=date(2026, 12, 20),
        position=2,
        description="Каталог, корзина, личный кабинет и история заказов.",
        depends_on=[discovery],
        assignees=[member],
    )
    _task(
        db,
        loyalty,
        title="Каталог и корзина",
        status=TaskStatus.DONE,
        start=date(2026, 10, 1),
        end=date(2026, 11, 5),
        position=0,
        parent=frontend,
        assignees=[member],
    )
    _task(
        db,
        loyalty,
        title="Личный кабинет и история заказов",
        status=TaskStatus.IN_PROGRESS,
        start=date(2026, 11, 6),
        end=date(2026, 12, 20),
        position=1,
        parent=frontend,
        assignees=[member],
    )
    integrations = _task(
        db,
        loyalty,
        title="Интеграция с POS и платёжным шлюзом",
        status=TaskStatus.REVIEW,
        priority=Priority.HIGH,
        start=date(2026, 11, 10),
        end=date(2026, 12, 26),
        position=3,
        description="Обмен заказами с POS, оплата картой и возвраты.",
        depends_on=[backend],
        assignees=[manager],
    )
    qa = _task(
        db,
        loyalty,
        title="Тестирование и приёмка",
        status=TaskStatus.BLOCKED,
        priority=Priority.HIGH,
        start=date(2026, 12, 20),
        end=date(2027, 1, 31),
        position=4,
        description="Блокировано до завершения интеграций и стабилизации API.",
        depends_on=[frontend, integrations],
        assignees=[member],
    )
    _task(
        db,
        loyalty,
        title="Релиз и запуск",
        status=TaskStatus.TODO,
        priority=Priority.CRITICAL,
        start=date(2027, 2, 1),
        end=date(2027, 2, 28),
        position=5,
        milestone=True,
        depends_on=[qa],
        assignees=[admin],
    )

    _comment(
        db,
        backend,
        member,
        "API заказов готово примерно на 70%: остались бонусные операции и пагинация истории.",
        datetime(2026, 12, 3, 10, 15),
    )
    _comment(
        db,
        backend,
        manager,
        "Согласуй формат ответа с фронтендом до пятницы, чтобы не переделывать клиент.",
        datetime(2026, 12, 4, 9, 40),
    )
    _comment(
        db,
        integrations,
        manager,
        "Тестовый контур POS доступен, проверяем сценарий возврата и повторной оплаты.",
        datetime(2026, 12, 5, 16, 5),
    )
    _time_entry(db, backend, member, 480, "Разработка API бонусов", date(2026, 12, 2))
    _time_entry(db, backend, member, 360, "Ревью схемы данных", date(2026, 12, 1))
    _time_entry(db, integrations, manager, 240, "Проверка интеграции с POS", date(2026, 12, 5))

    # --- Проект 2: миграция инфраструктуры в Kubernetes (запланирован) ---
    k8s = Project(
        organization_id=org.id,
        name="Миграция инфраструктуры в Kubernetes",
        description=(
            "Перенос сервисов с виртуальных машин на отказоустойчивый кластер "
            "Kubernetes с автоматизированным CI/CD."
        ),
        goal=(
            "Сократить время развёртывания до 15 минут и обеспечить "
            "отказоустойчивость сервисов."
        ),
        expected_results=(
            "Кластер Kubernetes, CI/CD-пайплайны, мониторинг, регламент "
            "эксплуатации и резервного копирования."
        ),
        status=ProjectStatus.PLANNED.value,
        priority=Priority.HIGH.value,
        category_id=devops.id,
        start_date=date(2027, 1, 12),
        end_date=date(2027, 5, 31),
        created_by_id=manager.id,
    )
    db.add(k8s)
    db.flush()
    for user in (admin, manager):
        db.add(ProjectMember(project_id=k8s.id, user_id=user.id))
    db.flush()

    audit = _task(
        db,
        k8s,
        title="Аудит текущей инфраструктуры",
        status=TaskStatus.TODO,
        priority=Priority.HIGH,
        start=date(2027, 1, 12),
        end=date(2027, 1, 31),
        position=0,
        assignees=[manager],
    )
    design = _task(
        db,
        k8s,
        title="Проектирование кластера и сети",
        status=TaskStatus.TODO,
        priority=Priority.HIGH,
        start=date(2027, 2, 1),
        end=date(2027, 2, 28),
        position=1,
        depends_on=[audit],
        assignees=[manager],
    )
    ci = _task(
        db,
        k8s,
        title="Настройка CI/CD",
        status=TaskStatus.TODO,
        start=date(2027, 3, 1),
        end=date(2027, 3, 31),
        position=2,
        depends_on=[design],
        assignees=[member],
    )
    migration = _task(
        db,
        k8s,
        title="Миграция сервисов",
        status=TaskStatus.TODO,
        priority=Priority.HIGH,
        start=date(2027, 4, 1),
        end=date(2027, 5, 10),
        position=3,
        depends_on=[ci],
        assignees=[member],
    )
    monitoring = _task(
        db,
        k8s,
        title="Мониторинг и резервное копирование",
        status=TaskStatus.TODO,
        start=date(2027, 4, 15),
        end=date(2027, 5, 20),
        position=4,
        depends_on=[ci],
        assignees=[member],
    )
    _task(
        db,
        k8s,
        title="Переключение и отказ от старых серверов",
        status=TaskStatus.TODO,
        priority=Priority.CRITICAL,
        start=date(2027, 5, 21),
        end=date(2027, 5, 31),
        position=5,
        milestone=True,
        depends_on=[migration, monitoring],
        assignees=[admin],
    )

    # --- Проект 3: MVP мобильного приложения доставки (завершён) ---
    delivery = Project(
        organization_id=org.id,
        name="MVP мобильного приложения доставки",
        description=(
            "Разработка MVP мобильного приложения доставки готовых наборов еды "
            "для iOS и Android."
        ),
        goal=(
            "Проверить спрос на доставку и собрать первую тысячу заказов "
            "через мобильное приложение."
        ),
        expected_results=(
            "Опубликованное приложение, онлайн-оплата, статусы заказа "
            "и базовая продуктовая аналитика."
        ),
        status=ProjectStatus.COMPLETED.value,
        priority=Priority.MEDIUM.value,
        category_id=mobile.id,
        start_date=date(2026, 4, 1),
        end_date=date(2026, 8, 31),
        created_by_id=admin.id,
    )
    db.add(delivery)
    db.flush()
    for user in (admin, member):
        db.add(ProjectMember(project_id=delivery.id, user_id=user.id))
    db.flush()

    _task(
        db,
        delivery,
        title="Дизайн и прототип",
        status=TaskStatus.DONE,
        start=date(2026, 4, 1),
        end=date(2026, 4, 30),
        position=0,
        assignees=[member],
    )
    development = _task(
        db,
        delivery,
        title="Разработка приложения",
        status=TaskStatus.DONE,
        start=date(2026, 5, 1),
        end=date(2026, 7, 31),
        position=1,
        assignees=[member],
    )
    _task(
        db,
        delivery,
        title="Оформление заказа и оплата",
        status=TaskStatus.DONE,
        start=date(2026, 5, 1),
        end=date(2026, 6, 30),
        position=0,
        parent=development,
        assignees=[member],
    )
    _task(
        db,
        delivery,
        title="Тестирование и публикация в сторах",
        status=TaskStatus.DONE,
        start=date(2026, 8, 1),
        end=date(2026, 8, 25),
        position=2,
        milestone=True,
        assignees=[member],
    )
    _task(
        db,
        delivery,
        title="Запуск и сбор метрик",
        status=TaskStatus.DONE,
        priority=Priority.HIGH,
        start=date(2026, 8, 26),
        end=date(2026, 8, 31),
        position=3,
        milestone=True,
        depends_on=[development],
        assignees=[admin],
    )


def seed(reset: bool = False) -> None:
    init_db()
    db = SessionLocal()
    try:
        admin = _user(db, ADMIN_EMAIL, "Анна Администратор", ADMIN_PASSWORD)
        manager = _user(db, MANAGER_EMAIL, "Михаил Руководитель", MANAGER_PASSWORD)
        member = _user(db, MEMBER_EMAIL, "Мария Исполнитель", MEMBER_PASSWORD)

        org = db.scalar(select(Organization).where(Organization.name == ORG_NAME))
        legacy_org = db.scalar(
            select(Organization).where(Organization.name == LEGACY_ORG_NAME)
        )
        if not org and legacy_org:
            org = legacy_org
            org.name = ORG_NAME
        if not org:
            org = Organization(
                name=ORG_NAME,
                description=ORG_DESCRIPTION,
                ai_model=None,
                created_by_id=admin.id,
            )
            db.add(org)
            db.flush()
        else:
            org.description = ORG_DESCRIPTION

        _membership(db, org, admin, Role.ADMIN)
        _membership(db, org, manager, Role.MANAGER)
        _membership(db, org, member, Role.MEMBER)

        if reset or legacy_org:
            _reset_demo_content(db, org)

        _seed_projects(db, org, admin, manager, member)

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
    parser = argparse.ArgumentParser(description="Демонстрационные данные PMAI")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="удалить проекты, категории и диалоги ИИ демонстрационной организации",
    )
    args = parser.parse_args()
    seed(reset=args.reset)
