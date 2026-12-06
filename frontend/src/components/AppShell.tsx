import { useQuery } from "@tanstack/react-query";
import {
  BrainCircuit,
  Building2,
  LayoutDashboard,
  LogOut,
  Menu,
  FolderKanban,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { aiApi } from "../lib/api";
import { cn } from "../lib/utils";
import { useAuth } from "./AuthProvider";
import { Avatar, Select } from "./ui";

const navigation = [
  { to: "/", label: "Обзор", icon: LayoutDashboard, end: true },
  { to: "/projects", label: "Проекты", icon: FolderKanban, end: false },
  { to: "/ai", label: "ИИ-помощник", icon: BrainCircuit, end: false },
  { to: "/organization", label: "Организация", icon: Building2, end: false },
  { to: "/profile", label: "Профиль", icon: UserRound, end: false },
];

export function AppShell() {
  const { user, organizations, currentOrganization, switchOrganization, logout, role } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const aiStatus = useQuery({
    queryKey: ["ai-status", currentOrganization?.id],
    queryFn: aiApi.status,
    enabled: Boolean(currentOrganization?.id),
    retry: false,
    staleTime: 60_000,
  });

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link to="/" className="flex items-center gap-2.5 px-2" onClick={() => setMobileOpen(false)}>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <BrainCircuit className="h-5 w-5" />
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold">Project Management AI</span>
          <span className="block text-[11px] text-muted-foreground">Прототип · P0 + ИИ-чат</span>
        </span>
      </Link>

      <nav className="flex flex-1 flex-col gap-1">
        {navigation.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-xs">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              aiStatus.data?.reachable ? "bg-emerald-500" : "bg-slate-300",
            )}
          />
          <span className="truncate text-muted-foreground">
            {aiStatus.data
              ? aiStatus.data.reachable
                ? `ИИ доступен · ${aiStatus.data.model}`
                : "ИИ недоступен (Ollama)"
              : "Проверка ИИ…"}
          </span>
        </div>
        <div className="flex items-center gap-3 px-1">
          <Avatar name={user?.full_name ?? "?"} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user?.full_name}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Выйти"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r bg-card lg:block">
        {sidebar}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground hover:bg-secondary"
              aria-label="Закрыть меню"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b bg-background/80 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-2 text-muted-foreground hover:bg-secondary lg:hidden"
              aria-label="Открыть меню"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Select
              value={currentOrganization?.id ?? ""}
              onChange={(event) => switchOrganization(event.target.value)}
              className="h-9 w-auto min-w-[190px] max-w-[280px] bg-card text-sm"
              aria-label="Организация"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </Select>
            {role && (
              <span className="hidden rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground sm:inline">
                {role === "admin"
                  ? "Администратор"
                  : role === "manager"
                    ? "Руководитель"
                    : "Участник"}
              </span>
            )}
          </div>
          <Link to="/profile" className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:block">{user?.full_name}</span>
            <Avatar name={user?.full_name ?? "?"} size="sm" />
          </Link>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
