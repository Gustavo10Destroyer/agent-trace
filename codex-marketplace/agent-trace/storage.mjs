import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export function openStorage() {
  const path =
    process.env.AGENT_TRACE_CODEX_DB ||
    join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "agent-trace", "codex.db");
  if (path === "off") return null;
  let db;
  try {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    db = new Database(path, { strict: true });
    if (path !== ":memory:") chmodSync(path, 0o600);
    db.exec(`
      PRAGMA busy_timeout = 1000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS tool_catalog (daemon TEXT PRIMARY KEY, result TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS queued_call (
        id INTEGER PRIMARY KEY,
        daemon TEXT NOT NULL,
        search TEXT NOT NULL,
        request TEXT NOT NULL,
        expires_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS queued_call_daemon ON queued_call (daemon, id);
      CREATE TABLE IF NOT EXISTS usage_attempt (
        session TEXT NOT NULL,
        attempt TEXT NOT NULL,
        input INTEGER NOT NULL,
        output INTEGER NOT NULL,
        reasoning INTEGER NOT NULL,
        cache_read INTEGER NOT NULL,
        cache_write INTEGER NOT NULL,
        PRIMARY KEY (session, attempt)
      );
      CREATE TABLE IF NOT EXISTS reminder_count (turn TEXT PRIMARY KEY, steps INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    `);
    return db;
  } catch {
    db?.close();
    return null;
  }
}
