import { useEffect, useState } from "react";
import { toast } from "sonner";

import { apiErrorMessage, projectApi } from "../lib/api";
import type { Category, Member, Project } from "../lib/types";
import { PRIORITIES, PROJECT_STATUSES } from "../lib/labels";
import { Button, Dialog, Field, Input, Select, Textarea } from "./ui";

interface ProjectDialogProps {
  open: boolean;
  onClose: () => void;
  project?: Project | null;
  categories: Category[];
  members: Member[];
  onSaved?: (project: Project) => void;
}

export function ProjectDialog({
  open,
  onClose,
  project,
  categories,
  members,
  onSaved,
}: ProjectDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState("");
  const [expectedResults, setExpectedResults] = useState("");
  const [status, setStatus] = useState("planned");
  const [priority, setPriority] = useState("medium");
  const [categoryId, setCategoryId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(project?.name ?? "");
    setDescription(project?.description ?? "");
    setGoal(project?.goal ?? "");
    setExpectedResults(project?.expected_results ?? "");
    setStatus(project?.status ?? "planned");
    setPriority(project?.priority ?? "medium");
    setCategoryId(project?.category?.id ?? "");
    setStartDate(project?.start_date ?? "");
    setEndDate(project?.end_date ?? "");
    setMemberIds(project?.members.map((member) => member.id) ?? []);
    setError("");
  }, [open, project]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const payload: Record<string, unknown> = {
      name: name.trim(),
      description,
      goal,
      expected_results: expectedResults,
      status,
      priority,
      category_id: categoryId || null,
      start_date: startDate || null,
      end_date: endDate || null,
    };
    if (!project) {
      payload.member_ids = memberIds;
    }
    try {
      const saved = project
        ? await projectApi.update(project.id, payload)
        : await projectApi.create(payload);
      toast.success(project ? "Проект обновлён" : "Проект создан");
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={project ? "Редактировать проект" : "Новый проект"}
      description="Основные параметры проекта и участники."
      size="lg"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" form="project-form" loading={saving}>
            {project ? "Сохранить" : "Создать проект"}
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Название">
          <Input value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Статус">
            <Select value={status} onChange={(event) => setStatus(event.target.value)}>
              {PROJECT_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Приоритет">
            <Select value={priority} onChange={(event) => setPriority(event.target.value)}>
              {PRIORITIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Категория">
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Без категории</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Начало">
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </Field>
            <Field label="Окончание">
              <Input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </Field>
          </div>
        </div>

        <Field label="Описание">
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Краткое описание проекта"
          />
        </Field>
        <Field label="Цель проекта">
          <Textarea
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            placeholder="Что должно быть достигнуто"
          />
        </Field>
        <Field label="Ожидаемые результаты">
          <Textarea
            value={expectedResults}
            onChange={(event) => setExpectedResults(event.target.value)}
            placeholder="Измеримые результаты проекта"
          />
        </Field>

        {!project && members.length > 0 && (
          <Field label="Участники" hint="Вы автоматически станете участником проекта">
            <div className="grid max-h-44 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
              {members.map((member) => (
                <label key={member.user.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-input"
                    checked={memberIds.includes(member.user.id)}
                    onChange={(event) =>
                      setMemberIds((prev) =>
                        event.target.checked
                          ? [...prev, member.user.id]
                          : prev.filter((id) => id !== member.user.id),
                      )
                    }
                  />
                  <span className="truncate">{member.user.full_name}</span>
                </label>
              ))}
            </div>
          </Field>
        )}

        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </form>
    </Dialog>
  );
}
