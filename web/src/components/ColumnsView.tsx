import { useEffect, useMemo, useRef, useState } from "react";
import type { Agent, TraceEvent } from "../types";
import { Avatar, StatusBadge } from "./Bits";
import { EmptyState } from "./Timeline";
import { EventCard } from "./EventCard";

const COLUMN_PAGE_SIZE = 150;

function ColumnBody({
  events,
  agent,
  onPin,
}: {
  events: TraceEvent[];
  agent: Agent;
  onPin?: (eventId: number, pinned: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [visibleCount, setVisibleCount] = useState(COLUMN_PAGE_SIZE);
  const previous = useRef(0);
  const hiddenCount = Math.max(0, events.length - visibleCount);
  const visibleEvents = hiddenCount > 0 ? events.slice(hiddenCount) : events;

  useEffect(() => {
    if (events.length !== previous.current && atBottom) {
      const node = ref.current;
      if (node) node.scrollTop = node.scrollHeight;
    }
    previous.current = events.length;
  }, [events.length, atBottom]);

  return (
    <div
      ref={ref}
      onScroll={(event) => {
        const node = event.currentTarget;
        setAtBottom(node.scrollHeight - node.scrollTop - node.clientHeight < 120);
      }}
      className="trace-scroll flex-1 space-y-2 overflow-y-auto px-2.5 pb-20 pt-2"
    >
      {events.length === 0 && (
        <p className="px-2 py-8 text-center text-[11px] text-slate-600">sem eventos nesta visão</p>
      )}
      {hiddenCount > 0 && (
        <div className="flex justify-center pb-1">
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + COLUMN_PAGE_SIZE)}
            className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-medium text-slate-400 transition hover:border-white/20 hover:text-slate-200"
          >
            +{Math.min(hiddenCount, COLUMN_PAGE_SIZE)} antigos ({hiddenCount})
          </button>
        </div>
      )}
      {visibleEvents.map((event) => (
        <EventCard key={event.id} event={event} agent={agent} showAgent={false} onPin={onPin} />
      ))}
    </div>
  );
}

export function ColumnsView({
  events,
  agents,
  agentsById,
  onPin,
}: {
  events: TraceEvent[];
  agents: Agent[];
  agentsById: Map<string, Agent>;
  onPin?: (eventId: number, pinned: boolean) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, TraceEvent[]>();
    for (const event of events) {
      const list = map.get(event.agent_id) ?? [];
      list.push(event);
      map.set(event.agent_id, list);
    }
    return map;
  }, [events]);

  const columns = useMemo(
    () => agents.filter((agent) => (groups.get(agent.id)?.length ?? 0) > 0),
    [agents, groups],
  );

  const [mobileAgent, setMobileAgent] = useState<string | null>(null);
  const activeMobile = columns.find((agent) => agent.id === mobileAgent) ?? columns[0] ?? null;

  if (events.length === 0) return <EmptyState />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* mobile tabs */}
      <div className="trace-scroll flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/[0.05] px-3 py-2 lg:hidden">
        {columns.map((agent) => (
          <button
            key={agent.id}
            type="button"
            onClick={() => setMobileAgent(agent.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition ${
              activeMobile?.id === agent.id
                ? "border-white/20 bg-white/[0.07] text-slate-100"
                : "border-white/[0.06] bg-white/[0.02] text-slate-400"
            }`}
          >
            <Avatar agent={agent} size={16} />
            {agent.name.split("/").at(-1)}
            <span className="rounded-full bg-white/[0.06] px-1 text-[9px] tabular-nums text-slate-400">
              {groups.get(agent.id)?.length ?? 0}
            </span>
          </button>
        ))}
      </div>

      <div className="trace-scroll hidden min-h-0 flex-1 gap-2 overflow-x-auto p-2 lg:flex">
        {columns.map((agent) => (
          <section
            key={agent.id}
            className="flex min-h-0 w-[340px] shrink-0 flex-col rounded-xl border border-white/[0.06] bg-white/[0.015] xl:w-[380px]"
          >
            <header className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-3 py-2">
              <Avatar agent={agent} size={26} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  <span className="truncate text-[12px] font-semibold" style={{ color: agent.color }}>
                    {agent.name}
                  </span>
                </p>
                <StatusBadge status={agent.status} />
              </div>
              <span className="ml-auto rounded-full bg-white/[0.05] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
                {groups.get(agent.id)?.length ?? 0}
              </span>
            </header>
            <ColumnBody events={groups.get(agent.id) ?? []} agent={agent} onPin={onPin} />
          </section>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        {activeMobile && (
          <section className="flex min-h-0 flex-1 flex-col">
            <header className="flex shrink-0 items-center gap-2 border-b border-white/[0.05] px-3 py-2">
              <Avatar agent={activeMobile} size={24} />
              <span className="truncate text-xs font-semibold" style={{ color: activeMobile.color }}>
                {activeMobile.name}
              </span>
              <StatusBadge status={activeMobile.status} className="ml-1" />
              <span className="ml-auto text-[10px] text-slate-500">
                {groups.get(activeMobile.id)?.length ?? 0} eventos
              </span>
            </header>
            <ColumnBody events={groups.get(activeMobile.id) ?? []} agent={activeMobile} onPin={onPin} />
          </section>
        )}
      </div>
    </div>
  );
}

export function agentList(agentsById: Map<string, Agent>): Agent[] {
  return [...agentsById.values()];
}
