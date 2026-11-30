import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { call, contextFrom, endpoint, traceFields } from "../agent-trace/client.mjs";
import { reportUsage } from "../agent-trace/hooks/usage.mjs";
import { connectionFailed, createQueue } from "../agent-trace/queue.mjs";
import { openStorage } from "../agent-trace/storage.mjs";

const session = "00000000-0000-0000-0000-000000000001";
const cwd = "/workspaces/demo";
const configKeys = [
  "AGENT_TRACE_URL",
  "AGENT_TRACE_TOKEN",
  "AGENT_TRACE_HOME",
  "AGENT_TRACE_PROJECT",
  "AGENT_TRACE_AGENT",
  "AGENT_TRACE_CODEX_DB",
];
let previous;

beforeEach(() => {
  previous = configKeys.map((key) => [key, process.env[key]]);
  for (const key of configKeys) delete process.env[key];
  process.env.AGENT_TRACE_CODEX_DB = ":memory:";
});

afterEach(() => {
  for (const [key, value] of previous) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("Codex MCP identity", () => {
  test("attributes a call to its checkout and thread", () => {
    const context = contextFrom({ cwd, session_id: session });
    const url = endpoint("/mcp", context);
    expect(url.origin).toBe("http://127.0.0.1:4319");
    expect(url.pathname).toBe("/mcp");
    expect(url.searchParams.get("home")).toBe(cwd);
    expect(url.searchParams.get("project")).toBe("demo");
    expect(url.searchParams.get("agent")).toBe(`Codex · ${session.slice(-16)}`);
  });

  test("ignores a relative checkout and an invalid session id", () => {
    const context = contextFrom({ cwd: "./demo", session_id: "id with spaces" });
    const url = endpoint("/mcp", context);
    expect(url.searchParams.has("home")).toBe(false);
    expect(url.searchParams.get("project")).toBe("codex");
    expect(url.searchParams.get("agent")).toBe("Codex");
  });

  test("adds the parent session and subagent to supported tool inputs", async () => {
    const script = fileURLToPath(new URL("../agent-trace/hooks/trace.mjs", import.meta.url));
    const child = Bun.spawn([process.execPath, script], {
      stdin: new Blob([
        JSON.stringify({
          hook_event_name: "PreToolUse",
          tool_name: "mcp__agent_trace__note",
          tool_input: { kind: "decisao", text: "Use the current board." },
          session_id: session,
          agent_id: "worker-000000000002",
          agent_type: "worker",
          cwd,
        }),
      ]),
      stdout: "pipe",
      stderr: "inherit",
    });
    const output = await new Response(child.stdout).json();
    expect(await child.exited).toBe(0);
    expect(output.hookSpecificOutput.updatedInput).toEqual({
      kind: "decisao",
      text: "Use the current board.",
      as: "worker-000000000002",
      [traceFields]: { session_id: session, cwd },
    });
  });
});

describe("Codex write queue", () => {
  test("queues writes only and distinguishes rejected connections from ambiguous delivery", () => {
    const db = openStorage();
    try {
      const queue = createQueue(db);
      expect(queue.canQueue(call("card_move", {}))).toBe(true);
      expect(queue.canQueue(call("ask", {}))).toBe(false);
      expect(queue.canQueue(call("board_read", {}))).toBe(false);
      expect(connectionFailed({ cause: { code: "ECONNREFUSED" } })).toBe(true);
      expect(connectionFailed({ code: "ECONNRESET" })).toBe(false);
    } finally {
      db.close();
    }
  });

  test("retries writes in order and keeps their original agent and checkout", async () => {
    let throttled = true;
    const received = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        if (throttled) return new Response(null, { status: 429 });
        const url = new URL(request.url);
        const payload = await request.json();
        received.push([payload.params.name, url.searchParams.get("agent"), url.searchParams.get("home")]);
        return Response.json({ result: { content: [] } });
      },
    });
    process.env.AGENT_TRACE_URL = server.url.href;
    const db = openStorage();
    try {
      const queue = createQueue(db);
      const address = endpoint("/mcp", { cwd });
      expect(queue.enqueue(address, call("set_status", { state: "start" }))).toBe(true);
      expect(queue.enqueue(address, call("note", { kind: "decisao", text: "Use the current board." }))).toBe(true);
      await queue.flush();
      expect(queue.hasPending()).toBe(true);
      expect(received).toHaveLength(0);

      process.env.AGENT_TRACE_AGENT = "Other agent";
      throttled = false;
      await queue.flush();
      expect(queue.hasPending()).toBe(false);
      expect(received).toEqual([
        ["set_status", "Codex", cwd],
        ["note", "Codex", cwd],
      ]);
    } finally {
      db.close();
      await server.stop(true);
    }
  });
});

test("publishes cumulative token totals and deduplicates repeated responses", async () => {
  const directory = await mkdtemp(join(tmpdir(), "trace-usage-"));
  const reports = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const payload = await request.json();
      reports.push(payload);
      return Response.json({ accepted: true });
    },
  });
  process.env.AGENT_TRACE_URL = server.url.href;
  process.env.AGENT_TRACE_CODEX_DB = join(directory, "usage.db");
  const input = {
    cwd,
    session_id: session,
    response_id: "response-1",
    token_usage: { input_tokens: 50, output_tokens: 15, cached_input_tokens: 10 },
  };
  try {
    await reportUsage(input);
    await reportUsage(input);
    await reportUsage({ ...input, response_id: "response-2" });
    expect(reports.map((report) => report.tokens.input)).toEqual([50, 50, 100]);
    expect(reports.at(-1)).toEqual({
      session_id: `codex:${session}`,
      tokens: { input: 100, output: 30, reasoning: 0, cache: { read: 20, write: 0 } },
    });
  } finally {
    await server.stop(true);
    await rm(directory, { recursive: true, force: true });
  }
});
