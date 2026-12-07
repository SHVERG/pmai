import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Copy,
  KeyRound,
  Mail,
  Ban,
  Plus,
  Save,
  Settings2,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "../components/AuthProvider";
import { PageHeader } from "../components/PageHeader";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
} from "../components/ui";
import { aiApi, apiErrorMessage, orgApi } from "../lib/api";
import { AUDIT_ACTION_LABELS, ROLES, roleLabel } from "../lib/labels";
import type { InviteResponse, Role } from "../lib/types";
import { formatDate, formatDateTime } from "../lib/utils";

type TabKey = "members" | "categories" | "ai" | "audit";

export function OrganizationPage() {
  const { currentOrganization, role, user, refreshMe } = useAuth();
  const isAdmin = role === "admin";
  const canManageCategories = isAdmin || role === "manager";
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>("members");
  const [name, setName] = useState(currentOrganization?.name ?? "");
  const [description, setDescription] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("member");
  const [inviteResult, setInviteResult] = useState<InviteResponse | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [categoryColor, setCategoryColor] = useState("#64748b");

  const orgQuery = useQuery({ queryKey: ["organization"], queryFn: orgApi.current });
  const membersQuery = useQuery({ queryKey: ["org-members"], queryFn: orgApi.members });
  const invitationsQuery = useQuery({
    queryKey: ["invitations"],
    queryFn: orgApi.invitations,
    enabled: isAdmin && tab === "members",
  });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: orgApi.categories });
  const aiSettingsQuery = useQuery({
    queryKey: ["ai-settings"],
    queryFn: orgApi.aiSettings,
    enabled: tab === "ai",
  });
  const aiStatusQuery = useQuery({ queryKey: ["ai-status"], queryFn: aiApi.status, enabled: tab === "ai" });
  const auditQuery = useQuery({
    queryKey: ["audit"],
    queryFn: () => orgApi.audit(150),
    enabled: isAdmin && tab === "audit",
  });

  const org = orgQuery.data ?? null;
  const orgName = org?.name ?? currentOrganization?.name ?? "";
  const aiModelValue = aiModel || org?.ai_model || aiSettingsQuery.data?.model || "";

  useEffect(() => {
    if (!orgQuery.data) return;
    setName(orgQuery.data.name);
    setDescription(orgQuery.data.description);
  }, [orgQuery.data]);

  const updateOrgMutation = useMutation({
    mutationFn: (data: { name?: string; description?: string; ai_model?: string | null }) =>
      orgApi.update(data),
    onSuccess: () => {
      toast.success("Организация обновлена");
      void queryClient.invalidateQueries({ queryKey: ["organization"] });
      void refreshMe();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const inviteMutation = useMutation({
    mutationFn: () => orgApi.invite(inviteEmail.trim(), inviteRole),
    onSuccess: (result) => {
      setInviteResult(result);
      setInviteEmail("");
      void queryClient.invalidateQueries({ queryKey: ["org-members"] });
      void queryClient.invalidateQueries({ queryKey: ["invitations"] });
      if (result.status === "added") toast.success(result.message);
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role: nextRole }: { userId: string; role: Role }) =>
      orgApi.updateRole(userId, nextRole),
    onSuccess: () => {
      toast.success("Роль изменена");
      void queryClient.invalidateQueries({ queryKey: ["org-members"] });
      void refreshMe();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => orgApi.removeMember(userId),
    onSuccess: () => {
      toast.success("Участник удалён");
      void queryClient.invalidateQueries({ queryKey: ["org-members"] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => orgApi.revokeInvitation(id),
    onSuccess: () => {
      toast.success("Приглашение отозвано");
      void queryClient.invalidateQueries({ queryKey: ["invitations"] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const createCategoryMutation = useMutation({
    mutationFn: () => orgApi.createCategory({ name: newCategory.trim(), color: categoryColor }),
    onSuccess: () => {
      setNewCategory("");
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Категория добавлена");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => orgApi.deleteCategory(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Категория удалена");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  async function copyInvite(token: string) {
    const link = `${window.location.origin}/register?invite=${token}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Ссылка скопирована");
    } catch {
      window.prompt("Скопируйте ссылку приглашения:", link);
    }
  }

  const tabs: Array<{ key: TabKey; label: string; hidden?: boolean }> = [
    { key: "members", label: "Участники" },
    { key: "categories", label: "Категории" },
    { key: "ai", label: "ИИ" },
    { key: "audit", label: "Журнал действий", hidden: !isAdmin },
  ];

  return (
    <div>
      <PageHeader
        title="Организация"
        description="Участники, роли, категории проектов и настройки ИИ."
        actions={
          isAdmin && (
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus className="h-4 w-4" /> Пригласить
            </Button>
          )
        }
      />

      <div className="mb-5 flex gap-1 overflow-x-auto rounded-lg border bg-card p-1">
        {tabs
          .filter((item) => !item.hidden)
          .map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                tab === item.key
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
      </div>

      {tab === "members" && (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Участники"
              description={`${membersQuery.data?.length ?? 0} человек в организации`}
            />
            <CardContent className="space-y-3">
              {membersQuery.isLoading ? (
                <div className="flex justify-center py-6"><Spinner /></div>
              ) : (
                (membersQuery.data ?? []).map((member) => (
                  <div
                    key={member.user.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={member.user.full_name} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {member.user.full_name}
                          {member.user.id === user?.id && (
                            <span className="ml-2 text-xs text-muted-foreground">(вы)</span>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isAdmin ? (
                        <Select
                          value={member.role}
                          className="h-9 w-48"
                          onChange={(event) =>
                            roleMutation.mutate({
                              userId: member.user.id,
                              role: event.target.value as Role,
                            })
                          }
                        >
                          {ROLES.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Badge className="bg-secondary text-muted-foreground ring-border">
                          {roleLabel(member.role)}
                        </Badge>
                      )}
                      {isAdmin && member.user.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-rose-600"
                          title="Удалить из организации"
                          onClick={() => {
                            if (
                              window.confirm(`Удалить ${member.user.full_name} из организации?`)
                            ) {
                              removeMutation.mutate(member.user.id);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {isAdmin && (invitationsQuery.data ?? []).length > 0 && (
            <Card>
              <CardHeader
                title="Ожидают регистрации"
                description="Приглашённые пользователи, которые ещё не создали аккаунт"
              />
              <CardContent className="space-y-2">
                {(invitationsQuery.data ?? []).map((invitation) => (
                  <div
                    key={invitation.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                  >
                    <div className="flex items-center gap-3">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="text-sm">{invitation.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {roleLabel(invitation.role)} · {formatDate(invitation.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void copyInvite(invitation.token)}
                      >
                        <Copy className="h-3.5 w-3.5" /> Ссылка
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-rose-600"
                        onClick={() => revokeMutation.mutate(invitation.id)}
                        title="Отозвать"
                      >
                        <Ban className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {isAdmin && (
            <Card>
              <CardHeader
                title="Настройки организации"
                description="Название и описание видны всем участникам"
                action={<Settings2 className="h-4 w-4 text-muted-foreground" />}
              />
              <CardContent>
                <form
                  className="space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    updateOrgMutation.mutate({
                      name: name || orgName,
                      description,
                    });
                  }}
                >
                  <Field label="Название">
                    <Input
                      value={name || orgName}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </Field>
                  <Field label="Описание">
                    <Textarea
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder={org?.description || "Кратко о деятельности организации"}
                    />
                  </Field>
                  <Button type="submit" loading={updateOrgMutation.isPending}>
                    <Save className="h-4 w-4" /> Сохранить
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "categories" && (
        <Card>
          <CardHeader
            title="Категории проектов"
            description="Настраиваемые направления деятельности, не зашитые в код"
          />
          <CardContent className="space-y-5">
            {canManageCategories && (
              <form
                className="flex flex-wrap items-end gap-3 rounded-lg border bg-secondary/30 p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (newCategory.trim()) createCategoryMutation.mutate();
                }}
              >
                <Field label="Название" className="min-w-[220px] flex-1">
                  <Input
                    value={newCategory}
                    onChange={(event) => setNewCategory(event.target.value)}
                    placeholder="Например, Веб-разработка"
                  />
                </Field>
                <Field label="Цвет">
                  <input
                    type="color"
                    value={categoryColor}
                    onChange={(event) => setCategoryColor(event.target.value)}
                    className="h-10 w-14 cursor-pointer rounded-md border bg-card p-1"
                  />
                </Field>
                <Button type="submit" loading={createCategoryMutation.isPending}>
                  <Plus className="h-4 w-4" /> Добавить
                </Button>
              </form>
            )}

            {(categoriesQuery.data ?? []).length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-8 w-8" />}
                title="Категорий пока нет"
                description="Категории помогают группировать проекты по направлениям."
              />
            ) : (
              <div className="space-y-2">
                {(categoriesQuery.data ?? []).map((category) => (
                  <div
                    key={category.id}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: category.color }}
                      />
                      <span className="text-sm">{category.name}</span>
                    </div>
                    {canManageCategories && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-rose-600"
                        onClick={() => deleteCategoryMutation.mutate(category.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "ai" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Состояние ИИ-подсистемы" description="Локальная модель через Ollama" />
            <CardContent className="space-y-3 text-sm">
              {aiStatusQuery.isLoading || aiSettingsQuery.isLoading ? (
                <Spinner />
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Доступность</span>
                    <Badge
                      className={
                        aiStatusQuery.data?.reachable
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                          : "bg-rose-50 text-rose-700 ring-rose-200"
                      }
                    >
                      {aiStatusQuery.data?.reachable ? "Доступна" : "Недоступна"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Модель организации</span>
                    <span className="font-medium">{aiSettingsQuery.data?.model}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Демо-режим</span>
                    <span>{aiSettingsQuery.data?.mock ? "включён" : "выключен"}</span>
                  </div>
                  <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                    {aiStatusQuery.data?.detail}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Fine-tuning и RAG в этот прототип не входят (этап P1–P2 спецификации). При
                    недоступности ИИ управление проектами продолжает работать.
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Модель организации"
              description="Переопределение модели Ollama для всех проектов организации"
            />
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  updateOrgMutation.mutate({ ai_model: aiModelValue || null });
                }}
              >
                <Field
                  label="Название модели"
                  hint="Должна быть загружена в Ollama (например, llama3.2, qwen2.5:7b)"
                >
                  <Input
                    value={aiModelValue}
                    onChange={(event) => setAiModel(event.target.value)}
                    disabled={!isAdmin}
                    placeholder="llama3.2"
                  />
                </Field>
                {isAdmin ? (
                  <Button type="submit" loading={updateOrgMutation.isPending}>
                    <KeyRound className="h-4 w-4" /> Сохранить модель
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Изменять настройки ИИ может только администратор организации.
                  </p>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "audit" && isAdmin && (
        <Card>
          <CardHeader title="Журнал действий" description="Последние события организации" />
          <CardContent>
            {auditQuery.isLoading ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : (auditQuery.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Записей пока нет</p>
            ) : (
              <div className="divide-y">
                {(auditQuery.data ?? []).map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">
                        {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {entry.user_name ?? "Система"} · {entry.entity_type}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={inviteOpen}
        onClose={() => {
          setInviteOpen(false);
          setInviteResult(null);
          setInviteEmail("");
        }}
        title="Приглашение в организацию"
        description="Если пользователь уже зарегистрирован, он будет добавлен сразу. Иначе сформируется ссылка для регистрации."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setInviteOpen(false);
                setInviteResult(null);
              }}
            >
              Закрыть
            </Button>
            {!inviteResult && (
              <Button
                type="button"
                loading={inviteMutation.isPending}
                disabled={!inviteEmail.trim()}
                onClick={() => inviteMutation.mutate()}
              >
                <UserPlus className="h-4 w-4" /> Пригласить
              </Button>
            )}
          </>
        }
      >
        {inviteResult ? (
          <div className="space-y-3">
            <p className="text-sm">{inviteResult.message}</p>
            {inviteResult.invite_token && (
              <div className="space-y-2 rounded-lg border bg-secondary/40 p-3">
                <p className="text-xs text-muted-foreground">Ссылка для регистрации:</p>
                <code className="block break-all text-xs">
                  {window.location.origin}/register?invite={inviteResult.invite_token}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copyInvite(inviteResult.invite_token as string)}
                >
                  <Copy className="h-3.5 w-3.5" /> Скопировать
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Email">
              <Input
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="colleague@example.com"
              />
            </Field>
            <Field label="Роль">
              <Select
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as Role)}
              >
                {ROLES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}
