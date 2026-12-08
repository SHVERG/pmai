export type Role = "admin" | "manager" | "member";
export type ProjectStatus = "planned" | "active" | "on_hold" | "completed" | "cancelled";
export type TaskStatus = "todo" | "in_progress" | "review" | "done" | "blocked";
export type Priority = "low" | "medium" | "high" | "critical";

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
}

export interface OrgMembership {
  id: string;
  name: string;
  role: Role;
}

export interface MeResponse {
  user: User;
  organizations: OrgMembership[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface Organization {
  id: string;
  name: string;
  description: string;
  ai_model: string | null;
  role: Role;
  member_count: number;
  project_count: number;
  created_at: string;
}

export interface Member {
  user: User;
  role: Role;
  created_at: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  status: string;
  token: string;
  created_at: string;
}

export interface InviteResponse {
  status: "added" | "invited";
  message: string;
  member: Member | null;
  invite_token: string | null;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  goal: string;
  expected_results: string;
  status: ProjectStatus;
  priority: Priority;
  category: Category | null;
  start_date: string | null;
  end_date: string | null;
  is_archived: boolean;
  progress: number;
  task_count: number;
  done_count: number;
  members: User[];
  created_by: User | null;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  start_date: string | null;
  end_date: string | null;
  is_milestone: boolean;
  position: number;
  assignees: User[];
  depends_on_ids: string[];
  subtask_count: number;
  subtask_done_count: number;
  comment_count: number;
  spent_minutes: number;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface Comment {
  id: string;
  content: string;
  author: User | null;
  created_at: string;
}

export interface TimeEntry {
  id: string;
  minutes: number;
  work_date: string;
  note: string;
  user: User | null;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  created_at: string;
  user_name: string | null;
}

export interface Dashboard {
  active_projects: number;
  total_projects: number;
  open_tasks: number;
  overdue_tasks: number;
  done_tasks: number;
  completion_percent: number;
  my_tasks: Task[];
  recent_projects: Array<{
    id: string;
    name: string;
    status: ProjectStatus;
    progress: number;
    end_date: string | null;
  }>;
}

export interface AIStatus {
  enabled: boolean;
  mock: boolean;
  model: string;
  reachable: boolean;
  detail: string;
}

export interface AIMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  project_id: string | null;
  last_message: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: AIMessage[];
}

export interface PlanTask {
  title: string;
  description: string;
  duration_days: number;
  priority: Priority;
  subtasks: PlanTask[];
}

export interface ProjectPlan {
  name: string;
  description: string;
  goal: string;
  expected_results: string;
  priority: Priority;
  start_date: string | null;
  end_date: string | null;
  tasks: PlanTask[];
  model: string;
  notice: string;
}

export interface AISettings {
  model: string;
  available_model: string;
  mock: boolean;
}

export type ReviewHealth = "good" | "warning" | "critical";
export type ReviewLevel = "low" | "medium" | "high" | "critical";

export interface ReviewRisk {
  title: string;
  severity: ReviewLevel;
  probability: ReviewLevel;
  reason: string;
  mitigation: string;
}

export interface ReviewBlocker {
  task_title: string;
  reason: string;
}

export interface ReviewRecommendation {
  action: string;
  priority: ReviewLevel;
  rationale: string;
}

export interface ReviewForecast {
  risk_level: ReviewLevel;
  predicted_end_date: string | null;
  comment: string;
}

export interface ProjectReview {
  id: string;
  project_id: string;
  model: string;
  created_at: string;
  health: ReviewHealth;
  score: number;
  summary: string;
  risks: ReviewRisk[];
  blockers: ReviewBlocker[];
  recommendations: ReviewRecommendation[];
  forecast: ReviewForecast;
  fallback: boolean;
}

export interface GanttTask {
  id: string;
  parent_id: string | null;
  title: string;
  status: TaskStatus;
  priority: Priority;
  start_date: string | null;
  end_date: string | null;
  duration_days: number;
  is_milestone: boolean;
  is_critical: boolean;
  slack_days: number;
  depends_on_ids: string[];
  assignees: User[];
}

export interface GanttData {
  project_id: string;
  start_date: string | null;
  end_date: string | null;
  tasks: GanttTask[];
  critical_path: string[];
  critical_path_days: number;
  warning: string;
}
