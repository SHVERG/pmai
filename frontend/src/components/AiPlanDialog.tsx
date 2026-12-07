import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { aiApi, apiErrorMessage, projectApi } from "../lib/api";
import { PRIORITIES, priorityLabel } from "../lib/labels";
import type { Category, PlanTask, ProjectPlan } from "../lib/types";
import { formatDate, todayIso } from "../lib/utils";
import { Badge, Button, Dialog, Field, Input, Spinner, Textarea } from "./ui";

export function AiPlanDialog({
  open,
  onClose,
  categories,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  onCreated?: () => void;
}) {
  const navigate = useNavigate();
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(todayIso());
  const [durationDays, setDurationDays] = useState("180");
  const [categoryId, setCategoryId] = useState("");
  const [plan, setPlan] = useState<ProjectPlan | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setPlan(null);
    setSelected([]);
    setError("");
  }

  async function generate() {
    setError("");
    setLoading(true);
    try {
      const result = await aiApi.plan({
        description: description.trim(),
        start_date: startDate || null,
        duration_days: durationDays ? Number(durationDays) : null,
      });
      setPlan(result);
      setSelected(result.tasks.map((_, index) => index));
      toast.success("План сформирован. Проверьте его перед созданием проекта.");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function createProject() {
    if (!plan) return;
    setCreating(true);
    setError("");
    try {
      const tasks = plan.tasks.filter((_, index) => selected.includes(index));
      const project = await projectApi.fromPlan({
        name: plan.name,
        description: plan.description,
        goal: plan.goal,
        expected_results: plan.expected_results,
        priority: plan.priority,
        category_id: categoryId || null,
        start_date: plan.start_date,
        end_date: plan.end_date,
        tasks,
      });
      toast.success("Проект создан из плана ИИ");
      onCreated?.();
      onClose();
      reset();
      setDescription("");
      navigate(`/projects/${project.id}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="План проекта с помощью ИИ"
      description="Опишите проект — ИИ предложит структуру этапов и задач. План не создаётся автоматически: проверьте и подтвердите его."
      size="xl"
      footer={
        plan ? (
          <>
            <Button type="button" variant="outline" onClick={reset}>
              Изменить описание
            </Button>
            <Button
              type="button"
              loading={creating}
              disabled={selected.length === 0}
              onClick={createProject}
            >
              Создать проект ({selected.length})
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button
              type="button"
              loading={loading}
              disabled={description.trim().length < 10}
              onClick={generate}
            >
              <Sparkles className="h-4 w-4" /> Сгенерировать план
            </Button>
          </>
        )
      }
    >
      {!plan ? (
        <div className="space-y-4">
          <Field
            label="Описание проекта"
            hint="Например: «Разработать личный кабинет для сети кофеен с программой лояльности. Срок — 6 месяцев, команда из 4 человек»"
          >
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={5}
              placeholder="Опишите цель, масштаб и ограничения проекта"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Дата старта">
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </Field>
            <Field label="Длительность, дней">
              <Input
                type="number"
                min={1}
                value={durationDays}
                onChange={(event) => setDurationDays(event.target.value)}
              />
            </Field>
            <Field label="Категория">
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-card px-3 text-sm shadow-sm"
              >
                <option value="">Без категории</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {error && (
            <div className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
              <p className="mt-1 text-xs">
                Для реального ответа модели запустите Ollama и загрузите модель, указанную в
                настройках ИИ. Демо-режим включается переменной AI_MOCK=true.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border bg-secondary/30 p-4">
            <p className="text-sm font-semibold">{plan.name}</p>
            <p className="mt-1 text-sm text-muted-foreground">{plan.goal || plan.description}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>Старт: {formatDate(plan.start_date)}</span>
              <span>Финиш: {formatDate(plan.end_date)}</span>
              <Badge className="bg-card text-muted-foreground ring-border">
                Модель: {plan.model}
              </Badge>
            </div>
            {plan.notice && <p className="mt-2 text-xs text-amber-700">{plan.notice}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Этапы и задачи</span>
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() =>
                  setSelected(
                    selected.length === plan.tasks.length
                      ? []
                      : plan.tasks.map((_, index) => index),
                  )
                }
              >
                {selected.length === plan.tasks.length ? "Снять всё" : "Выбрать всё"}
              </button>
            </div>
            <div className="max-h-[40vh] space-y-2 overflow-y-auto pr-1">
              {plan.tasks.map((task, index) => (
                <label
                  key={`${task.title}-${index}`}
                  className="block cursor-pointer rounded-lg border p-3 transition-colors hover:bg-secondary/30"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded border-input"
                      checked={selected.includes(index)}
                      onChange={(event) =>
                        setSelected((prev) =>
                          event.target.checked
                            ? [...prev, index]
                            : prev.filter((item) => item !== index),
                        )
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{task.title}</span>
                        <Badge className="bg-card text-muted-foreground ring-border">
                          {task.duration_days} дн.
                        </Badge>
                        <Badge className="bg-card text-muted-foreground ring-border">
                          {priorityLabel(task.priority)}
                        </Badge>
                      </div>
                      {task.description && (
                        <p className="mt-1 text-xs text-muted-foreground">{task.description}</p>
                      )}
                      {task.subtasks.length > 0 && (
                        <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                          {task.subtasks.map((subtask: PlanTask, subIndex: number) => (
                            <li key={`${subtask.title}-${subIndex}`}>— {subtask.title}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
      )}

      {loading && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-secondary/40 py-6 text-sm text-muted-foreground">
          <Spinner /> ИИ формирует план проекта…
        </div>
      )}
    </Dialog>
  );
}
