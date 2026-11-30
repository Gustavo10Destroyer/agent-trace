import type { WorkspaceSummary } from "../types";
import { formatTokens, tokenTitle } from "../lib/tokens";
import { NO_WORKSPACE } from "./WorkspacePicker";

/**
 * Token counters of the selected workspace (or of every workspace when the
 * filter is "Todos"). Free/no-account windows are per model, and the totals
 * come from OpenCode's own usage events, so they keep counting across
 * restarts and reconnects without double counting.
 */
export function TokenUsage({
  workspaces,
  workspace,
  className = "",
}: {
  workspaces: WorkspaceSummary[];
  workspace: string | null;
  className?: string;
}) {
  const selected =
    workspace && workspace !== NO_WORKSPACE
      ? (workspaces.find((item) => item.name.toLowerCase() === workspace.toLowerCase()) ?? null)
      : null;
  const pool = selected ? [selected] : workspace === NO_WORKSPACE ? [] : workspaces;
  const input = pool.reduce((sum, item) => sum + item.tokens_input, 0);
  const output = pool.reduce((sum, item) => sum + item.tokens_output, 0);
  if (input + output === 0) return null;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.02] px-2 py-1 text-[10px] font-medium ${className}`}
      title={tokenTitle(input, output, selected?.name ?? null)}
      aria-label={tokenTitle(input, output, selected?.name ?? null)}
    >
      <span className="text-slate-600" aria-hidden>
        ↑
      </span>
      <span className="tabular-nums text-slate-300">{formatTokens(input)}</span>
      <span className="ml-0.5 text-slate-600" aria-hidden>
        ↓
      </span>
      <span className="tabular-nums text-slate-300">{formatTokens(output)}</span>
    </span>
  );
}
