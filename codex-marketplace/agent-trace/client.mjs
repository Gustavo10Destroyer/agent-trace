import { basename, isAbsolute } from "node:path";

export const traceFields = "_agent_trace_codex";
export const unavailable = "O daemon do Agent Trace está indisponível.";

export function endpoint(path, context = {}) {
  const base = (process.env.AGENT_TRACE_URL || "http://127.0.0.1:4319").replace(/\/+$/, "");
  const url = new URL(base + path);
  const fallbackHome = process.env.AGENT_TRACE_HOME;
  const home = [fallbackHome, context.cwd].find((value) => typeof value === "string" && isAbsolute(value));
  const project = process.env.AGENT_TRACE_PROJECT || (home && basename(home)) || "codex";
  const agent = process.env.AGENT_TRACE_AGENT || "Codex";
  const thread = context.thread;
  url.searchParams.set("agent", thread ? `${agent.slice(0, 40)} · ${thread}` : agent);
  url.searchParams.set("project", project);
  if (home) url.searchParams.set("home", home);
  return url;
}

export function contextFrom(input) {
  const session = input.session_id;
  return {
    cwd: input.cwd,
    thread: typeof session === "string" && /^[a-z0-9-]{8,80}$/i.test(session) ? session.slice(-16) : null,
  };
}

export class DaemonError extends Error {
  constructor(status) {
    super(
      status === 401 || status === 403
        ? `Acesso ao Agent Trace recusado (HTTP ${status}). Confira AGENT_TRACE_URL e AGENT_TRACE_TOKEN.`
        : `O daemon do Agent Trace respondeu com HTTP ${status}.`,
    );
    this.status = status;
  }
}

export async function post(url, payload, signal, mcp = true) {
  const headers = { "content-type": "application/json" };
  if (mcp) headers.accept = "application/json, text/event-stream";
  const token = process.env.AGENT_TRACE_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
    redirect: "error",
  });
  if (!response.ok) throw new DaemonError(response.status);
  return response.json();
}

export function call(name, args) {
  return { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
}
