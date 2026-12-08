import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  BrainCircuit,
  CalendarDays,
  Columns3,
  ChartGantt,
  History,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { useAuth } from "../components/AuthProvider";
import { GanttView } from "../components/GanttView";
import { PageHeader } from "../components/PageHeader";
import { ProjectDialog } from "../components/ProjectDialog";
import { ProjectReviewPanel } from "../components/ProjectReviewPanel";
import { TaskBoard } from "../components/TaskBoard";
import { TaskDialog } from "../components/TaskDialog";
import { TaskList } from "../components/TaskList";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Progress,
  Select,
  Spinner,
} from "../components/ui";
import { apiErrorMessage, orgApi, projectApi, taskApi } from "../lib/api";
import {
  AUDIT_ACTION_LABELS,
  PRIORITIES,
  PROJECT_STATUSES,
  TASK_STATUSES,
  priorityLabel,
  priorityStyle,
  projectStatusLabel,
  projectStatusStyle,
} from "../lib/labels";
import type { Task, TaskStatus } from "../lib/types";
import { formatDate, formatDateTime, pluralize } from "../lib/utils";

type TabKey = "overview" | "tasks" | "gantt" | "review" | "members" | "history";

export function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const projectId = id as string;
  const { role, user } = useAuth();
  const canManage = role === "admin" || role === "manager";
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>("overview");
  const [view, setView] = useState<"list" | "board">("list");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [mine, setMine] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [taskDialog, setTaskDialog] = useState<{
    open: boolean;
    task: Task | null;
    parentTask: Task | null;
  }>({ open: false, task: null, parentTask: null });

  const projectQuery = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => projectApi.get(projectId),
  });
  const tasksQuery = useQuery({
    queryKey: ["tasks", projectId],
    queryFn: () => taskApi.list(projectId),
  });
  const membersQuery = useQuery({ queryKey: ["org-members"], queryFn: orgApi.members });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: orgApi.categories });
  const historyQuery = useQuery({
    queryKey: ["project-history", projectId],
    queryFn: () => projectApi.history(projectId),
    enabled: tab === "history",
  });

  function invalidateProject() {
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const statusMutation = useMutation({
    mutationFn: ({ task, status }: { task: Task; status: TaskStatus }) =>
      taskApi.update(task.id, { status }),
    onSuccess: () => {
      invalidateProject();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const archiveMutation = useMutation({
    mutationFn: (archived: boolean) => projectApi.update(projectId, { is_archived: archived }),
    onSuccess: (project) => {
      toast.success(project.is_archived ? "Проект отправлен в архив" : "Проект восстановлен");
      invalidateProject();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => projectApi.remove(projectId),
    onSuccess: () => {
      toast.success("Проект удалён");
      navigate("/projects");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const addMemberMutation = useMutation({
    mutationFn: (userId: string) => projectApi.addMember(projectId, userId),
    onSuccess: () => {
      toast.success("Участник добавлен в проект");
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => projectApi.removeMember(projectId, userId),
    onSuccess: () => {
      toast.success("Участник удалён из проекта");
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const filteredTasks = useMemo(() => {
    const list = tasksQuery.data ?? [];
    return list.filter((task) => {
      if (statusFilter && task.status !== statusFilter) return false;
      if (mine && !task.assignees.some((assignee) => assignee.id === user?.id)) return false;
      if (search && !task.title.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [tasksQuery.data, statusFilter, mine, search, user?.id]);

  if (projectQuery.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (projectQuery.isError || !projectQuery.data) {
    return (
      <EmptyState
        title="Проект недоступен"
        description="Возможно, он удалён или у вас нет прав на просмотр."
        action={<Button onClick={() => navigate("/projects")}>К списку проектов</Button>}
      />
    );
  }

  const project = projectQuery.data;
  const availableMembers = (membersQuery.data ?? []).filter(
    (member) => !project.members.some((projectMember) => projectMember.id === member.user.id),
  );

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: "overview", label: "Обзор", icon: null },
    { key: "tasks", label: `Задачи (${project.task_count})`, icon: null },
    {
      key: "gantt",
      label: "Диаграмма Ганта",
      icon: <ChartGantt className="h-3.5 w-3.5" />,
    },
    {
      key: "review",
      label: "AI-ревью",
      icon: <BrainCircuit className="h-3.5 w-3.5" />,
    },
    { key: "members", label: `Участники (${project.members.length})`, icon: null },
    { key: "history", label: "История", icon: <History className="h-3.5 w-3.5" /> },
  ];

  return (
    <div>
      <Link
        to="/projects"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Проекты
      </Link>

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {project.name}
            <Badge className={projectStatusStyle[project.status]}>
              {projectStatusLabel(project.status)}
            </Badge>
            {project.is_archived && (
              <Badge className="bg-slate-100 text-slate-500 ring-slate-200">Архив</Badge>
            )}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" /> {formatDate(project.start_date)} —{" "}
              {formatDate(project.end_date)}
            </span>
            <span>
              {project.done_count} из {project.task_count}{" "}
              {pluralize(project.task_count, "задача", "задачи", "задач")} выполнено
            </span>
          </span>
        }
        actions={
          <>
            {canManage && (
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" /> Изменить
              </Button>
            )}
            <Link
              to={`/ai?project=${project.id}`}
              className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-4 text-sm font-medium shadow-sm hover:bg-secondary"
            >
              <BrainCircuit className="h-4 w-4" /> Спросить ИИ
            </Link>
            {canManage && (
              <Button
                onClick={() => setTaskDialog({ open: true, task: null, parentTask: null })}
              >
                <Plus className="h-4 w-4" /> Задача
              </Button>
            )}
          </>
        }
      />

      <div className="mb-5 flex gap-1 overflow-x-auto rounded-lg border bg-card p-1">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === item.key
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="О проекте" />
            <CardContent className="space-y-5">
              <section>
                <h4 className="mb-1 text-sm font-medium">Описание</h4>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {project.description || "Описание не заполнено"}
                </p>
              </section>
              <section>
                <h4 className="mb-1 text-sm font-medium">Цель</h4>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {project.goal || "Цель не указана"}
                </p>
              </section>
              <section>
                <h4 className="mb-1 text-sm font-medium">Ожидаемые результаты</h4>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {project.expected_results || "Не указаны"}
                </p>
              </section>
            </CardContent>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader title="Прогресс" />
              <CardContent className="space-y-3">
                <div className="flex items-end justify-between">
                  <span className="text-3xl font-semibold">{project.progress}%</span>
                  <span className="text-sm text-muted-foreground">
                    {project.done_count}/{project.task_count}
                  </span>
                </div>
                <Progress value={project.progress} />
                <dl className="grid grid-cols-2 gap-3 pt-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Приоритет</dt>
                    <dd className="mt-0.5">
                      <Badge className={priorityStyle[project.priority]}>
                        {priorityLabel(project.priority)}
                      </Badge>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Категория</dt>
                    <dd className="mt-0.5 text-sm">{project.category?.name ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Создал</dt>
                    <dd className="mt-0.5 text-sm">{project.created_by?.full_name ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Обновлён</dt>
                    <dd className="mt-0.5 text-sm">{formatDate(project.updated_at)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Команда" />
              <CardContent className="space-y-3">
                {project.members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Участники не добавлены</p>
                ) : (
                  project.members.map((member) => (
                    <div key={member.id} className="flex items-center gap-2.5">
                      <Avatar name={member.full_name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{member.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {canManage && (
              <Card>
                <CardContent className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => archiveMutation.mutate(!project.is_archived)}
                    loading={archiveMutation.isPending}
                  >
                    <Archive className="h-4 w-4" />
                    {project.is_archived ? "Восстановить" : "В архив"}
                  </Button>
                  {role === "admin" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      onClick={() => {
                        if (window.confirm(`Удалить проект «${project.name}» безвозвратно?`)) {
                          deleteMutation.mutate();
                        }
                      }}
                      loading={deleteMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4" /> Удалить
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Поиск задач"
                  className="pl-9"
                />
              </div>
              <Select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="w-auto min-w-[170px]"
              >
                <option value="">Все статусы</option>
                {TASK_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input"
                  checked={mine}
                  onChange={(event) => setMine(event.target.checked)}
                />
                Только мои
              </label>
              <div className="flex rounded-md border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => setView("list")}
                  className={`rounded px-2.5 py-1.5 ${view === "list" ? "bg-secondary" : "text-muted-foreground"}`}
                  title="Список"
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setView("board")}
                  className={`rounded px-2.5 py-1.5 ${view === "board" ? "bg-secondary" : "text-muted-foreground"}`}
                  title="Kanban"
                >
                  <Columns3 className="h-4 w-4" />
                </button>
              </div>
            </CardContent>
          </Card>

          {tasksQuery.isLoading ? (
            <div className="flex justify-center py-16">
              <Spinner className="h-8 w-8" />
            </div>
          ) : view === "list" ? (
            <TaskList
              tasks={filteredTasks}
              canManage={canManage}
              onEdit={(task) => setTaskDialog({ open: true, task, parentTask: null })}
              onAddSubtask={(task) =>
                setTaskDialog({ open: true, task: null, parentTask: task })
              }
            />
          ) : (
            <TaskBoard
              tasks={filteredTasks}
              onEdit={(task) => setTaskDialog({ open: true, task, parentTask: null })}
              onStatusChange={(task, status) => statusMutation.mutate({ task, status })}
            />
          )}
        </div>
      )}

      {tab === "gantt" && <GanttView projectId={projectId} />}

      {tab === "review" && (
        <ProjectReviewPanel projectId={projectId} canManage={canManage} />
      )}

      {tab === "members" && (
        <Card>
          <CardHeader
            title="Участники проекта"
            description="Участники получают доступ к проекту и его задачам."
            action={
              canManage &&
              availableMembers.length > 0 && (
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-muted-foreground" />
                  <Select
                    value=""
                    className="h-9 w-56"
                    onChange={(event) => {
                      if (event.target.value) addMemberMutation.mutate(event.target.value);
                    }}
                  >
                    <option value="">Добавить участника…</option>
                    {availableMembers.map((member) => (
                      <option key={member.user.id} value={member.user.id}>
                        {member.user.full_name}
                      </option>
                    ))}
                  </Select>
                </div>
              )
            }
          />
          <CardContent className="space-y-3">
            {project.members.length === 0 ? (
              <EmptyState icon={<Users className="h-8 w-8" />} title="В проекте пока нет участников" />
            ) : (
              project.members.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="flex items-center gap-3">
                    <Avatar name={member.full_name} />
                    <div>
                      <p className="text-sm font-medium">{member.full_name}</p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </div>
                  </div>
                  {canManage && member.id !== project.created_by?.id && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-rose-600"
                      onClick={() => removeMemberMutation.mutate(member.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === "history" && (
        <Card>
          <CardHeader title="История изменений" description="Журнал действий по проекту и задачам." />
          <CardContent>
            {historyQuery.isLoading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : (historyQuery.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Записей пока нет</p>
            ) : (
              <ol className="relative space-y-4 border-l pl-5">
                {(historyQuery.data ?? []).map((entry) => (
                  <li key={entry.id} className="relative">
                    <span className="absolute -left-[1.4rem] top-1.5 h-2 w-2 rounded-full bg-primary/60" />
                    <p className="text-sm font-medium">
                      {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {entry.user_name ?? "Система"} · {formatDateTime(entry.created_at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      )}

      <ProjectDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        project={project}
        categories={categoriesQuery.data ?? []}
        members={membersQuery.data ?? []}
        onSaved={invalidateProject}
      />

      <TaskDialog
        open={taskDialog.open}
        onClose={() => setTaskDialog({ open: false, task: null, parentTask: null })}
        projectId={projectId}
        task={taskDialog.task}
        parentTask={taskDialog.parentTask}
        members={membersQuery.data ?? []}
        tasks={tasksQuery.data ?? []}
        canManage={canManage}
      />
    </div>
  );
}
