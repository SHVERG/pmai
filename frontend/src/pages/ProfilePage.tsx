import { useMutation } from "@tanstack/react-query";
import { KeyRound, Save, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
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
  Field,
  Input,
} from "../components/ui";
import { apiErrorMessage, authApi } from "../lib/api";
import { roleLabel } from "../lib/labels";

export function ProfilePage() {
  const { user, currentOrganization, refreshMe } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const profileMutation = useMutation({
    mutationFn: () => authApi.updateProfile({ full_name: fullName.trim() }),
    onSuccess: () => {
      toast.success("Профиль обновлён");
      void refreshMe();
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      authApi.updateProfile({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    onSuccess: () => {
      toast.success("Пароль изменён");
      setCurrentPassword("");
      setNewPassword("");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  return (
    <div>
      <PageHeader title="Профиль" description="Личные данные и безопасность учётной записи." />

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <Avatar name={user?.full_name ?? "?"} size="lg" className="h-16 w-16 text-xl" />
            <div>
              <p className="font-semibold">{user?.full_name}</p>
              <p className="text-sm text-muted-foreground">{user?.email}</p>
            </div>
            {currentOrganization && (
              <div className="flex flex-col items-center gap-1">
                <Badge className="bg-primary/10 text-primary ring-primary/20">
                  <ShieldCheck className="h-3 w-3" /> {roleLabel(currentOrganization.role)}
                </Badge>
                <p className="text-xs text-muted-foreground">{currentOrganization.name}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader
              title="Личные данные"
              description="Отображаются другим участникам организации"
              action={<UserRound className="h-4 w-4 text-muted-foreground" />}
            />
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  profileMutation.mutate();
                }}
              >
                <Field label="ФИО">
                  <Input
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Email" hint="Email используется для входа и не может быть изменён">
                  <Input value={user?.email ?? ""} disabled />
                </Field>
                <Button type="submit" loading={profileMutation.isPending}>
                  <Save className="h-4 w-4" /> Сохранить
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Смена пароля"
              description="Пароль хранится в виде Argon2id-хэша"
              action={<KeyRound className="h-4 w-4 text-muted-foreground" />}
            />
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  passwordMutation.mutate();
                }}
              >
                <Field label="Текущий пароль">
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    required
                  />
                </Field>
                <Field label="Новый пароль" hint="Минимум 8 символов">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                </Field>
                <Button
                  type="submit"
                  loading={passwordMutation.isPending}
                  disabled={newPassword.length < 8}
                >
                  <KeyRound className="h-4 w-4" /> Изменить пароль
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
