import type { EventKind } from "../types";
import { KIND_META, KIND_ORDER } from "../lib/meta";
import { Icon } from "./Icon";

export function Filters({
  search,
  onSearch,
  selectedKinds,
  onToggleKind,
  onClearKinds,
  decisionsOnly,
  onToggleDecisionsOnly,
  sessionLabel,
  onClearSession,
  count,
  view,
  onViewChange,
}: {
  search: string;
  onSearch: (value: string) => void;
  selectedKinds: EventKind[];
  onToggleKind: (kind: EventKind) => void;
  onClearKinds: () => void;
  decisionsOnly: boolean;
  onToggleDecisionsOnly: () => void;
  sessionLabel: string | null;
  onClearSession: () => void;
  count: number;
  view: "timeline" | "columns";
  onViewChange: (view: "timeline" | "columns") => void;
}) {
  const active = selectedKinds.length > 0 || decisionsOnly || search.trim() || sessionLabel;
  return (
    <div className="border-b border-white/[0.05] bg-[#070b12]/40 px-4 py-2 sm:px-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-[140px] max-w-xs flex-1 sm:max-w-[220px]">
          <Icon
            name="search"
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600"
          />
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="buscar nas notas…"
            className="w-full rounded-lg border border-white/[0.07] bg-white/[0.02] py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-600 outline-none transition focus:border-blue-400/40 focus:bg-white/[0.04]"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearch("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-600 hover:text-slate-300"
            >
              <Icon name="close" size={11} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleDecisionsOnly}
          className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
            decisionsOnly
              ? "border-blue-400/40 bg-blue-400/10 text-blue-200"
              : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200"
          }`}
          title="Mostrar só decisões e conclusões"
        >
          <Icon name="decision" size={12} /> só decisões
        </button>

        <div className="hidden items-center gap-1 md:flex">
          {KIND_ORDER.map((kind) => {
            const meta = KIND_META[kind];
            const selected = selectedKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onToggleKind(kind)}
                className="flex items-center gap-1 rounded-lg border px-1.5 py-1.5 text-[10px] font-medium transition"
                style={
                  selected
                    ? { borderColor: `${meta.color}66`, backgroundColor: `${meta.color}18`, color: meta.color }
                    : {
                        borderColor: "rgba(255,255,255,0.06)",
                        backgroundColor: "rgba(255,255,255,0.02)",
                        color: "#94a3b8",
                      }
                }
                title={meta.label}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
                <span className="hidden lg:inline">{meta.short}</span>
              </button>
            );
          })}
        </div>

        {/* mobile: chips em uma linha rolável */}
        <div className="trace-scroll -mx-1 flex w-full items-center gap-1 overflow-x-auto px-1 pb-0.5 md:hidden">
          {KIND_ORDER.map((kind) => {
            const meta = KIND_META[kind];
            const selected = selectedKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onToggleKind(kind)}
                className="flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-medium transition"
                style={
                  selected
                    ? { borderColor: `${meta.color}66`, backgroundColor: `${meta.color}18`, color: meta.color }
                    : {
                        borderColor: "rgba(255,255,255,0.06)",
                        backgroundColor: "rgba(255,255,255,0.02)",
                        color: "#94a3b8",
                      }
                }
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
                {meta.short}
              </button>
            );
          })}
        </div>

        {sessionLabel && (
          <button
            type="button"
            onClick={onClearSession}
            className="flex items-center gap-1 rounded-lg border border-violet-400/30 bg-violet-400/10 px-2 py-1.5 text-[10px] text-violet-200 transition hover:bg-violet-400/20"
            title="Limpar filtro de sessão"
          >
            <Icon name="history" size={11} />
            <span className="max-w-[10rem] truncate">{sessionLabel}</span>
            <Icon name="close" size={10} />
          </button>
        )}

        {active && (
          <button
            type="button"
            onClick={() => {
              onSearch("");
              onClearKinds();
              if (decisionsOnly) onToggleDecisionsOnly();
              onClearSession();
            }}
            className="rounded-lg px-1.5 py-1 text-[10px] text-slate-500 transition hover:text-slate-200"
          >
            limpar
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[10px] tabular-nums text-slate-600 sm:inline">
            {count} evento{count === 1 ? "" : "s"}
          </span>
          <div className="flex items-center rounded-lg border border-white/[0.07] bg-white/[0.02] p-0.5 sm:hidden">
            <button
              type="button"
              onClick={() => onViewChange("timeline")}
              className={`rounded-md p-1.5 ${view === "timeline" ? "bg-white/[0.09] text-slate-100" : "text-slate-500"}`}
              title="Timeline única"
            >
              <Icon name="timeline" size={13} />
            </button>
            <button
              type="button"
              onClick={() => onViewChange("columns")}
              className={`rounded-md p-1.5 ${view === "columns" ? "bg-white/[0.09] text-slate-100" : "text-slate-500"}`}
              title="Colunas por agente"
            >
              <Icon name="columns" size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
