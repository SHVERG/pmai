import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  FolderKanban,
  ListTodo,
} from "lucide-react";
import { Link } from "react-router-dom";

import { PageHeader } from "../components/PageHeader";
import { Badge, Card, CardContent, CardHeader, EmptyState, Progress, Spinner } from "../components/ui";
import { dashboardApi } from "../lib/api";
import {
  priorityLabel,
  priorityStyle,
  projectStatusLabel,
  projectStatusStyle,
  taskStatusLabel,
  taskStatusStyle,
} from "../lib/labels";
import { formatDate } from "../lib/utils";

function StatCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-3xl font-semibold tracking-tight">{value}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${tone}`}>
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: dashboardApi.get });

  if (dashboard.isLoading) {
    return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;
  }

  if (dashboard.isError || !dashboard.data) {
    return (
      <EmptyState
        title="Не удалось загрузить обзор"
        description="Проверьте подключение к backend и обновите страницу."
      />
    );
  }

  const data = dashboard.data;

  return (
    <div>
      <PageHeader
        title="Обзор"
        description="Сводка по проектам и задачам текущей организации."
        actions={
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm font-medium shadow-sm hover:bg-secondary"
          >
            Все проекты <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Активные проекты"
          value={data.active_projects}
          hint={`Всего проектов: ${data.total_projects}`}
          icon={<FolderKanban className="h-5 w-5" />}
          tone="bg-indigo-50 text-indigo-600"
        />
        <StatCard
          label="Открытые задачи"
          value={data.open_tasks}
          hint={`Завершено: ${data.done_tasks}`}
          icon={<ListTodo className="h-5 w-5" />}
          tone="bg-sky-50 text-sky-600"
        />
        <StatCard
          label="Просрочено"
          value={data.overdue_tasks}
          hint={data.overdue_tasks ? "Требуют внимания" : "Просрочек нет"}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="bg-rose-50 text-rose-600"
        />
        <StatCard
          label="Выполнение"
          value={`${data.completion_percent}%`}
          hint="По всем задачам"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="bg-emerald-50 text-emerald-600"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Мои задачи"
            description="Назначенные на вас незавершённые задачи"
            action={
              <Link to="/projects" className="text-sm font-medium text-primary hover:underline">
                К проектам
              </Link>
            }
          />
          <CardContent className="space-y-3">
            {data.my_tasks.length === 0 ? (
              <EmptyState
                icon={<CircleDashed className="h-8 w-8" />}
                title="Активных задач нет"
                description="Назначенные задачи появятся здесь."
                className="border-0 bg-transparent py-8"
              />
            ) : (
              data.my_tasks.map((task) => (
                <Link
                  key={task.id}
                  to={`/projects/${task.project_id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-secondary/40"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-medium">{task.title}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge className={taskStatusStyle[task.status]}>
                        {taskStatusLabel(task.status)}
                      </Badge>
                      <Badge className={priorityStyle[task.priority]}>
                        {priorityLabel(task.priority)}
                      </Badge>
                      <span className={task.is_overdue ? "font-medium text-rose-600" : ""}>
                        до {formatDate(task.end_date)}
                      </span>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Проекты" description="Последние изменения" />
          <CardContent className="space-y-4">
            {data.recent_projects.length === 0 ? (
              <EmptyState
                icon={<FolderKanban className="h-8 w-8" />}
                title="Проектов пока нет"
                description="Создайте первый проект в разделе «Проекты»."
                className="border-0 bg-transparent py-8"
              />
            ) : (
              data.recent_projects.map((project) => (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className="block space-y-2 rounded-lg border p-3 transition-colors hover:bg-secondary/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{project.name}</p>
                    <Badge className={projectStatusStyle[project.status]}>
                      {projectStatusLabel(project.status)}
                    </Badge>
                  </div>
                  <Progress value={project.progress} />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{project.progress}% выполнено</span>
                    <span>до {formatDate(project.end_date)}</span>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
