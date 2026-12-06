import { CheckCircle2, Circle, Clock, Flag, MessageSquare, Plus, TriangleAlert } from "lucide-react";

import { TASK_STATUSES, priorityLabel, priorityStyle, taskStatusLabel, taskStatusStyle } from "../lib/labels";
import type { Task } from "../lib/types";
import { cn, formatDate, formatMinutes, pluralize } from "../lib/utils";
import { Avatar, Badge } from "./ui";

export function TaskList({
  tasks,
  onEdit,
  onAddSubtask,
  canManage,
}: {
  tasks: Task[];
  onEdit: (task: Task) => void;
  onAddSubtask: (task: Task) => void;
  canManage: boolean;
}) {
  const roots = tasks.filter((task) => !task.parent_id);
  const childrenByParent = tasks.reduce<Record<string, Task[]>>((acc, task) => {
    if (task.parent_id) {
      acc[task.parent_id] = [...(acc[task.parent_id] ?? []), task];
    }
    return acc;
  }, {});

  if (roots.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Задач нет. Добавьте первую задачу или сформируйте план с помощью ИИ.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="hidden grid-cols-[minmax(0,1fr)_130px_110px_150px_120px_90px] gap-3 border-b bg-secondary/40 px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground xl:grid">
        <span>Задача</span>
        <span>Статус</span>
        <span>Приоритет</span>
        <span>Срок</span>
        <span>Исполнители</span>
        <span className="text-right">Учёт</span>
      </div>

      <div className="divide-y">
        {roots.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            children={childrenByParent[task.id] ?? []}
            onEdit={onEdit}
            onAddSubtask={onAddSubtask}
            canManage={canManage}
          />
        ))}
      </div>
    </div>
  );
}

function TaskRow({
  task,
  children,
  onEdit,
  onAddSubtask,
  canManage,
  isChild = false,
}: {
  task: Task;
  children: Task[];
  onEdit: (task: Task) => void;
  onAddSubtask: (task: Task) => void;
  canManage: boolean;
  isChild?: boolean;
}) {
  const statusMeta = TASK_STATUSES.find((item) => item.value === task.status);

  return (
    <>
      <div
        className={cn(
          "group grid cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-secondary/30",
          "xl:grid-cols-[minmax(0,1fr)_130px_110px_150px_120px_90px] xl:items-center",
          isChild && "bg-secondary/10 pl-10",
        )}
        onClick={() => onEdit(task)}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-start gap-2">
            <span className="mt-1 shrink-0 text-muted-foreground">
              {task.status === "done" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : task.is_milestone ? (
                <Flag className="h-4 w-4 text-amber-500" />
              ) : (
                <Circle className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "truncate text-sm font-medium",
                  task.status === "done" && "text-muted-foreground line-through",
                )}
              >
                {task.title}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {task.is_milestone && <span className="text-amber-600">Контрольная точка</span>}
                {task.subtask_count > 0 && (
                  <span>
                    {task.subtask_done_count}/{task.subtask_count}{" "}
                    {pluralize(task.subtask_count, "подзадача", "подзадачи", "подзадач")}
                  </span>
                )}
                {task.comment_count > 0 && (
                  <span className="flex items-center gap-0.5">
                    <MessageSquare className="h-3 w-3" /> {task.comment_count}
                  </span>
                )}
                {task.depends_on_ids.length > 0 && (
                  <span className="flex items-center gap-0.5 text-amber-600">
                    <TriangleAlert className="h-3 w-3" /> зависит от {task.depends_on_ids.length}
                  </span>
                )}
              </div>
            </div>
            {canManage && !isChild && (
              <button
                type="button"
                title="Добавить подзадачу"
                className="ml-auto hidden shrink-0 rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground group-hover:block"
                onClick={(event) => {
                  event.stopPropagation();
                  onAddSubtask(task);
                }}
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 xl:hidden">
          <Badge className={taskStatusStyle[task.status]}>{statusMeta?.label ?? task.status}</Badge>
          <Badge className={priorityStyle[task.priority]}>{priorityLabel(task.priority)}</Badge>
          <span
            className={cn(
              "text-xs",
              task.is_overdue ? "font-medium text-rose-600" : "text-muted-foreground",
            )}
          >
            {formatDate(task.start_date)} — {formatDate(task.end_date)}
          </span>
          {task.assignees.length > 0 && (
            <span className="flex -space-x-1.5">
              {task.assignees.slice(0, 3).map((user) => (
                <Avatar key={user.id} name={user.full_name} size="sm" />
              ))}
              {task.assignees.length > 3 && (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-[10px] ring-2 ring-white">
                  +{task.assignees.length - 3}
                </span>
              )}
            </span>
          )}
          {task.spent_minutes > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" /> {formatMinutes(task.spent_minutes)}
            </span>
          )}
        </div>

        <div className="hidden xl:block">
          <Badge className={taskStatusStyle[task.status]}>{statusMeta?.label ?? task.status}</Badge>
        </div>
        <div className="hidden xl:block">
          <Badge className={priorityStyle[task.priority]}>{priorityLabel(task.priority)}</Badge>
        </div>
        <div className="hidden text-xs xl:block">
          <span className={task.is_overdue ? "font-medium text-rose-600" : "text-muted-foreground"}>
            {formatDate(task.start_date)} — {formatDate(task.end_date)}
          </span>
        </div>
        <div className="hidden items-center gap-1 xl:flex">
          {task.assignees.length === 0 ? (
            <span className="text-xs text-muted-foreground">Не назначены</span>
          ) : (
            <span className="flex -space-x-1.5">
              {task.assignees.slice(0, 3).map((user) => (
                <Avatar key={user.id} name={user.full_name} size="sm" />
              ))}
              {task.assignees.length > 3 && (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-[10px] ring-2 ring-white">
                  +{task.assignees.length - 3}
                </span>
              )}
            </span>
          )}
        </div>
        <div className="hidden text-right text-xs text-muted-foreground xl:block">
          {task.spent_minutes > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" /> {formatMinutes(task.spent_minutes)}
            </span>
          ) : (
            <span className="text-muted-foreground/60">—</span>
          )}
        </div>
      </div>

      {children.map((child) => (
        <TaskRow
          key={child.id}
          task={child}
          children={[]}
          onEdit={onEdit}
          onAddSubtask={onAddSubtask}
          canManage={canManage}
          isChild
        />
      ))}
    </>
  );
}

export function TaskStatusBadge({ status }: { status: string }) {
  return <Badge className={taskStatusStyle[status]}>{taskStatusLabel(status)}</Badge>;
}
