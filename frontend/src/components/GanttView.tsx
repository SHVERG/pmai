import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Flag, GitBranch, Info } from "lucide-react";
import { useMemo } from "react";

import { Badge, Card, CardContent, CardHeader, EmptyState, Spinner } from "./ui";
import { projectApi } from "../lib/api";
import type { GanttTask, TaskStatus } from "../lib/types";
import { formatDate } from "../lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;
const ROW_HEIGHT = 32;

const STATUS_BAR: Record<TaskStatus, string> = {
  todo: "bg-slate-300",
  in_progress: "bg-sky-500",
  review: "bg-amber-500",
  done: "bg-emerald-500",
  blocked: "bg-rose-500",
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "К выполнению",
  in_progress: "В работе",
  review: "На проверке",
  done: "Выполнена",
  blocked: "Заблокирована",
};

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00`);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat("ru-RU", { month: "short", year: "numeric" }).format(date);
}

export function GanttView({ projectId }: { projectId: string }) {
  const ganttQuery = useQuery({
    queryKey: ["gantt", projectId],
    queryFn: () => projectApi.gantt(projectId),
  });

  const rows = useMemo(() => ganttQuery.data?.tasks ?? [], [ganttQuery.data]);

  const span = useMemo(() => {
    const starts = rows
      .map((task) => parseDate(task.start_date))
      .filter((value): value is Date => value !== null);
    const ends = rows
      .map((task) => parseDate(task.end_date))
      .filter((value): value is Date => value !== null);
    const projectStart = parseDate(ganttQuery.data?.start_date ?? null);
    const projectEnd = parseDate(ganttQuery.data?.end_date ?? null);
    if (projectStart) starts.push(projectStart);
    if (projectEnd) ends.push(projectEnd);
    if (starts.length === 0 || ends.length === 0) return null;
    const start = new Date(Math.min(...starts.map((d) => d.getTime())));
    const end = new Date(Math.max(...ends.map((d) => d.getTime())));
    const totalDays = Math.max(daysBetween(start, end) + 1, 1);
    return { start, end, totalDays };
  }, [rows, ganttQuery.data]);

  const months = useMemo(() => {
    if (!span) return [];
    const result: Array<{ key: string; label: string; width: number }> = [];
    const cursor = new Date(span.start.getFullYear(), span.start.getMonth(), 1);
    while (cursor <= span.end) {
      const monthStart = cursor < span.start ? span.start : cursor;
      const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      const monthEnd = nextMonth > addDays(span.end, 1) ? addDays(span.end, 1) : nextMonth;
      const days = Math.max(daysBetween(monthStart, monthEnd), 0);
      if (days > 0) {
        result.push({
          key: isoDate(cursor),
          label: monthLabel(cursor),
          width: (days / span.totalDays) * 100,
        });
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return result;
  }, [span]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayOffset =
    span && today >= span.start && today <= span.end
      ? (daysBetween(span.start, today) / span.totalDays) * 100
      : null;

  const rowIndex = useMemo(
    () => new Map(rows.map((task, index) => [task.id, index])),
    [rows],
  );

  function position(task: GanttTask): { left: number; width: number } | null {
    if (!span) return null;
    const start = parseDate(task.start_date);
    const end = parseDate(task.end_date);
    if (!start) return null;
    const left = (daysBetween(span.start, start) / span.totalDays) * 100;
    if (task.is_milestone || !end) {
      return { left, width: 0 };
    }
    const length = Math.max(daysBetween(start, end) + 1, 1);
    return { left, width: (length / span.totalDays) * 100 };
  }

  const dependencies = useMemo(() => {
    if (!span) return [];
    const links: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = [];
    rows.forEach((task) => {
      const target = position(task);
      const targetIndex = rowIndex.get(task.id);
      if (!target || targetIndex === undefined) return;
      task.depends_on_ids.forEach((depId) => {
        const predecessor = rows.find((item) => item.id === depId);
        const predecessorIndex = rowIndex.get(depId);
        if (!predecessor || predecessorIndex === undefined) return;
        const source = position(predecessor);
        if (!source) return;
        links.push({
          key: `${task.id}-${depId}`,
          x1: source.left + source.width,
          y1: (predecessorIndex + 0.5) * 100,
          x2: target.left,
          y2: (targetIndex + 0.5) * 100,
        });
      });
    });
    return links;
  }, [span, rows, rowIndex]);

  const criticalTasks = rows.filter((task) => task.is_critical);

  if (ganttQuery.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (ganttQuery.isError || !ganttQuery.data) {
    return (
      <EmptyState
        title="Диаграмма недоступна"
        description="Не удалось загрузить план проекта."
      />
    );
  }

  const data = ganttQuery.data;

  if (rows.length === 0 || !span) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={<CalendarRange className="h-8 w-8" />}
            title="Нет данных для диаграммы"
            description="Заполните сроки задач, чтобы построить диаграмму Ганта и рассчитать критический путь."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Диаграмма Ганта"
        description="План работ с зависимостями. Красным выделен критический путь — задачи, задержка которых сдвигает весь проект."
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge className="bg-rose-50 text-rose-700 ring-rose-200">
              <GitBranch className="mr-1 h-3 w-3" /> Критический путь: {criticalTasks.length}{" "}
              {criticalTasks.length === 1 ? "задача" : "задач"}
            </Badge>
            <Badge className="bg-slate-100 text-slate-600 ring-slate-200">
              {data.critical_path_days} дн.
            </Badge>
            <span>
              {formatDate(data.start_date)} — {formatDate(data.end_date)}
            </span>
          </div>
        }
      />
      <CardContent className="space-y-3">
        {data.warning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            {data.warning}
          </div>
        )}

        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="flex border-b pb-2 text-xs font-medium text-muted-foreground">
              <div className="w-56 shrink-0 pr-3">Задача</div>
              <div className="relative flex flex-1">
                {months.map((month) => (
                  <div
                    key={month.key}
                    style={{ width: `${month.width}%` }}
                    className="truncate border-l pl-1 first:border-l-0"
                  >
                    {month.label}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex">
              <div className="w-56 shrink-0">
                {rows.map((task) => (
                  <div
                    key={task.id}
                    style={{ height: ROW_HEIGHT }}
                    className={`flex items-center truncate border-b border-border/40 pr-3 text-sm last:border-b-0 ${
                      task.parent_id ? "pl-5 text-muted-foreground" : "font-medium"
                    }`}
                    title={task.title}
                  >
                    {task.parent_id && <span className="mr-1 text-muted-foreground">└</span>}
                    <span className="truncate">{task.title}</span>
                    {task.is_critical && (
                      <span className="ml-1 shrink-0 text-[10px] font-medium text-rose-600">
                        критич.
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="relative flex-1">
                {todayOffset !== null && (
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 z-20 border-l border-dashed border-primary/60"
                    style={{ left: `${todayOffset}%` }}
                  >
                    <span className="absolute -top-4 -translate-x-1/2 bg-card px-1 text-[10px] text-primary">
                      сегодня
                    </span>
                  </div>
                )}

                <svg
                  className="pointer-events-none absolute inset-0 z-0 h-full w-full"
                  viewBox={`0 0 100 ${rows.length * 100}`}
                  preserveAspectRatio="none"
                >
                  {dependencies.map((link) => (
                    <polyline
                      key={link.key}
                      points={`${link.x1},${link.y1} ${Math.max(link.x2 - 0.4, 0)},${link.y1} ${Math.max(
                        link.x2 - 0.4,
                        0,
                      )},${link.y2} ${link.x2},${link.y2}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1"
                      className="text-slate-400"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </svg>

                <div className="relative z-10">
                  {rows.map((task) => {
                    const bar = position(task);
                    return (
                      <div
                        key={task.id}
                        style={{ height: ROW_HEIGHT }}
                        className="relative border-b border-border/40 last:border-b-0"
                      >
                        {bar && task.is_milestone ? (
                          <div
                            className="absolute top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-amber-600 bg-amber-300"
                            style={{ left: `${bar.left}%` }}
                            title={`${task.title} — веха`}
                          />
                        ) : (
                          bar && (
                            <div
                              className={`absolute top-1/2 h-4 -translate-y-1/2 rounded ${
                                STATUS_BAR[task.status]
                              } ${
                                task.is_critical
                                  ? "ring-2 ring-rose-500 ring-offset-1 ring-offset-background"
                                  : ""
                              }`}
                              style={{
                                left: `${bar.left}%`,
                                width: `${Math.max(bar.width, 0.6)}%`,
                              }}
                              title={`${task.title} · ${STATUS_LABELS[task.status]} · ${task.duration_days} дн.${
                                task.is_critical
                                  ? " · критическая задача"
                                  : task.slack_days > 0
                                    ? ` · запас ${task.slack_days} дн.`
                                    : ""
                              }`}
                            >
                              {task.duration_days >= 6 && (
                                <span className="flex h-full items-center gap-1 px-1 text-[10px] font-medium text-white/90">
                                  <Flag className="h-2.5 w-2.5" />
                                  {task.duration_days} дн.
                                </span>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1 text-xs text-muted-foreground">
          {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((status) => (
            <span key={status} className="flex items-center gap-1.5">
              <span className={`h-3 w-4 rounded ${STATUS_BAR[status]}`} />
              {STATUS_LABELS[status]}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-4 rounded bg-slate-300 ring-2 ring-rose-500" />
            Критический путь
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rotate-45 border border-amber-600 bg-amber-300" />
            Веха
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
