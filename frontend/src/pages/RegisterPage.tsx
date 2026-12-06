import React, { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { MailQuestion } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "../components/AuthProvider";
import { Button, Card, Field, Input } from "../components/ui";

export function RegisterPage() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");

  const [fullName, setFullName] = useState("");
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
      await register({
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        invite_token: inviteToken ?? undefined,
      });
      toast.success("Учётная запись создана");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось зарегистрироваться");
    } finally {
      setSubmitting(false);
    }
  }

  // Свободной регистрации нет: первый администратор создаётся при развёртывании,
  // дальше сотрудники попадают в систему только по ссылке-приглашению.
  if (!inviteToken) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-background to-indigo-50 p-6">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
            <MailQuestion className="h-6 w-6 text-muted-foreground" />
          </div>
          <h2 className="text-xl font-semibold">Регистрация по приглашению</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Самостоятельная регистрация закрыта. Чтобы получить доступ, попросите
            администратора организации отправить вам ссылку-приглашение — она откроет
            форму создания учётной записи.
          </p>
          <div className="mt-6 space-y-3">
            <Button className="w-full" onClick={() => navigate("/login")}>
              Перейти ко входу
            </Button>
            <p className="text-xs text-muted-foreground">
              Уже получили ссылку? Откройте её целиком — в адресе должен быть параметр{" "}
              <span className="font-mono">?invite=…</span>
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-background to-indigo-50 p-6">
      <Card className="w-full max-w-lg p-8">
        <div className="mb-8 space-y-1">
          <h2 className="text-2xl font-semibold">Регистрация по приглашению</h2>
          <p className="text-sm text-muted-foreground">
            Заполните данные — после регистрации вы будете добавлены в организацию с
            назначенной вам ролью.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="ФИО">
            <Input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Иван Иванов"
              required
            />
          </Field>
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
          <Field label="Пароль" hint="Минимум 8 символов">
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              minLength={8}
              required
            />
          </Field>

          {error && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          <Button type="submit" className="w-full" loading={submitting}>
            Создать аккаунт
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          Уже есть аккаунт?{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Войти
          </Link>
        </p>
      </Card>
    </div>
  );
}
