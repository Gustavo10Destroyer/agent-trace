import { useEffect, useRef, useState } from "react";
import type { Agent, TraceEvent } from "../types";
import { dayKey, dayLabel, hourLabel } from "../lib/time";
import { Icon } from "./Icon";
import { EventCard } from "./EventCard";

const PAGE_SIZE = 250;

type Row =
  | { type: "day"; key: string; label: string }
  | { type: "hour"; key: string; label: string }
  | { type: "event"; event: TraceEvent };

function buildRows(events: TraceEvent[]): Row[] {
  const rows: Row[] = [];
  let lastDay = "";
  let lastHour = "";
  for (const event of events) {
    const day = dayKey(event.ts);
    if (day !== lastDay) {
      lastDay = day;
      lastHour = "";
      rows.push({ type: "day", key: `d-${day}`, label: dayLabel(event.ts) });
    }
    const hour = `${day}-${hourLabel(event.ts)}`;
    if (hour !== lastHour) {
      lastHour = hour;
      rows.push({ type: "hour", key: `h-${hour}`, label: hourLabel(event.ts) });
    }
    rows.push({ type: "event", event });
  }
  return rows;
}

export function TimelineList({
  events,
  agentsById,
  showAgent = true,
  onPin,
}: {
  events: TraceEvent[];
  agentsById: Map<string, Agent>;
  showAgent?: boolean;
  onPin?: (eventId: number, pinned: boolean) => void;
}) {
  const rows = buildRows(events);
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((row) => {
        if (row.type === "day") {
          return (
            <div key={row.key} className="flex items-center gap-3 pb-0.5 pt-3 first:pt-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">{row.label}</span>
              <span className="h-px flex-1 bg-gradient-to-r from-white/10 to-transparent" />
            </div>
          );
        }
        if (row.type === "hour") {
          return (
            <div key={row.key} className="flex items-center gap-2 pt-1">
              <span className="font-mono text-[10px] text-slate-600">{row.label}</span>
              <span className="h-px w-8 bg-white/5" />
            </div>
          );
        }
        return (
          <EventCard
            key={row.event.id}
            event={row.event}
            agent={agentsById.get(row.event.agent_id)}
            showAgent={showAgent}
            onPin={onPin}
          />
        );
      })}
    </div>
  );
}

export function EmptyState({ filtered = false }: { filtered?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-24 text-center">
      <div className="relative mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-blue-500/15 via-violet-500/10 to-emerald-500/10 text-blue-300 shadow-2xl shadow-blue-500/10">
        <Icon name="sparkles" size={26} />
        <span className="absolute inset-0 -z-10 animate-pulse rounded-2xl bg-blue-500/10 blur-xl" />
      </div>
      <h2 className="text-lg font-semibold tracking-tight text-slate-200">
        {filtered ? "Nada com esses filtros" : "Aguardando o agente…"}
      </h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        {filtered
          ? "Ajuste os filtros ou limpe a busca para ver os eventos."
          : "Quando o agente registrar uma decisão, hipótese ou descoberta, ela aparece aqui na hora. Configure o MCP no OpenCode e comece a trabalhar."}
      </p>
      {!filtered && (
        <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 font-mono text-[11px] text-slate-400">
          <span className="text-emerald-400">POST</span> /mcp?agent=<span className="text-amber-300">backend</span>&amp;project=
          <span className="text-amber-300">meu-app</span>
        </div>
      )}
    </div>
  );
}

export function TimelinePane({
  events,
  agentsById,
  showAgent = true,
  onPin,
  filtered,
  focusEventId,
}: {
  events: TraceEvent[];
  agentsById: Map<string, Agent>;
  showAgent?: boolean;
  onPin?: (eventId: number, pinned: boolean) => void;
  filtered?: boolean;
  focusEventId?: number | null;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const previousLength = useRef(0);
  const focused = useRef<number | null>(null);

  const hiddenCount = Math.max(0, events.length - visibleCount);
  const visibleEvents = hiddenCount > 0 ? events.slice(hiddenCount) : events;

  const scrollToBottom = (smooth: boolean) => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    if (events.length !== previousLength.current && atBottom) scrollToBottom(false);
    previousLength.current = events.length;
  }, [events.length, atBottom]);

  useEffect(() => {
    if (focusEventId == null || focused.current === focusEventId) return;
    const index = events.findIndex((event) => event.id === focusEventId);
    if (index < 0) return;
    const needed = events.length - index + 20;
    if (needed > visibleCount) {
      setVisibleCount(needed);
      return;
    }
    const node = document.getElementById(`event-${focusEventId}`);
    if (!node) return;
    focused.current = focusEventId;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.animate(
      [
        { boxShadow: "0 0 0 2px rgba(96,165,250,0.7)" },
        { boxShadow: "0 0 0 2px rgba(96,165,250,0)" },
      ],
      { duration: 1600, easing: "ease-out" },
    );
  }, [focusEventId, events.length, visibleCount, events]);

  if (events.length === 0) return <EmptyState filtered={filtered} />;

  return (
    <div className="relative h-full">
      <div
        ref={scrollRef}
        onScroll={(event) => {
          const node = event.currentTarget;
          const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
          setAtBottom(distance < 140);
        }}
        className="trace-scroll h-full overflow-y-auto px-4 pb-24 pt-3 sm:px-6"
      >
        {hiddenCount > 0 && (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-white/20 hover:text-slate-200"
            >
              mostrar {Math.min(hiddenCount, PAGE_SIZE)} eventos mais antigos ({hiddenCount} ocultos)
            </button>
          </div>
        )}
        <TimelineList events={visibleEvents} agentsById={agentsById} showAgent={showAgent} onPin={onPin} />
      </div>
      {!atBottom && (
        <button
          type="button"
          onClick={() => {
            setAtBottom(true);
            scrollToBottom(false);
          }}
          className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/90 px-3.5 py-2 text-xs font-medium text-slate-200 shadow-xl shadow-black/40 backdrop-blur transition hover:border-white/20 hover:bg-slate-800"
        >
          <Icon name="arrowDown" size={13} /> ir para o mais recente
        </button>
      )}
    </div>
  );
}
