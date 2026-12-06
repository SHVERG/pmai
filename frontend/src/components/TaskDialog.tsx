import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, MessageSquare, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { apiErrorMessage, taskApi } from "../lib/api";
import { PRIORITIES, TASK_STATUSES } from "../lib/labels";
import type { Member, Task } from "../lib/types";
import { formatDateTime, formatMinutes, todayIso } from "../lib/utils";
import { useAuth } from "./AuthProvider";
import { Avatar, Button, Dialog, Field, Input, Select, Spinner, Textarea } from "./ui";

type TabKey = "details" | "comments" | "time";

export function TaskDialog({
  open,
  onClose,
  projectId,
  task,
  parentTask,
  members,
  tasks,
  canManage,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  task?: Task | null;
  parentTask?: Task | null;
  members: Member[];
  tasks: Task[];
  canManage: boolean;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>("details");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("todo");
  const [priority, setPriority] = useState("medium");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [parentId, setParentId] = useState("");
  const [isMilestone, setIsMilestone] = useState(false);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [dependsOnIds, setDependsOnIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [commentText, setCommentText] = useState("");
  const [minutes, setMinutes] = useState("");
  const [workDate, setWorkDate] = useState(todayIso());
  const [timeNote, setTimeNote] = useState("");

  const taskId = task?.id;

  useEffect(() => {
    if (!open) return;
    setTab("details");
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setStatus(task?.status ?? "todo");
    setPriority(task?.priority ?? "medium");
    setStartDate(task?.start_date ?? "");
    setEndDate(task?.end_date ?? "");
    setParentId(task?.parent_id ?? parentTask?.id ?? "");
    setIsMilestone(task?.is_milestone ?? false);
    setAssigneeIds(task?.assignees.map((item) => item.id) ?? []);
    setDependsOnIds(task?.depends_on_ids ?? []);
    setError("");
    setCommentText("");
    setMinutes("");
    setWorkDate(todayIso());
    setTimeNote("");
  }, [open, task, parentTask]);

  const commentsQuery = useQuery({
    queryKey: ["comments", taskId],
    queryFn: () => taskApi.comments(taskId as string),
    enabled: open && Boolean(taskId) && tab === "comments",
  });

  const timeQuery = useQuery({
    queryKey: ["time-entries", taskId],
    queryFn: () => taskApi.timeEntries(taskId as string),
    enabled: open && Boolean(taskId) && tab === "time",
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const addComment = useMutation({
    mutationFn: (content: string) => taskApi.addComment(taskId as string, content),
    onSuccess: () => {
      setCommentText("");
      void queryClient.invalidateQueries({ queryKey: ["comments", taskId] });
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const removeComment = useMutation({
    mutationFn: (id: string) => taskApi.deleteComment(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["comments", taskId] });
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const addTime = useMutation({
    mutationFn: () =>
      taskApi.addTimeEntry(taskId as string, {
        minutes: Number(minutes),
        work_date: workDate || undefined,
        note: timeNote,
      }),
    onSuccess: () => {
      setMinutes("");
      setTimeNote("");
      void queryClient.invalidateQueries({ queryKey: ["time-entries", taskId] });
      invalidate();
      toast.success("Время учтено");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (!canManage) {
        if (!task) return;
        await taskApi.update(task.id, { status });
      } else {
        const payload: Record<string, unknown> = {
          title: title.trim(),
          description,
          status,
          priority,
          start_date: startDate || null,
          end_date: endDate || null,
          parent_id: parentId || null,
          is_milestone: isMilestone,
          assignee_ids: assigneeIds,
          depends_on_ids: dependsOnIds,
        };
        if (task) {
          await taskApi.update(task.id, payload);
        } else {
          await taskApi.create(projectId, payload);
        }
      }
      toast.success(task ? "Задача обновлена" : "Задача создана");
      invalidate();
      onSaved?.();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!task) return;
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    try {
      await taskApi.remove(task.id);
      toast.success("Задача удалена");
      invalidate();
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  const possibleParents = tasks.filter((item) => item.id !== task?.id && !item.parent_id);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={task ? "Задача" : parentTask ? "Новая подзадача" : "Новая задача"}
      description={
        canManage
          ? "Параметры задачи, исполнители и зависимости."
          : "Вы можете изменять статус назначенной вам задачи."
      }
      size="xl"
      footer={
        <>
          {task && canManage && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              onClick={onDelete}
            >
              <Trash2 className="h-4 w-4" /> Удалить
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" form="task-form" loading={saving}>
            {task ? "Сохранить" : "Создать задачу"}
          </Button>
        </>
      }
    >
      {task && (
        <div className="mb-5 flex gap-1 rounded-lg bg-secondary/60 p-1 text-sm">
          {[
            { key: "details" as TabKey, label: "Задача", icon: null },
            { key: "comments" as TabKey, label: "Обсуждение", icon: MessageSquare },
            { key: "time" as TabKey, label: "Время", icon: Clock },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                tab === item.key ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.icon && <item.icon className="h-3.5 w-3.5" />}
              {item.label}
            </button>
          ))}
        </div>
      )}

      {tab === "details" && (
        <form id="task-form" onSubmit={onSubmit} className="space-y-4">
          <Field label="Название">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              disabled={!canManage}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Статус">
              <Select value={status} onChange={(event) => setStatus(event.target.value)}>
                {TASK_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Приоритет">
              <Select
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                disabled={!canManage}
              >
                {PRIORITIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Начало">
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                disabled={!canManage}
              />
            </Field>
            <Field label="Окончание">
              <Input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                disabled={!canManage}
              />
            </Field>
          </div>

          <Field label="Описание">
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={!canManage}
            />
          </Field>

          {canManage && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Родительская задача">
                  <Select value={parentId} onChange={(event) => setParentId(event.target.value)}>
                    <option value="">Нет (верхний уровень)</option>
                    {possibleParents.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Контрольная точка">
                  <label className="flex h-10 items-center gap-2 rounded-md border bg-card px-3 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-input"
                      checked={isMilestone}
                      onChange={(event) => setIsMilestone(event.target.checked)}
                    />
                    Отметить как milestone
                  </label>
                </Field>
              </div>

              <Field label="Исполнители">
                <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
                  {members.map((member) => (
                    <label key={member.user.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-input"
                        checked={assigneeIds.includes(member.user.id)}
                        onChange={(event) =>
                          setAssigneeIds((prev) =>
                            event.target.checked
                              ? [...prev, member.user.id]
                              : prev.filter((id) => id !== member.user.id),
                          )
                        }
                      />
                      <Avatar name={member.user.full_name} size="sm" />
                      <span className="truncate">{member.user.full_name}</span>
                    </label>
                  ))}
                </div>
              </Field>

              {possibleParents.length > 0 && (
                <Field label="Зависит от задач" hint="Задача будет ожидать завершения выбранных задач">
                  <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
                    {tasks
                      .filter((item) => item.id !== task?.id)
                      .map((item) => (
                        <label key={item.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-input"
                            checked={dependsOnIds.includes(item.id)}
                            onChange={(event) =>
                              setDependsOnIds((prev) =>
                                event.target.checked
                                  ? [...prev, item.id]
                                  : prev.filter((id) => id !== item.id),
                              )
                            }
                          />
                          <span className="truncate">{item.title}</span>
                        </label>
                      ))}
                  </div>
                </Field>
              )}
            </>
          )}

          {error && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}
        </form>
      )}

      {task && tab === "comments" && (
        <div className="space-y-4">
          {commentsQuery.isLoading ? (
            <div className="flex justify-center py-6"><Spinner /></div>
          ) : (commentsQuery.data ?? []).length === 0 ? (
            <p className="rounded-md bg-secondary/50 px-3 py-4 text-center text-sm text-muted-foreground">
              Комментариев пока нет
            </p>
          ) : (
            <div className="space-y-3">
              {(commentsQuery.data ?? []).map((comment) => (
                <div key={comment.id} className="flex gap-3 rounded-lg border p-3">
                  <Avatar name={comment.author?.full_name ?? "?"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{comment.author?.full_name ?? "Пользователь"}</p>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(comment.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                      {comment.content}
                    </p>
                  </div>
                  {comment.author?.id === user?.id && (
                    <button
                      type="button"
                      onClick={() => removeComment.mutate(comment.id)}
                      className="self-start rounded p-1 text-muted-foreground hover:bg-secondary hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <Textarea
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder="Написать комментарий…"
              rows={3}
            />
            <Button
              type="button"
              size="sm"
              loading={addComment.isPending}
              disabled={!commentText.trim()}
              onClick={() => addComment.mutate(commentText.trim())}
            >
              Отправить
            </Button>
          </div>
        </div>
      )}

      {task && tab === "time" && (
        <div className="space-y-5">
          <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[110px_150px_1fr_auto]">
            <Field label="Минуты">
              <Input
                type="number"
                min={1}
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
                placeholder="60"
              />
            </Field>
            <Field label="Дата">
              <Input type="date" value={workDate} onChange={(event) => setWorkDate(event.target.value)} />
            </Field>
            <Field label="Комментарий">
              <Input
                value={timeNote}
                onChange={(event) => setTimeNote(event.target.value)}
                placeholder="Что сделано"
              />
            </Field>
            <div className="flex items-end">
              <Button
                type="button"
                loading={addTime.isPending}
                disabled={!Number(minutes)}
                onClick={() => addTime.mutate()}
              >
                Добавить
              </Button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium">Затраченное время</span>
              <span className="text-muted-foreground">
                {formatMinutes((timeQuery.data ?? []).reduce((sum, item) => sum + item.minutes, 0))}
              </span>
            </div>
            {timeQuery.isLoading ? (
              <div className="flex justify-center py-6"><Spinner /></div>
            ) : (timeQuery.data ?? []).length === 0 ? (
              <p className="rounded-md bg-secondary/50 px-3 py-4 text-center text-sm text-muted-foreground">
                Записей пока нет
              </p>
            ) : (
              <div className="divide-y rounded-lg border">
                {(timeQuery.data ?? []).map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{formatMinutes(entry.minutes)}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.user?.full_name ?? "—"} · {entry.work_date}
                        {entry.note ? ` · ${entry.note}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
