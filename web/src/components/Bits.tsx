import type { CSSProperties } from "react";
import type { Agent, AgentStatus, EventKind } from "../types";
import { KIND_META, STATUS_META } from "../lib/meta";
import { Icon } from "./Icon";

export function initialsOf(name: string): string {
  const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function Avatar({
  agent,
  size = 32,
  className = "",
  style,
}: {
  agent: Pick<Agent, "name" | "color" | "avatar">;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const label = agent.avatar?.trim() ? agent.avatar.trim() : initialsOf(agent.name);
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full border font-semibold leading-none ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        color: agent.color,
        backgroundColor: `${agent.color}1f`,
        borderColor: `${agent.color}55`,
        ...style,
      }}
      title={agent.name}
    >
      {label}
    </span>
  );
}

export function KindBadge({ kind, className = "" }: { kind: EventKind; className?: string }) {
  const meta = KIND_META[kind];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium tracking-wide ${className}`}
      style={{ color: meta.color, backgroundColor: `${meta.color}18`, border: `1px solid ${meta.color}33` }}
    >
      <Icon name={meta.icon} size={12} strokeWidth={2} />
      {meta.label}
    </span>
  );
}

export function StatusBadge({
  status,
  className = "",
  compact = false,
}: {
  status: AgentStatus;
  className?: string;
  compact?: boolean;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/5 bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium ${className}`}
      style={{ color: meta.color }}
    >
      <span className="relative flex h-1.5 w-1.5">
        {meta.pulse && (
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-70"
            style={{ backgroundColor: meta.color }}
          />
        )}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
      </span>
      {!compact && meta.label}
    </span>
  );
}
