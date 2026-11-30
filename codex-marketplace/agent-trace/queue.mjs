import { DaemonError, endpoint, post } from "./client.mjs";

const writeTools = new Set([
  "note",
  "set_status",
  "workspace_set",
  "workspace_create",
  "board_create",
  "board_update",
  "list_create",
  "list_update",
  "card_create",
  "card_update",
  "card_move",
  "archive_item",
  "archive_restore",
]);

export function connectionFailed(error) {
  return ["ConnectionRefused", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENOTFOUND"].includes(
    error?.cause?.code ?? error?.code,
  );
}

export function createQueue(db) {
  const daemon = endpoint("/mcp");
  daemon.search = "";
  const key = daemon.href;
  let flushing;

  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      for (let index = 0; index < 50; index++) {
        // Claim only the oldest row across all plugin processes. Expired claims
        // are discarded since the previous process may already have sent them.
        db.query("DELETE FROM queued_call WHERE daemon = ? AND expires_at <= ?").run(key, Date.now());
        const row = db
          .query(
            `
          UPDATE queued_call SET expires_at = ?
          WHERE id = (SELECT id FROM queued_call WHERE daemon = ? ORDER BY id LIMIT 1)
            AND expires_at IS NULL RETURNING *
        `,
          )
          .get(Date.now() + 30_000, key);
        if (!row) break;
        try {
          const url = new URL(key);
          url.search = row.search;
          await post(url, JSON.parse(row.request), AbortSignal.timeout(5000));
        } catch (error) {
          if (connectionFailed(error) || (error instanceof DaemonError && [401, 403, 429].includes(error.status))) {
            db.query("UPDATE queued_call SET expires_at = NULL WHERE id = ?").run(row.id);
            break;
          }
        }
        db.query("DELETE FROM queued_call WHERE id = ?").run(row.id);
      }
    })()
      .catch(() => {})
      .finally(() => {
        flushing = undefined;
      });
    return flushing;
  }

  return {
    flush,
    canQueue: (request) => request.method === "tools/call" && writeTools.has(request.params?.name),
    hasPending: () => Boolean(db.query("SELECT 1 FROM queued_call WHERE daemon = ? LIMIT 1").get(key)),
    enqueue(url, request) {
      return db
        .transaction(() => {
          const { count } = db.query("SELECT count(*) AS count FROM queued_call WHERE daemon = ?").get(key);
          if (count >= 1000) return false;
          db.query("INSERT INTO queued_call (daemon, search, request) VALUES (?, ?, ?)").run(
            key,
            url.search,
            JSON.stringify(request),
          );
          return true;
        })
        .immediate();
    },
    cacheCatalog(result) {
      db.query("INSERT OR REPLACE INTO tool_catalog (daemon, result) VALUES (?, ?)").run(key, JSON.stringify(result));
    },
    cachedCatalog() {
      const row = db.query("SELECT result FROM tool_catalog WHERE daemon = ?").get(key);
      return row ? JSON.parse(row.result) : null;
    },
  };
}
