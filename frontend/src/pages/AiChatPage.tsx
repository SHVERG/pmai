import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  BrainCircuit,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { useAuth } from "../components/AuthProvider";
import { PageHeader } from "../components/PageHeader";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  Spinner,
  Textarea,
} from "../components/ui";
import { aiApi, apiErrorMessage, projectApi } from "../lib/api";
import { formatDateTime } from "../lib/utils";

const SUGGESTIONS = [
  "Проанализируй риски текущего проекта и предложи способы их снижения",
  "Какие задачи находятся на критическом пути?",
  "Сформируй краткую сводку о состоянии проекта",
  "Предложи, как сократить сроки без потери качества",
];

export function AiChatPage() {
  const { organizationId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(searchParams.get("project") ?? "");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ["ai-conversations"],
    queryFn: aiApi.conversations,
  });
  const projectsQuery = useQuery({
    queryKey: ["projects", { search: "", status: "", categoryId: "", includeArchived: false }],
    queryFn: () => projectApi.list(),
  });
  const statusQuery = useQuery({ queryKey: ["ai-status"], queryFn: aiApi.status, retry: false });

  const conversationQuery = useQuery({
    queryKey: ["ai-conversation", selectedId],
    queryFn: () => aiApi.conversation(selectedId as string),
    enabled: Boolean(selectedId),
  });

  const messages = useMemo(() => conversationQuery.data?.messages ?? [], [conversationQuery.data]);

  useEffect(() => {
    const projectParam = searchParams.get("project") ?? "";
    setProjectId(projectParam);
    setSelectedId(null);
    setPending(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, pending]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => aiApi.deleteConversation(id),
    onSuccess: (_data, id) => {
      if (id === selectedId) setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ["ai-conversations"] });
      toast.success("Диалог удалён");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  async function send(text: string) {
    const message = text.trim();
    if (!message || pending) return;
    setInput("");
    setError("");
    setPending(message);
    try {
      const response = await aiApi.chat({
        message,
        conversation_id: selectedId,
        project_id: projectId || null,
      });
      setSelectedId(response.conversation_id);
      await queryClient.invalidateQueries({ queryKey: ["ai-conversations"] });
      await queryClient.invalidateQueries({
        queryKey: ["ai-conversation", response.conversation_id],
      });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  function startNewChat(nextProject = projectId) {
    setSelectedId(null);
    setProjectId(nextProject);
    setPending(null);
    setError("");
    setInput("");
    setSearchParams(nextProject ? { project: nextProject } : {});
  }

  const isMock = statusQuery.data?.mock;
  const isOffline = statusQuery.data && !statusQuery.data.reachable;

  return (
    <div>
      <PageHeader
        title="ИИ-помощник"
        description="Вопросы по проектам, анализ рисков и рекомендации. ИИ учитывает контекст выбранного проекта."
        actions={
          <>
            {statusQuery.data && (
              <Badge
                className={
                  isOffline
                    ? "bg-rose-50 text-rose-700 ring-rose-200"
                    : "bg-emerald-50 text-emerald-700 ring-emerald-200"
                }
              >
                {isOffline ? "Ollama недоступна" : `Модель: ${statusQuery.data.model}`}
              </Badge>
            )}
            <Button variant="outline" onClick={() => startNewChat()}>
              <MessageSquarePlus className="h-4 w-4" /> Новый диалог
            </Button>
          </>
        }
      />

      {isOffline && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Локальная модель недоступна</p>
            <p className="mt-0.5 text-xs">
              {statusQuery.data?.detail}. Запустите Ollama и убедитесь, что модель загружена
              (`ollama pull {statusQuery.data?.model}`). Основные функции управления проектами
              продолжают работать без ИИ.
            </p>
          </div>
        </div>
      )}
      {isMock && (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
          Включён демонстрационный режим ИИ (AI_MOCK=true): ответы и планы формируются локальной
          заглушкой. Для реальной модели отключите AI_MOCK и запустите Ollama.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b p-3">
            <Select
              value={projectId}
              onChange={(event) => startNewChat(event.target.value)}
              className="h-9"
              aria-label="Контекст проекта"
            >
              <option value="">Без контекста проекта</option>
              {(projectsQuery.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {conversationsQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            ) : (conversationsQuery.data ?? []).length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                История диалогов пуста
              </p>
            ) : (
              <div className="space-y-1">
                {(conversationsQuery.data ?? []).map((conversation) => (
                  <div
                    key={conversation.id}
                    className={`group flex items-start gap-2 rounded-lg p-2.5 transition-colors ${
                      selectedId === conversation.id
                        ? "bg-primary/10"
                        : "hover:bg-secondary/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(conversation.id);
                        if (conversation.project_id) setProjectId(conversation.project_id);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium">{conversation.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {conversation.last_message ?? "Нет сообщений"}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground/70">
                        {formatDateTime(conversation.updated_at)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(conversation.id)}
                      className="mt-1 hidden shrink-0 rounded p-1 text-muted-foreground hover:bg-secondary hover:text-rose-600 group-hover:block"
                      title="Удалить диалог"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card className="flex min-h-[65vh] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {!selectedId && messages.length === 0 && !pending ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 py-8 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <BrainCircuit className="h-7 w-7" />
                </span>
                <div className="space-y-1">
                  <p className="font-medium">Чем помочь с проектом?</p>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Опишите вопрос или выберите подсказку. Для ответа с учётом задач и сроков
                    выберите проект в селекторе слева.
                  </p>
                </div>
                <div className="flex max-w-xl flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void send(suggestion)}
                      className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      <Sparkles className="mr-1 inline h-3 w-3" />
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : conversationQuery.isLoading ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : (
              <>
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex gap-3 ${message.role === "user" ? "justify-end" : ""}`}
                  >
                    {message.role === "assistant" && (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Bot className="h-4 w-4" />
                      </span>
                    )}
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        message.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary/70"
                      }`}
                    >
                      {message.content}
                    </div>
                    {message.role === "user" && (
                      <Avatar name="Вы" size="sm" className="mt-0.5" />
                    )}
                  </div>
                ))}

                {pending && (
                  <>
                    <div className="flex justify-end gap-3">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                        {pending}
                      </div>
                      <Avatar name="Вы" size="sm" className="mt-0.5" />
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Bot className="h-4 w-4" />
                      </span>
                      <span className="flex items-center gap-2 rounded-2xl bg-secondary/70 px-4 py-2.5 text-sm text-muted-foreground">
                        <Spinner className="h-4 w-4" /> ИИ формирует ответ…
                      </span>
                    </div>
                  </>
                )}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-5 mb-2 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="border-t p-4">
            <div className="flex items-end gap-2">
              <Textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send(input);
                  }
                }}
                placeholder="Задайте вопрос по проекту… (Enter — отправить, Shift+Enter — новая строка)"
                className="min-h-[52px] resize-none"
                rows={2}
              />
              <Button
                type="button"
                size="icon"
                className="h-[52px] w-[52px]"
                loading={Boolean(pending)}
                disabled={!input.trim()}
                onClick={() => void send(input)}
                title="Отправить"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              ИИ предлагает, но не изменяет проекты самостоятельно. Проверяйте ответы и источники.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
