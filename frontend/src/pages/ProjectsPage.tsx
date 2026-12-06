import { useQuery } from "@tanstack/react-query";
import { CalendarDays, FolderKanban, Plus, Search, Sparkles, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { AiPlanDialog } from "../components/AiPlanDialog";
import { useAuth } from "../components/AuthProvider";
import { PageHeader } from "../components/PageHeader";
import { ProjectDialog } from "../components/ProjectDialog";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Progress,
  Select,
  Spinner,
} from "../components/ui";
import { orgApi, projectApi } from "../lib/api";
import {
  PROJECT_STATUSES,
  PRIORITIES,
  priorityStyle,
  projectStatusLabel,
  projectStatusStyle,
} from "../lib/labels";
import { formatDate, pluralize } from "../lib/utils";

export function ProjectsPage() {
  const { role } = useAuth();
  const canManage = role === "admin" || role === "manager";

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ["projects", { search, status, categoryId, includeArchived }],
    queryFn: () =>
      projectApi.list({
        search: search || undefined,
        status: status || undefined,
        category_id: categoryId || undefined,
        include_archived: includeArchived,
      }),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: orgApi.categories,
  });

  const membersQuery = useQuery({
    queryKey: ["org-members"],
    queryFn: orgApi.members,
    enabled: createOpen,
  });

  const projects = useMemo(() => {
    const list = projectsQuery.data ?? [];
    return priority ? list.filter((project) => project.priority === priority) : list;
  }, [projectsQuery.data, priority]);

  return (
    <div>
      <PageHeader
        title="Проекты"
        description="Портфель проектов организации: сроки, прогресс и участники."
        actions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setPlanOpen(true)}>
                <Sparkles className="h-4 w-4" /> План с ИИ
              </Button>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Новый проект
              </Button>
            </>
          ) : undefined
        }
      />

      <Card className="mb-5">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск по названию и описанию"
              className="pl-9"
            />
          </div>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-auto min-w-[170px]"
          >
            <option value="">Все статусы</option>
            {PROJECT_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <Select
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
            className="w-auto min-w-[160px]"
          >
            <option value="">Любой приоритет</option>
            {PRIORITIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <Select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="w-auto min-w-[170px]"
          >
            <option value="">Все категории</option>
            {(categoriesQuery.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-input"
              checked={includeArchived}
              onChange={(event) => setIncludeArchived(event.target.checked)}
            />
            Архив
          </label>
        </CardContent>
      </Card>

      {projectsQuery.isLoading ? (
        <div className="flex justify-center py-20">
          <Spinner className="h-8 w-8" />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-10 w-10" />}
          title="Проектов не найдено"
          description={
            canManage
              ? "Создайте проект вручную или сформируйте структуру с помощью ИИ."
              : "Вам пока не назначены проекты. Обратитесь к руководителю."
          }
          action={
            canManage ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Создать проект
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <Link key={project.id} to={`/projects/${project.id}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardContent className="flex h-full flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="truncate font-semibold">{project.name}</p>
                      <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">
                        {project.description || "Без описания"}
                      </p>
                    </div>
                    <Badge className={projectStatusStyle[project.status]}>
                      {projectStatusLabel(project.status)}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge className={priorityStyle[project.priority]}>
                      {PRIORITIES.find((item) => item.value === project.priority)?.label}
                    </Badge>
                    {project.category && (
                      <Badge className="bg-secondary text-muted-foreground ring-border">
                        {project.category.name}
                      </Badge>
                    )}
                    {project.is_archived && (
                      <Badge className="bg-slate-100 text-slate-500 ring-slate-200">Архив</Badge>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        {project.done_count} из {project.task_count}{" "}
                        {pluralize(project.task_count, "задача", "задачи", "задач")}
                      </span>
                      <span>{project.progress}%</span>
                    </div>
                    <Progress value={project.progress} />
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatDate(project.start_date)} — {formatDate(project.end_date)}
                    </span>
                    <span className="flex items-center gap-1">
                      {project.members.length > 0 ? (
                        <span className="flex -space-x-1.5">
                          {project.members.slice(0, 3).map((member) => (
                            <Avatar key={member.id} name={member.full_name} size="sm" />
                          ))}
                          {project.members.length > 3 && (
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-[10px] font-medium ring-2 ring-white">
                              +{project.members.length - 3}
                            </span>
                          )}
                        </span>
                      ) : (
                        <>
                          <Users className="h-3.5 w-3.5" /> 0
                        </>
                      )}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <ProjectDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        categories={categoriesQuery.data ?? []}
        members={membersQuery.data ?? []}
        onSaved={() => void projectsQuery.refetch()}
      />
      <AiPlanDialog
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        categories={categoriesQuery.data ?? []}
        onCreated={() => void projectsQuery.refetch()}
      />
    </div>
  );
}
