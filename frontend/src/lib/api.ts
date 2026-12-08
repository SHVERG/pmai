import axios, { AxiosError } from "axios";

import type {
  AISettings,
  AIStatus,
  AuditEntry,
  Category,
  Comment,
  Conversation,
  ConversationDetail,
  Dashboard,
  GanttData,
  Invitation,
  InviteResponse,
  Member,
  MeResponse,
  Organization,
  Project,
  ProjectPlan,
  ProjectReview,
  Role,
  Task,
  TimeEntry,
  TokenResponse,
  User,
} from "./types";

export const TOKEN_KEY = "pm_ai_token";
export const ORG_KEY = "pm_ai_org";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const orgStore = {
  get: () => localStorage.getItem(ORG_KEY),
  set: (id: string) => localStorage.setItem(ORG_KEY, id),
  clear: () => localStorage.removeItem(ORG_KEY),
};

export const api = axios.create({ baseURL: "/api" });

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const orgId = orgStore.get();
  if (orgId) {
    config.headers["X-Organization-Id"] = orgId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    const isAuthCall = url.includes("/auth/login") || url.includes("/auth/register");
    if (error.response?.status === 401 && !isAuthCall) {
      tokenStore.clear();
      window.dispatchEvent(new Event("pm:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item: { msg?: string; loc?: string[] }) => item.msg ?? "Ошибка валидации")
        .join("; ");
    }
    if (error.code === "ERR_NETWORK") {
      return "Сервер недоступен. Проверьте, что backend запущен.";
    }
    return error.message;
  }
  return "Неизвестная ошибка";
}

export const authApi = {
  register: (data: {
    email: string;
    password: string;
    full_name: string;
    organization_name?: string;
    invite_token?: string;
  }) => api.post<TokenResponse>("/auth/register", data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    api.post<TokenResponse>("/auth/login", data).then((r) => r.data),
  me: () => api.get<MeResponse>("/auth/me").then((r) => r.data),
  updateProfile: (data: { full_name?: string; current_password?: string; new_password?: string }) =>
    api.patch<User>("/auth/me", data).then((r) => r.data),
  requestPasswordReset: (email: string) =>
    api
      .post<{ message: string; reset_token: string | null }>("/auth/password-reset/request", {
        email,
      })
      .then((r) => r.data),
  confirmPasswordReset: (token: string, new_password: string) =>
    api
      .post<{ message: string }>("/auth/password-reset/confirm", { token, new_password })
      .then((r) => r.data),
};

export const orgApi = {
  list: () => api.get<Organization[]>("/organizations").then((r) => r.data),
  current: () => api.get<Organization>("/organizations/current").then((r) => r.data),
  update: (data: { name?: string; description?: string; ai_model?: string | null }) =>
    api.patch<Organization>("/organizations/current", data).then((r) => r.data),
  members: () => api.get<Member[]>("/organizations/current/members").then((r) => r.data),
  invite: (email: string, role: Role) =>
    api
      .post<InviteResponse>("/organizations/current/members/invite", { email, role })
      .then((r) => r.data),
  updateRole: (userId: string, role: Role) =>
    api.patch<Member>(`/organizations/current/members/${userId}`, { role }).then((r) => r.data),
  removeMember: (userId: string) =>
    api.delete(`/organizations/current/members/${userId}`).then((r) => r.data),
  invitations: () => api.get<Invitation[]>("/organizations/current/invitations").then((r) => r.data),
  revokeInvitation: (id: string) =>
    api.delete(`/organizations/current/invitations/${id}`).then((r) => r.data),
  categories: () => api.get<Category[]>("/organizations/current/categories").then((r) => r.data),
  createCategory: (data: { name: string; color?: string }) =>
    api.post<Category>("/organizations/current/categories", data).then((r) => r.data),
  deleteCategory: (id: string) =>
    api.delete(`/organizations/current/categories/${id}`).then((r) => r.data),
  audit: (limit = 100) =>
    api.get<AuditEntry[]>("/organizations/current/audit", { params: { limit } }).then((r) => r.data),
  aiSettings: () => api.get<AISettings>("/organizations/current/ai-settings").then((r) => r.data),
};

export const projectApi = {
  list: (params?: {
    status?: string;
    category_id?: string;
    search?: string;
    include_archived?: boolean;
  }) => api.get<Project[]>("/projects", { params }).then((r) => r.data),
  get: (id: string) => api.get<Project>(`/projects/${id}`).then((r) => r.data),
  create: (data: Record<string, unknown>) =>
    api.post<Project>("/projects", data).then((r) => r.data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch<Project>(`/projects/${id}`, data).then((r) => r.data),
  remove: (id: string) => api.delete(`/projects/${id}`).then((r) => r.data),
  fromPlan: (data: Record<string, unknown>) =>
    api.post<Project>("/projects/from-plan", data).then((r) => r.data),
  addMember: (id: string, userId: string) =>
    api.post<Project>(`/projects/${id}/members`, { user_id: userId }).then((r) => r.data),
  removeMember: (id: string, userId: string) =>
    api.delete<Project>(`/projects/${id}/members/${userId}`).then((r) => r.data),
  history: (id: string, limit = 100) =>
    api.get<AuditEntry[]>(`/projects/${id}/history`, { params: { limit } }).then((r) => r.data),
  gantt: (id: string) => api.get<GanttData>(`/projects/${id}/gantt`).then((r) => r.data),
};

export const taskApi = {
  list: (projectId: string, params?: Record<string, unknown>) =>
    api.get<Task[]>(`/projects/${projectId}/tasks`, { params }).then((r) => r.data),
  create: (projectId: string, data: Record<string, unknown>) =>
    api.post<Task>(`/projects/${projectId}/tasks`, data).then((r) => r.data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch<Task>(`/tasks/${id}`, data).then((r) => r.data),
  remove: (id: string) => api.delete(`/tasks/${id}`).then((r) => r.data),
  comments: (id: string) => api.get<Comment[]>(`/tasks/${id}/comments`).then((r) => r.data),
  addComment: (id: string, content: string) =>
    api.post<Comment>(`/tasks/${id}/comments`, { content }).then((r) => r.data),
  deleteComment: (id: string) => api.delete(`/comments/${id}`).then((r) => r.data),
  timeEntries: (id: string) => api.get<TimeEntry[]>(`/tasks/${id}/time-entries`).then((r) => r.data),
  addTimeEntry: (id: string, data: { minutes: number; work_date?: string; note?: string }) =>
    api.post<TimeEntry>(`/tasks/${id}/time-entries`, data).then((r) => r.data),
};

export const dashboardApi = {
  get: () => api.get<Dashboard>("/dashboard").then((r) => r.data),
};

export const aiApi = {
  status: () => api.get<AIStatus>("/ai/status").then((r) => r.data),
  chat: (data: { message: string; conversation_id?: string | null; project_id?: string | null }) =>
    api.post<{ conversation_id: string; model: string; message: { id: string; role: string; content: string; created_at: string } }>("/ai/chat", data).then((r) => r.data),
  conversations: () => api.get<Conversation[]>("/ai/conversations").then((r) => r.data),
  conversation: (id: string) =>
    api.get<ConversationDetail>(`/ai/conversations/${id}`).then((r) => r.data),
  deleteConversation: (id: string) =>
    api.delete(`/ai/conversations/${id}`).then((r) => r.data),
  plan: (data: { description: string; start_date?: string | null; duration_days?: number | null }) =>
    api.post<ProjectPlan>("/ai/project-plan", data).then((r) => r.data),
  projectReviews: (projectId: string) =>
    api.get<ProjectReview[]>(`/ai/projects/${projectId}/reviews`).then((r) => r.data),
  createProjectReview: (projectId: string) =>
    api.post<ProjectReview>(`/ai/projects/${projectId}/reviews`).then((r) => r.data),
};
