import type { Agent, TraceEvent } from "../types";
import { KIND_META } from "../lib/meta";
import { relativeTime } from "../lib/time";
import { Avatar } from "./Bits";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";

export function DecisionsPanel({
  events,
  agentsById,
  open,
  onClose,
  onJumpTo,
}: {
  events: TraceEvent[];
  agentsById: Map<string, Agent>;
  open: boolean;
  onClose: () => void;
  onJumpTo?: (eventId: number) => void;
}) {
  const decisions = events
    .filter((event) => event.kind === "decisao" || event.kind === "conclusao" || event.pinned)
    .slice()
    .reverse();

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="fechar decisões"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm xl:hidden"
        />
      )}
      <aside
        className={`${
          open ? "flex" : "hidden"
        } fixed bottom-0 right-0 top-14 z-40 w-[min(92vw,360px)] flex-col border-l border-white/[0.07] bg-[#080d16]/95 shadow-2xl shadow-black/50 backdrop-blur-xl xl:static xl:z-auto xl:w-[336px] xl:bg-[#080d16]/60 xl:shadow-none`}
      >
        <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
          <span className="grid h-6 w-6 place-items-center rounded-md bg-blue-500/15 text-blue-300">
            <Icon name="decision" size={13} />
          </span>
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Decisões</h2>
          <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-400">
            {decisions.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 xl:hidden"
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="trace-scroll flex-1 overflow-y-auto p-2.5">
          {decisions.length === 0 && (
            <div className="px-3 py-10 text-center">
              <p className="text-[12px] font-medium text-slate-400">Nenhuma decisão ainda</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                Decisões e conclusões aparecem aqui como um resumo do porquê de cada escolha.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            {decisions.map((event) => {
              const agent = agentsById.get(event.agent_id);
              const meta = KIND_META[event.kind];
              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => onJumpTo?.(event.id)}
                  className="group block w-full rounded-lg border border-white/[0.05] bg-white/[0.02] p-2.5 text-left transition hover:border-white/[0.12] hover:bg-white/[0.04]"
                >
                  <div className="flex items-center gap-1.5">
                    <Icon name={meta.icon} size={11} style={{ color: meta.color }} />
                    <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: meta.color }}>
                      {meta.short}
                    </span>
                    {event.pinned && <Icon name="pin" size={10} className="text-amber-300" />}
                    <span className="ml-auto text-[10px] text-slate-600">{relativeTime(event.ts)}</span>
                  </div>
                  <div className="mt-1.5 line-clamp-4 text-[12px] leading-relaxed text-slate-300">
                    <Markdown>{event.text}</Markdown>
                  </div>
                  {agent && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <Avatar agent={agent} size={14} />
                      <span className="truncate text-[10px] font-medium" style={{ color: agent.color }}>
                        {agent.name}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </>
  );
}
