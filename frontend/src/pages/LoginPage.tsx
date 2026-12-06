import { BrainCircuit, FolderKanban, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuth } from "../components/AuthProvider";
import { Button, Card, Field, Input } from "../components/ui";

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      toast.success("Вы вошли в систему");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось войти");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 backdrop-blur">
            <BrainCircuit className="h-6 w-6" />
          </span>
          <div>
            <p className="font-semibold">Project Management AI</p>
            <p className="text-xs text-white/60">Интеллектуальное управление проектами</p>
          </div>
        </div>

        <div className="relative max-w-md space-y-6">
          <h1 className="text-3xl font-semibold leading-tight">
            Проекты, задачи и ИИ-помощник в одном рабочем пространстве
          </h1>
          <p className="text-sm leading-relaxed text-white/70">
            Прототип платформы для команд: управление проектами и задачами, роли и права,
            Kanban-доска, контекстный ИИ-чат и генерация плана проекта по текстовому описанию.
          </p>
          <div className="space-y-3 text-sm text-white/80">
            <div className="flex items-center gap-3">
              <FolderKanban className="h-4 w-4 text-indigo-300" />
              Проекты, подзадачи, зависимости и контрольные точки
            </div>
            <div className="flex items-center gap-3">
              <BrainCircuit className="h-4 w-4 text-indigo-300" />
              Локальная LLM через Ollama — данные не покидают контур
            </div>
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-4 w-4 text-indigo-300" />
              Роли и изоляция данных организаций на уровне backend
            </div>
          </div>
        </div>

        <p className="relative text-xs text-white/40">
          Учебный прототип · НИР, 2026
        </p>
      </div>

      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md p-8">
          <div className="mb-8 space-y-1">
            <h2 className="text-2xl font-semibold">Вход</h2>
            <p className="text-sm text-muted-foreground">
              Введите данные учётной записи, чтобы продолжить
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Email">
              <Input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </Field>
            <Field label="Пароль">
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
              />
            </Field>

            {error && (
              <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
            )}

            <Button type="submit" className="w-full" loading={submitting}>
              Войти
            </Button>
          </form>

          <div className="mt-6 space-y-3 text-sm">
            <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
              Регистрация доступна только по приглашению администратора организации.
              Ссылку-приглашение присылает администратор.
            </p>
            <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
              Демо-доступ после запуска сидов: <span className="font-medium">admin@example.com</span> /{" "}
              <span className="font-medium">admin12345</span>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
