export const EVENT_KINDS = [
  "decisao",
  "hipotese",
  "descoberta",
  "bloqueio",
  "proximo_passo",
  "conclusao",
  "pergunta",
  "resposta",
] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type AgentStatus = "working" | "waiting" | "blocked" | "done" | "idle";
export type QuestionStatus = "pending" | "answered" | "expired";

export interface Agent {
  id: string;
  name: string;
  parent_id: string | null;
  color: string;
  avatar: string | null;
  status: AgentStatus;
  goal: string | null;
  last_seen_at: number;
  created_at: number;
}

export interface Session {
  id: string;
  agent_id: string;
  project: string | null;
  title: string | null;
  goal: string | null;
  status: AgentStatus;
  started_at: number;
  updated_at: number;
}

export interface TraceEvent {
  id: number;
  session_id: string;
  agent_id: string;
  ts: number;
  kind: EventKind;
  text: string;
  tags: string[];
  meta: Record<string, unknown>;
  pinned: boolean;
}

export interface Question {
  id: string;
  session_id: string;
  agent_id: string;
  text: string;
  options: string[] | null;
  status: QuestionStatus;
  answer: string | null;
  asked_at: number;
  answered_at: number | null;
  timeout_s: number;
}

export interface Board {
  id: string;
  name: string;
  description: string | null;
  project: string | null;
  created_by: string | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
}

export interface BoardList {
  id: string;
  board_id: string;
  title: string;
  position: number;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
}

export interface Card {
  id: string;
  board_id: string;
  list_id: string;
  title: string;
  description: string | null;
  position: number;
  done: boolean;
  labels: string[];
  assignee: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
}

export interface BoardSummary extends Board {
  list_count: number;
  card_count: number;
}

export interface BoardData {
  board: Board;
  lists: BoardList[];
  cards: Card[];
}

export type ArchiveItemType = "board" | "list" | "card";

export interface ArchivedItem {
  type: ArchiveItemType;
  id: string;
  title: string;
  workspace: string | null;
  board_id: string | null;
  board_name: string | null;
  list_id: string | null;
  list_title: string | null;
  list_count: number;
  card_count: number;
  labels: string[];
  archived_at: number;
  archived_by: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  description: string | null;
  created_at: number;
  updated_at: number;
}

export interface WorkspaceSummary extends Workspace {
  session_count: number;
  board_count: number;
  path_count: number;
  tokens_input: number;
  tokens_output: number;
  tokens_total: number;
}

export interface WorkspacePath {
  path: string;
  workspace_id: string;
  created_at: number;
  updated_at: number;
}

export interface QuotaStatus {
  scope: string;
  provider: string | null;
  model: string | null;
  limited: boolean;
  message: string;
  error_type: string | null;
  status: number | null;
  session_id: string | null;
  agent_id: string | null;
  opencode_session_id: string | null;
  home: string | null;
  phase: string | null;
  attempts: number;
  resumed_at: number | null;
  reported_at: number;
  reset_at: number | null;
}

export interface QuotaSettings {
  auto_cycle: boolean;
  auto_restart: boolean;
  max_attempts: number;
  router_configured: boolean;
  probe_model: string;
}

/** Resultado do teste manual de cota (`POST /api/quota/probe`). */
export interface QuotaProbeReport {
  source: "probe" | "database";
  ip: string | null;
  current_ip: string | null;
  model: string | null;
  checked_at: number;
  known: boolean;
  limited: boolean | null;
  available: boolean;
  transient: boolean;
  status: number;
  retry_after_ms: number | null;
  reset_at: number | null;
  error_type: string | null;
  last_seen_at: number | null;
  attempts: number | null;
  message: string;
}

export interface QuotaState {
  settings: QuotaSettings;
  running: boolean;
}

export interface Snapshot {
  agents: Agent[];
  sessions: Session[];
  events: TraceEvent[];
  questions: Question[];
  projects: string[];
  workspaces: WorkspaceSummary[];
  boards: BoardSummary[];
  archive: ArchivedItem[];
  quota: QuotaStatus[];
  lastEventId: number;
  serverTime: number;
}

export type ConnectionStatus = "connecting" | "online" | "offline";

export const REMOTE_PERMISSIONS = ["read", "moderate", "full"] as const;
export type Permission = (typeof REMOTE_PERMISSIONS)[number];
export type RemoteUserStatus = "pending" | "approved" | "rejected" | "revoked";

export interface RemoteUser {
  id: string;
  display_name: string;
  permission: Permission;
  status: RemoteUserStatus;
  requested_at: number;
  decided_at: number | null;
  last_seen_at: number | null;
  ip: string | null;
  user_agent: string | null;
}

export interface AuthInfo {
  mode: "local" | "remote" | "anonymous";
  authenticated: boolean;
  host: boolean;
  permission: Permission;
  user: RemoteUser | null;
}

export interface AccessState {
  pending: RemoteUser[];
  users: RemoteUser[];
}

export type ServerMessage =
  | ({ type: "snapshot" } & Snapshot)
  | { type: "replay"; events: TraceEvent[]; lastEventId: number; truncated: boolean }
  | { type: "subscribed"; snapshot: Snapshot }
  | { type: "event"; event: TraceEvent }
  | { type: "event_updated"; event: TraceEvent }
  | { type: "agent_update"; agent: Agent }
  | { type: "session_update"; session: Session }
  | { type: "board_created"; board: BoardSummary }
  | { type: "board_updated"; board: BoardSummary }
  | { type: "board_deleted"; board_id: string }
  | { type: "workspace_created"; workspace: WorkspaceSummary }
  | { type: "workspace_updated"; workspace: WorkspaceSummary }
  | { type: "quota_updated"; quota: QuotaStatus[] }
  | { type: "list_created"; list: BoardList }
  | { type: "list_updated"; list: BoardList }
  | { type: "list_deleted"; list_id: string; board_id: string }
  | { type: "card_created"; card: Card }
  | { type: "card_updated"; card: Card }
  | { type: "card_deleted"; card_id: string; board_id: string; list_id: string }
  | {
      type: "archive_changed";
      action: "archived" | "restored" | "deleted";
      item: ArchivedItem | null;
    }
  | { type: "access_request"; user: RemoteUser }
  | { type: "access_updated"; user: RemoteUser }
  | { type: "access_revoked"; user: RemoteUser }
  | { type: "question"; question: Question; agent: Agent | null }
  | { type: "question_resolved"; question: Question }
  | { type: "ping"; ts: number }
  | { type: "pong"; ts: number }
  | { type: "error"; message: string };
