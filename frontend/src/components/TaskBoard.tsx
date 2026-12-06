import { CalendarDays, Flag, MessageSquare } from "lucide-react";
import { useState } from "react";

import { KANBAN_COLUMNS, priorityLabel, priorityStyle } from "../lib/labels";
import type { Task, TaskStatus } from "../lib/types";
import { cn, formatDate, pluralize } from "../lib/utils";
import { Avatar, Badge } from "./ui";

export function TaskBoard({
  tasks,
  onEdit,
  onStatusChange,
}: {
  tasks: Task[];
  onEdit: (task: Task) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const roots = tasks.filter((task) => !task.parent_id);

  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {KANBAN_COLUMNS.map((column) => {
        const columnTasks = roots.filter((task) => task.status === column.status);
        return (
          <div
            key={column.status}
            className={cn(
              "flex w-[290px] shrink-0 flex-col rounded-xl border bg-secondary/30 transition-colors",
              overColumn === column.status && "border-primary/50 bg-primary/5",
            )}
            onDragOver={(event) => {
              event.preventDefault();
              setOverColumn(column.status);
            }}
            onDragLeave={() => setOverColumn((prev) => (prev === column.status ? null : prev))}
            onDrop={(event) => {
              event.preventDefault();
              setOverColumn(null);
              const task = roots.find((item) => item.id === draggingId);
              setDraggingId(null);
              if (task && task.status !== column.status) {
                onStatusChange(task, column.status);
              }
            }}
          >
            <div className="flex items-center justify-between px-3 py-3">
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 rounded-full", column.accent)} />
                <span className="text-sm font-medium">{column.label}</span>
              </div>
              <span className="rounded-full bg-card px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-border">
                {columnTasks.length}
              </span>
            </div>

            <div className="flex-1 space-y-2 px-2 pb-3">
              {columnTasks.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  Нет задач
                </div>
              ) : (
                columnTasks.map((task) => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={() => setDraggingId(task.id)}
                    onDragEnd={() => setDraggingId(null)}
                    onClick={() => onEdit(task)}
                    className={cn(
                      "cursor-pointer space-y-2 rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md",
                      draggingId === task.id && "opacity-50",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={cn(
                          "text-sm font-medium leading-snug",
                          task.status === "done" && "text-muted-foreground line-through",
                        )}
                      >
                        {task.title}
                      </p>
                      {task.is_milestone && <Flag className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className={priorityStyle[task.priority]}>
                        {priorityLabel(task.priority)}
                      </Badge>
                      {task.subtask_count > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {task.subtask_done_count}/{task.subtask_count}{" "}
                          {pluralize(task.subtask_count, "подзадача", "подзадачи", "подзадач")}
                        </span>
                      )}
                      {task.comment_count > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                          <MessageSquare className="h-3 w-3" /> {task.comment_count}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span
                        className={cn(
                          "flex items-center gap-1 text-xs",
                          task.is_overdue ? "font-medium text-rose-600" : "text-muted-foreground",
                        )}
                      >
                        <CalendarDays className="h-3 w-3" />
                        {formatDate(task.end_date)}
                      </span>
                      {task.assignees.length > 0 && (
                        <span className="flex -space-x-1.5">
                          {task.assignees.slice(0, 3).map((user) => (
                            <Avatar key={user.id} name={user.full_name} size="sm" />
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
