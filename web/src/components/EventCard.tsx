import { motion } from "framer-motion";
import type { Agent, EventKind, TraceEvent } from "../types";
import { KIND_META } from "../lib/meta";
import { clockTime, exactTime, relativeTime } from "../lib/time";
import { Avatar, KindBadge } from "./Bits";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";

export function EventCard({
  event,
  agent,
  showAgent = true,
  onPin,
}: {
  event: TraceEvent;
  agent?: Agent;
  showAgent?: boolean;
  onPin?: (eventId: number, pinned: boolean) => void;
}) {
  const color = agent?.color ?? "#94a3b8";
  const meta = KIND_META[event.kind as EventKind];
  return (
    <motion.article
      id={`event-${event.id}`}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="group relative scroll-mt-24 overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.025] pl-3 pr-3.5 py-3 shadow-[0_1px_0_rgba(255,255,255,0.02)_inset] transition-colors hover:border-white/[0.12] hover:bg-white/[0.04]"
      style={{ borderLeft: `3px solid ${color}` }}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {showAgent && agent && (
          <span className="flex min-w-0 items-center gap-1.5">
            <Avatar agent={agent} size={18} />
            <span className="max-w-[16rem] truncate text-[12px] font-semibold" style={{ color }}>
              {agent.name}
            </span>
          </span>
        )}
        <KindBadge kind={event.kind} />
        <span className="ml-auto flex items-center gap-1">
          {event.pinned && <Icon name="pin" size={12} className="text-amber-300" />}
          <span
            className="text-[11px] tabular-nums text-slate-500 transition-colors group-hover:text-slate-400"
            title={exactTime(event.ts)}
          >
            {relativeTime(event.ts)}
          </span>
          <span className="hidden text-[11px] tabular-nums text-slate-600 group-hover:inline">
            · {clockTime(event.ts)}
          </span>
          {onPin && (
            <button
              type="button"
              onClick={() => onPin(event.id, !event.pinned)}
              className={`ml-1 rounded-md p-1 transition ${
                event.pinned
                  ? "text-amber-300"
                  : "text-slate-600 opacity-0 hover:text-amber-300 group-hover:opacity-100"
              }`}
              title={event.pinned ? "Desafixar" : "Fixar no painel de decisões"}
            >
              <Icon name="pin" size={12} />
            </button>
          )}
        </span>
      </div>

      <div className="mt-1.5">
        <Markdown>{event.text}</Markdown>
      </div>

      {(event.tags.length > 0 || event.kind === "bloqueio") && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {event.kind === "bloqueio" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-300">
              <Icon name="warning" size={10} /> precisa de atenção
            </span>
          )}
          {event.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-white/5 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 h-24 w-24 rounded-full opacity-[0.05] blur-2xl"
        style={{ backgroundColor: meta.color }}
      />
    </motion.article>
  );
}
