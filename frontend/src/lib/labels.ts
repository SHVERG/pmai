import type { Priority, ProjectStatus, Role, TaskStatus } from "./types";

export const TASK_STATUSES: Array<{ value: TaskStatus; label: string }> = [
  { value: "todo", label: "К выполнению" },
  { value: "in_progress", label: "В работе" },
  { value: "review", label: "На проверке" },
  { value: "done", label: "Завершена" },
  { value: "blocked", label: "Заблокирована" },
];

export const PROJECT_STATUSES: Array<{ value: ProjectStatus; label: string }> = [
  { value: "planned", label: "Запланирован" },
  { value: "active", label: "Активен" },
  { value: "on_hold", label: "Приостановлен" },
  { value: "completed", label: "Завершён" },
  { value: "cancelled", label: "Отменён" },
];

export const PRIORITIES: Array<{ value: Priority; label: string }> = [
  { value: "low", label: "Низкий" },
  { value: "medium", label: "Средний" },
  { value: "high", label: "Высокий" },
  { value: "critical", label: "Критический" },
];

export const ROLES: Array<{ value: Role; label: string }> = [
  { value: "admin", label: "Администратор" },
  { value: "manager", label: "Руководитель проекта" },
  { value: "member", label: "Участник" },
];

export const taskStatusLabel = (value: string) =>
  TASK_STATUSES.find((item) => item.value === value)?.label ?? value;

export const projectStatusLabel = (value: string) =>
  PROJECT_STATUSES.find((item) => item.value === value)?.label ?? value;

export const priorityLabel = (value: string) =>
  PRIORITIES.find((item) => item.value === value)?.label ?? value;

export const roleLabel = (value: string) => ROLES.find((item) => item.value === value)?.label ?? value;

export const taskStatusStyle: Record<string, string> = {
  todo: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-blue-50 text-blue-700 ring-blue-200",
  review: "bg-amber-50 text-amber-700 ring-amber-200",
  done: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  blocked: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const projectStatusStyle: Record<string, string> = {
  planned: "bg-slate-100 text-slate-700 ring-slate-200",
  active: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  on_hold: "bg-amber-50 text-amber-700 ring-amber-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const priorityStyle: Record<string, string> = {
  low: "bg-slate-100 text-slate-600 ring-slate-200",
  medium: "bg-sky-50 text-sky-700 ring-sky-200",
  high: "bg-orange-50 text-orange-700 ring-orange-200",
  critical: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const KANBAN_COLUMNS: Array<{ status: TaskStatus; label: string; accent: string }> = [
  { status: "todo", label: "К выполнению", accent: "bg-slate-400" },
  { status: "in_progress", label: "В работе", accent: "bg-blue-500" },
  { status: "review", label: "На проверке", accent: "bg-amber-500" },
  { status: "done", label: "Завершена", accent: "bg-emerald-500" },
  { status: "blocked", label: "Заблокирована", accent: "bg-rose-500" },
];

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "user.registered": "Регистрация пользователя",
  "organization.created": "Создана организация",
  "organization.updated": "Организация изменена",
  "member.invited": "Приглашён участник",
  "member.joined": "Участник присоединился",
  "member.role_changed": "Изменена роль участника",
  "member.removed": "Участник удалён",
  "project.created": "Создан проект",
  "project.created_from_plan": "Создан проект по плану ИИ",
  "project.updated": "Проект изменён",
  "project.deleted": "Проект удалён",
  "project.member_added": "Добавлен участник проекта",
  "project.member_removed": "Удалён участник проекта",
  "task.created": "Создана задача",
  "task.updated": "Задача изменена",
  "task.deleted": "Задача удалена",
  "comment.created": "Добавлен комментарий",
  "comment.deleted": "Удалён комментарий",
  "time.logged": "Учтено время",
  "ai.chat": "Запрос к ИИ",
  "ai.plan_generated": "Сгенерирован план ИИ",
};
