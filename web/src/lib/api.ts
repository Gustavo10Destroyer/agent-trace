import type { AuthInfo, Permission, RemoteUser } from "../types";

// The agent token is accepted as a one-session convenience (`?token=...`), but
// it is deliberately not persisted: remote browsers must use the approval flow
// and their HttpOnly session cookies.
export const authToken: string | undefined =
  new URLSearchParams(window.location.search).get("token") ?? undefined;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly payload: unknown;

  constructor(message: string, status: number, code?: string, payload?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };
  return new ApiError(body.error ?? `HTTP ${response.status}`, response.status, body.code, body);
}

function requestHeaders(init?: RequestInit, includeToken = true): Headers {
  const headers = new Headers(init?.headers);
  if (!headers.has("content-type") && init?.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (includeToken && authToken) headers.set("authorization", `Bearer ${authToken}`);
  return headers;
}

async function rawFetch(path: string, init?: RequestInit, includeToken = true): Promise<Response> {
  return fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: requestHeaders(init, includeToken),
  });
}

let refreshing: Promise<boolean> | null = null;

/** Refresh the access token using the HttpOnly refresh cookie. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export interface ApiOptions {
  /** Set to false to skip the automatic refresh-and-retry on 401. */
  retry?: boolean;
}

export async function api<T>(path: string, init?: RequestInit, options: ApiOptions = {}): Promise<T> {
  let response = await rawFetch(path, init);
  if (response.status === 401 && options.retry !== false && !path.startsWith("/api/auth/")) {
    if (await refreshSession()) response = await rawFetch(path, init);
  }
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

export async function apiNoAuth<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await rawFetch(path, init, false);
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

export async function downloadExport(params: {
  sessionId?: string | null;
  agentIds?: string[];
}): Promise<void> {
  const query = new URLSearchParams();
  if (params.sessionId) query.set("session_id", params.sessionId);
  if (params.agentIds && params.agentIds.length > 0) query.set("agent_ids", params.agentIds.join(","));
  const path = `/api/export?${query.toString()}`;
  let response = await rawFetch(path);
  if (response.status === 401 && (await refreshSession())) response = await rawFetch(path);
  if (!response.ok) throw new Error(`falha ao exportar (HTTP ${response.status})`);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `agent-trace-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ------------------------------------------------------------------- auth

interface AuthMePayload {
  mode?: "local" | "remote" | "anonymous";
  authenticated?: boolean;
  host?: boolean;
  permission?: Permission;
  user?: RemoteUser | null;
}

export async function getAuthMe(): Promise<AuthInfo> {
  const response = await rawFetch("/api/auth/me");
  if (!response.ok) throw await parseError(response);
  const data = (await response.json()) as AuthMePayload;
  const mode = data.mode === "remote" || data.mode === "anonymous" ? data.mode : "local";
  return {
    mode,
    authenticated: Boolean(data.authenticated),
    host: Boolean(data.host),
    permission: data.permission ?? "read",
    user: data.user ?? null,
  };
}

export interface AccessRequestResult {
  request: RemoteUser;
  claim_token: string;
}

export async function requestAccess(displayName: string): Promise<AccessRequestResult> {
  const response = await fetch("/api/auth/request", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ display_name: displayName }),
  });
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as AccessRequestResult;
}

export interface AccessStatusResult {
  status: "pending" | "approved" | "rejected" | "revoked" | "unknown";
  request?: RemoteUser;
  user?: RemoteUser;
  permission?: Permission;
  claimed?: boolean;
  error?: string;
}

export async function fetchAccessStatus(claimToken: string): Promise<AccessStatusResult> {
  const response = await fetch("/api/auth/status", {
    credentials: "same-origin",
    headers: { "x-agent-trace-claim": claimToken },
  });
  const data = (await response.json().catch(() => ({ status: "unknown" }))) as AccessStatusResult;
  if (!response.ok && response.status !== 404) {
    throw new ApiError(data.error ?? `HTTP ${response.status}`, response.status, undefined, data);
  }
  return data;
}

export async function logoutAccess(): Promise<void> {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  }).catch(() => {});
}
