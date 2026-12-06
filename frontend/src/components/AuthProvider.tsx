import { useQueryClient } from "@tanstack/react-query";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { apiErrorMessage, authApi, orgStore, tokenStore } from "../lib/api";
import type { OrgMembership, User } from "../lib/types";

interface AuthContextValue {
  user: User | null;
  organizations: OrgMembership[];
  currentOrganization: OrgMembership | null;
  organizationId: string | null;
  role: OrgMembership["role"] | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: {
    email: string;
    password: string;
    full_name: string;
    organization_name?: string;
    invite_token?: string;
  }) => Promise<void>;
  logout: () => void;
  switchOrganization: (id: string) => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<OrgMembership[]>([]);
  const [organizationId, setOrganizationId] = useState<string | null>(orgStore.get());
  const [loading, setLoading] = useState(true);

  const applyMe = useCallback((data: { user: User; organizations: OrgMembership[] }) => {
    setUser(data.user);
    setOrganizations(data.organizations);
    const stored = orgStore.get();
    const valid = data.organizations.find((org) => org.id === stored);
    const next = valid ?? data.organizations[0] ?? null;
    setOrganizationId(next?.id ?? null);
    if (next) orgStore.set(next.id);
    else orgStore.clear();
  }, []);

  const refreshMe = useCallback(async () => {
    const data = await authApi.me();
    applyMe(data);
  }, [applyMe]);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      if (!tokenStore.get()) {
        setLoading(false);
        return;
      }
      try {
        const data = await authApi.me();
        if (!cancelled) applyMe(data);
      } catch {
        if (!cancelled) {
          tokenStore.clear();
          orgStore.clear();
          setUser(null);
          setOrganizations([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyMe]);

  useEffect(() => {
    const onUnauthorized = () => {
      tokenStore.clear();
      orgStore.clear();
      setUser(null);
      setOrganizations([]);
      setOrganizationId(null);
      queryClient.clear();
    };
    window.addEventListener("pm:unauthorized", onUnauthorized);
    return () => window.removeEventListener("pm:unauthorized", onUnauthorized);
  }, [queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const token = await authApi.login({ email, password });
        tokenStore.set(token.access_token);
        const data = await authApi.me();
        applyMe(data);
        queryClient.clear();
      } catch (error) {
        throw new Error(apiErrorMessage(error));
      }
    },
    [applyMe, queryClient],
  );

  const register = useCallback<AuthContextValue["register"]>(
    async (payload) => {
      try {
        const token = await authApi.register(payload);
        tokenStore.set(token.access_token);
        const data = await authApi.me();
        applyMe(data);
        queryClient.clear();
      } catch (error) {
        throw new Error(apiErrorMessage(error));
      }
    },
    [applyMe, queryClient],
  );

  const logout = useCallback(() => {
    tokenStore.clear();
    orgStore.clear();
    setUser(null);
    setOrganizations([]);
    setOrganizationId(null);
    queryClient.clear();
  }, [queryClient]);

  const switchOrganization = useCallback(
    (id: string) => {
      orgStore.set(id);
      setOrganizationId(id);
      queryClient.clear();
      void refreshMe().catch(() => undefined);
    },
    [queryClient, refreshMe],
  );

  const currentOrganization = useMemo(
    () => organizations.find((org) => org.id === organizationId) ?? organizations[0] ?? null,
    [organizations, organizationId],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      organizations,
      currentOrganization,
      organizationId: currentOrganization?.id ?? null,
      role: currentOrganization?.role ?? null,
      loading,
      login,
      register,
      logout,
      switchOrganization,
      refreshMe,
    }),
    [
      user,
      organizations,
      currentOrganization,
      loading,
      login,
      register,
      logout,
      switchOrganization,
      refreshMe,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
