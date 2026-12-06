from enum import Enum


class Role(str, Enum):
    """Роли внутри организации (FR-004, раздел 2.1 спецификации)."""

    ADMIN = "admin"
    MANAGER = "manager"
    MEMBER = "member"

    def __str__(self) -> str:  # Python 3.10: str(Enum) иначе даёт "Role.ADMIN"
        return self.value


ROLE_LABELS: dict[str, str] = {
    Role.ADMIN: "Администратор",
    Role.MANAGER: "Руководитель проекта",
    Role.MEMBER: "Участник",
}

ROLE_RANK: dict[str, int] = {
    Role.MEMBER: 1,
    Role.MANAGER: 2,
    Role.ADMIN: 3,
}


class ProjectStatus(str, Enum):
    PLANNED = "planned"
    ACTIVE = "active"
    ON_HOLD = "on_hold"
    COMPLETED = "completed"
    CANCELLED = "cancelled"

    def __str__(self) -> str:
        return self.value


class TaskStatus(str, Enum):
    TODO = "todo"
    IN_PROGRESS = "in_progress"
    REVIEW = "review"
    DONE = "done"
    BLOCKED = "blocked"

    def __str__(self) -> str:
        return self.value


TASK_STATUS_LABELS: dict[str, str] = {
    TaskStatus.TODO: "К выполнению",
    TaskStatus.IN_PROGRESS: "В работе",
    TaskStatus.REVIEW: "На проверке",
    TaskStatus.DONE: "Завершена",
    TaskStatus.BLOCKED: "Заблокирована",
}

PROJECT_STATUS_LABELS: dict[str, str] = {
    ProjectStatus.PLANNED: "Запланирован",
    ProjectStatus.ACTIVE: "Активен",
    ProjectStatus.ON_HOLD: "Приостановлен",
    ProjectStatus.COMPLETED: "Завершён",
    ProjectStatus.CANCELLED: "Отменён",
}


class Priority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"

    def __str__(self) -> str:
        return self.value


PRIORITY_LABELS: dict[str, str] = {
    Priority.LOW: "Низкий",
    Priority.MEDIUM: "Средний",
    Priority.HIGH: "Высокий",
    Priority.CRITICAL: "Критический",
}

DONE_TASK_STATUSES = {TaskStatus.DONE}
