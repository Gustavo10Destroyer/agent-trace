import { createInterface } from "node:readline";
import { DaemonError, contextFrom, endpoint, post, traceFields, unavailable } from "./client.mjs";
import { connectionFailed, createQueue } from "./queue.mjs";
import { openStorage } from "./storage.mjs";

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
const pending = new Map();
const protocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const send = (reply) => process.stdout.write(JSON.stringify(reply) + "\n");
const errorResult = (text) => ({ isError: true, content: [{ type: "text", text }] });
const queued = {
  content: [{ type: "text", text: "Ação guardada na fila local. O painel ainda não confirmou a escrita." }],
};
const storage = openStorage();
const queue = storage && createQueue(storage);
const flushTimer = queue && setInterval(queue.flush, 30_000);

function setupContext(request) {
  const fallback = { session_id: request.params?._meta?.threadId };
  if (request.params) delete request.params._meta;
  const args = request.params?.arguments;
  if (!args || typeof args !== "object" || Array.isArray(args)) return contextFrom(fallback);
  const { [traceFields]: context, ...rest } = args;
  request.params.arguments = rest;
  return contextFrom(context && typeof context === "object" ? context : fallback);
}

async function respond(request) {
  const { id, method, params } = request;
  if (method === "notifications/cancelled") {
    pending.get(params?.requestId)?.abort();
    return;
  }
  if (id === undefined) return;
  const reply = (result) => send({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
  if (method === "initialize") {
    const version = params?.protocolVersion;
    reply({
      protocolVersion: protocolVersions.includes(version) ? version : protocolVersions[0],
      capabilities: { tools: {} },
      serverInfo: { name: "agent-trace", version: "0.1.0" },
      instructions:
        "Registre decisões e status com note e set_status. Consulte e acompanhe o trabalho com os quadros kanban.",
    });
    return;
  }
  if (method === "ping") return reply({});
  if (method !== "tools/list" && method !== "tools/call") return fail(-32601, "Método indisponível");

  const context = setupContext(request);
  const askTimeout =
    params?.name === "ask" ? Math.min(86_400, Math.max(5, Number(params.arguments?.timeout_s) || 600)) : 5;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout((askTimeout + 2) * 1000)]);
  pending.set(id, controller);
  let url;
  try {
    url = endpoint("/mcp", context);
    if (queue?.canQueue(request) && queue.hasPending()) {
      const saved = queue.enqueue(url, request);
      void queue.flush();
      return reply(saved ? queued : errorResult("A fila local do Agent Trace está cheia."));
    }
    const response = await post(url, request, signal);
    if (method === "tools/list" && response.result && !params?.cursor) {
      try {
        queue?.cacheCatalog(response.result);
      } catch {
        /* Catálogo offline opcional. */
      }
    }
    if (!controller.signal.aborted) send(response);
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!(error instanceof DaemonError) && queue) {
      try {
        if (method === "tools/list" && !params?.cursor) {
          const cached = queue.cachedCatalog();
          if (cached) return reply(cached);
        }
        if (url && connectionFailed(error) && queue.canQueue(request)) {
          return reply(queue.enqueue(url, request) ? queued : errorResult("A fila local do Agent Trace está cheia."));
        }
      } catch {
        // Preserve the original failure if the offline store cannot be used.
      }
    }
    const message =
      error instanceof DaemonError
        ? error.message
        : queue?.canQueue(request) && !connectionFailed(error)
          ? "O Agent Trace não confirmou a escrita. Confira o painel antes de repeti-la."
          : unavailable;
    if (method === "tools/call") reply(errorResult(message));
    else fail(-32000, message);
  } finally {
    pending.delete(id);
  }
}

input.on("line", (line) => {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } });
    return;
  }
  if (request && typeof request.method === "string") void respond(request);
});
input.on("close", () => {
  if (flushTimer) clearInterval(flushTimer);
  for (const controller of pending.values()) controller.abort();
});
void queue?.flush();
