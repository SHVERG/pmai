import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Lightbulb,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge, Button, Card, CardContent, CardHeader, EmptyState, Progress, Spinner } from "./ui";
import { aiApi, apiErrorMessage } from "../lib/api";
import type {
  ProjectReview,
  ReviewHealth,
  ReviewLevel,
  ReviewRisk,
} from "../lib/types";
import { formatDate, formatDateTime } from "../lib/utils";

const HEALTH_LABELS: Record<ReviewHealth, string> = {
  good: "Под контролем",
  warning: "Требует внимания",
  critical: "Критическое состояние",
};

const HEALTH_STYLES: Record<ReviewHealth, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warning: "bg-amber-50 text-amber-700 ring-amber-200",
  critical: "bg-rose-50 text-rose-700 ring-rose-200",
};

const LEVEL_LABELS: Record<ReviewLevel, string> = {
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
  critical: "Критический",
};

const LEVEL_STYLES: Record<ReviewLevel, string> = {
  low: "bg-slate-100 text-slate-600 ring-slate-200",
  medium: "bg-sky-50 text-sky-700 ring-sky-200",
  high: "bg-amber-50 text-amber-700 ring-amber-200",
  critical: "bg-rose-50 text-rose-700 ring-rose-200",
};

function RiskCard({ risk }: { risk: ReviewRisk }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-medium">{risk.title}</p>
        <div className="flex flex-wrap gap-1.5">
          <Badge className={LEVEL_STYLES[risk.severity]}>
            Риск: {LEVEL_LABELS[risk.severity]}
          </Badge>
          <Badge className={LEVEL_STYLES[risk.probability]}>
            Вероятность: {LEVEL_LABELS[risk.probability]}
          </Badge>
        </div>
      </div>
      {risk.reason && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">Почему: </span>
          {risk.reason}
        </p>
      )}
      {risk.mitigation && (
        <p className="mt-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">Что делать: </span>
          {risk.mitigation}
        </p>
      )}
    </div>
  );
}

function ReviewBody({ review }: { review: ProjectReview }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={HEALTH_STYLES[review.health]}>{HEALTH_LABELS[review.health]}</Badge>
        <span className="text-xs text-muted-foreground">
          {review.model} · {formatDateTime(review.created_at)}
        </span>
        {review.fallback && (
          <Badge className="bg-slate-100 text-slate-500 ring-slate-200">
            демонстрационный ответ
          </Badge>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-[180px_1fr]">
        <div className="rounded-lg border p-3 text-center">
          <p className="text-xs text-muted-foreground">Оценка состояния</p>
          <p className="text-3xl font-semibold">{review.score}</p>
          <Progress value={review.score} className="mt-2" />
          <p className="mt-1 text-xs text-muted-foreground">из 100</p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-sm">{review.summary || "Модель не дала текстового вывода."}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <CalendarClock className="h-4 w-4" />
            Прогноз завершения: {formatDate(review.forecast.predicted_end_date)}
            <Badge className={LEVEL_STYLES[review.forecast.risk_level]}>
              Риск срыва: {LEVEL_LABELS[review.forecast.risk_level]}
            </Badge>
          </div>
          {review.forecast.comment && (
            <p className="mt-1 text-xs text-muted-foreground">{review.forecast.comment}</p>
          )}
        </div>
      </div>

      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
          <ShieldAlert className="h-4 w-4 text-amber-600" /> Риски ({review.risks.length})
        </h4>
        {review.risks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Риски не выявлены.</p>
        ) : (
          <div className="space-y-2">
            {review.risks.map((risk, index) => (
              <RiskCard key={`${risk.title}-${index}`} risk={risk} />
            ))}
          </div>
        )}
      </section>

      {review.blockers.length > 0 && (
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <AlertTriangle className="h-4 w-4 text-rose-600" /> Блокеры ({review.blockers.length})
          </h4>
          <ul className="space-y-2">
            {review.blockers.map((blocker, index) => (
              <li key={`${blocker.task_title}-${index}`} className="rounded-lg border p-3 text-sm">
                <span className="font-medium">{blocker.task_title}</span>
                {blocker.reason && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{blocker.reason}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
          <Lightbulb className="h-4 w-4 text-sky-600" /> Рекомендации (
          {review.recommendations.length})
        </h4>
        {review.recommendations.length === 0 ? (
          <p className="text-sm text-muted-foreground">Рекомендаций нет.</p>
        ) : (
          <ul className="space-y-2">
            {review.recommendations.map((item, index) => (
              <li key={`${item.action}-${index}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-medium">{item.action}</p>
                  <Badge className={LEVEL_STYLES[item.priority]}>
                    {LEVEL_LABELS[item.priority]}
                  </Badge>
                </div>
                {item.rationale && (
                  <p className="mt-1 text-xs text-muted-foreground">{item.rationale}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function ProjectReviewPanel({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reviewsQuery = useQuery({
    queryKey: ["project-reviews", projectId],
    queryFn: () => aiApi.projectReviews(projectId),
  });

  const createMutation = useMutation({
    mutationFn: () => aiApi.createProjectReview(projectId),
    onSuccess: (review) => {
      toast.success("AI-разбор проекта готов");
      setSelectedId(review.id);
      void queryClient.invalidateQueries({ queryKey: ["project-reviews", projectId] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const reviews = reviewsQuery.data ?? [];
  const active = reviews.find((review) => review.id === selectedId) ?? reviews[0];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="AI-ревью проекта"
          description="Анализ сроков, зависимостей, блокеров и просрочек с прогнозом завершения. Модель работает локально через Ollama."
          action={
            canManage && (
              <Button onClick={() => createMutation.mutate()} loading={createMutation.isPending}>
                <Sparkles className="h-4 w-4" />
                {reviews.length > 0 ? "Обновить разбор" : "Сгенерировать разбор"}
              </Button>
            )
          }
        />
        <CardContent>
          {reviewsQuery.isLoading ? (
            <div className="flex justify-center py-10">
              <Spinner className="h-8 w-8" />
            </div>
          ) : !active ? (
            <EmptyState
              icon={<BrainCircuit className="h-8 w-8" />}
              title="Разборов пока нет"
              description={
                canManage
                  ? "Нажмите «Сгенерировать разбор», чтобы ИИ проанализировал текущее состояние проекта."
                  : "Руководитель ещё не запускал AI-разбор этого проекта."
              }
            />
          ) : (
            <ReviewBody review={active} />
          )}
        </CardContent>
      </Card>

      {reviews.length > 1 && (
        <Card>
          <CardHeader title="История разборов" description="Последние сохранённые отчёты." />
          <CardContent className="space-y-2">
            {reviews.map((review) => (
              <button
                key={review.id}
                type="button"
                onClick={() => setSelectedId(review.id)}
                className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-secondary/50 ${
                  active?.id === review.id ? "border-primary/40 bg-primary/5" : ""
                }`}
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                  {formatDateTime(review.created_at)}
                </span>
                <span className="flex items-center gap-2">
                  <Badge className={HEALTH_STYLES[review.health]}>
                    {HEALTH_LABELS[review.health]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{review.score}/100</span>
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
