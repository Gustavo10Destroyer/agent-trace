import { contextFrom, endpoint, post } from "../client.mjs";
import { openStorage } from "../storage.mjs";

export async function reportUsage(input) {
  const usage = input.token_usage;
  const thread = input.thread_id || input.session_id;
  const attempt = input.response_id || (input.request_id && `${input.request_id}:${input.attempt_number}`);
  if (!usage || typeof thread !== "string" || typeof attempt !== "string") return;
  const db = openStorage();
  if (!db) return;
  const session = `codex:${thread}`;
  const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
  try {
    db.query(
      `
      INSERT OR IGNORE INTO usage_attempt VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      session,
      attempt,
      count(usage.input_tokens),
      count(usage.output_tokens),
      count(usage.reasoning_output_tokens),
      count(usage.cached_input_tokens),
      count(usage.cache_write_input_tokens),
    );
    const totals = db
      .query(
        `
      SELECT sum(input) AS input, sum(output) AS output, sum(reasoning) AS reasoning,
        sum(cache_read) AS cache_read, sum(cache_write) AS cache_write
      FROM usage_attempt WHERE session = ?
    `,
      )
      .get(session);
    const url = endpoint("/api/usage", contextFrom({ ...input, session_id: input.session_id || thread }));
    await post(
      url,
      {
        session_id: session,
        tokens: {
          input: totals.input,
          output: totals.output,
          reasoning: totals.reasoning,
          cache: { read: totals.cache_read, write: totals.cache_write },
        },
      },
      AbortSignal.timeout(1500),
      false,
    );
  } catch {
    // The next usage event can report the saved total when the daemon returns.
  } finally {
    db.close();
  }
}
