import { useMemo, useState } from "react";
import type { ArchiveItemType, ArchivedItem } from "../types";
import type { TraceApi } from "../hooks/useTrace";
import { relativeTime, exactTime } from "../lib/time";
import { Icon, type IconName } from "./Icon";
import { NO_WORKSPACE } from "./WorkspacePicker";

const TYPE_META: Record<
  ArchiveItemType,
  { label: string; plural: string; icon: IconName; color: string; ring: string }
> = {
  board: {
    label: "quadro",
    plural: "Quadros",
    icon: "board",
    color: "text-blue-300",
    ring: "border-blue-400/25 bg-blue-400/10",
  },
  list: {
    label: "lista",
    plural: "Listas",
    icon: "columns",
    color: "text-violet-300",
    ring: "border-violet-400/25 bg-violet-400/10",
  },
  card: {
    label: "card",
    plural: "Cards",
    icon: "panel",
    color: "text-emerald-300",
    ring: "border-emerald-400/25 bg-emerald-400/10",
  },
};

type Filter = "all" | ArchiveItemType;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "board", label: "Quadros" },
  { id: "list", label: "Listas" },
  { id: "card", label: "Cards" },
];

const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

export function ArchiveView({
  trace,
  workspace,
  onNotice,
}: {
  trace: TraceApi;
  workspace: string | null;
  onNotice: (message: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);

  const scoped = useMemo(() => {
    if (!workspace) return trace.archive;
    if (workspace === NO_WORKSPACE) return trace.archive.filter((item) => !item.workspace);
    const needle = workspace.toLowerCase();
    return trace.archive.filter((item) => item.workspace?.toLowerCase() === needle);
  }, [trace.archive, workspace]);

  const counts = useMemo(() => {
    const result: Record<ArchiveItemType, number> = { board: 0, list: 0, card: 0 };
    for (const item of scoped) result[item.type] += 1;
    return result;
  }, [scoped]);

  const items = useMemo(
    () => (filter === "all" ? scoped : scoped.filter((item) => item.type === filter)),
    [filter, scoped],
  );

  const canRestore = trace.can("archive:restore");
  const canDelete = Boolean(trace.auth?.host);
  const agentsById = useMemo(() => new Map(trace.agents.map((agent) => [agent.id, agent])), [trace.agents]);

  const restore = async (item: ArchivedItem) => {
    setBusy(`${item.type}:${item.id}`);
    try {
      await trace.restoreArchived(item.type, item.id);
      onNotice(`${TYPE_META[item.type].label} restaurado.`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "falha ao restaurar");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: ArchivedItem) => {
    const label = TYPE_META[item.type].label;
    const confirmMessage =
      `Apagar o ${label} "${item.title}" de vez?\n\n` +
      "Isso não pode ser desfeito. Restaurar só é possível enquanto o item está aqui.";
    if (!window.confirm(confirmMessage)) return;
    setBusy(`${item.type}:${item.id}`);
    try {
      await trace.deleteArchived(item.type, item.id);
      onNotice(`${TYPE_META[item.type].label} apagado de vez.`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "falha ao apagar");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="trace-scroll flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-5 sm:py-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-slate-500/20 via-blue-500/10 to-transparent text-slate-300">
            <Icon name="archive" size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-slate-100">Arquivados</h2>
            <p className="text-[11px] text-slate-500">
              {workspace ? `Workspace ${workspace}` : "Todos os workspaces"} · nada aqui foi apagado
            </p>
          </div>
          <span className="ml-auto rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[10px] tabular-nums text-slate-400">
            {scoped.length} {scoped.length === 1 ? "item" : "itens"}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {FILTERS.map((option) => {
            const active = filter === option.id;
            const count = option.id === "all" ? scoped.length : counts[option.id];
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setFilter(option.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "border-white/20 bg-white/[0.09] text-slate-100"
                    : "border-white/[0.06] bg-white/[0.02] text-slate-500 hover:border-white/15 hover:text-slate-300"
                }`}
              >
                {option.label}
                <span
                  className={`rounded-full px-1.5 text-[9px] tabular-nums ${active ? "bg-white/10 text-slate-300" : "bg-white/[0.04] text-slate-500"}`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {filter === "all" && scoped.length > 0 && (
          <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-amber-200/70">
            <Icon name="warning" size={11} className="mt-0.5 shrink-0" />
            “Todos” mistura quadros, listas e cards. Use um filtro por tipo no dia a dia.
          </p>
        )}

        {items.length === 0 ? (
          <div className="mt-10 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.01] px-6 py-12 text-center">
            <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-slate-500/15 via-blue-500/10 to-transparent text-slate-400">
              <Icon name="archive" size={22} />
            </div>
            <h3 className="text-sm font-semibold text-slate-200">
              {scoped.length === 0 ? "Nada arquivado" : "Nenhum item deste tipo"}
            </h3>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-500">
              {scoped.length === 0
                ? "Quando você ou um agente arquivar um quadro, lista ou card, ele aparece aqui e pode ser restaurado a qualquer momento."
                : "Troque o filtro para ver os outros tipos ou use “Todos”."}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {items.map((item) => {
              const meta = TYPE_META[item.type];
              const author = item.archived_by ? agentsById.get(item.archived_by) : null;
              const key = `${item.type}:${item.id}`;
              const working = busy === key;
              // A board is its own origin, so only lists and cards show where they lived.
              const origin =
                item.type === "board" ? "" : [item.board_name, item.list_title].filter(Boolean).join(" · ");
              return (
                <li
                  key={key}
                  className="group rounded-xl border border-white/[0.06] bg-white/[0.015] px-3 py-2.5 transition hover:border-white/[0.12] hover:bg-white/[0.03] sm:px-4"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${meta.ring} ${meta.color}`}
                    >
                      <Icon name={meta.icon} size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-[13px] font-semibold text-slate-100">{item.title}</span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide ${meta.ring} ${meta.color}`}
                        >
                          {meta.label}
                        </span>
                        {item.labels.slice(0, 4).map((label) => (
                          <span
                            key={label}
                            className="rounded-full border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-slate-400"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                        {item.workspace ?? "sem workspace"}
                        {origin ? ` · ${origin}` : ""}
                        {item.type !== "board" && item.card_count > 0
                          ? ` · ${plural(item.card_count, "card", "cards")}`
                          : ""}
                        {item.type === "board"
                          ? ` · ${plural(item.list_count, "lista", "listas")} · ${plural(item.card_count, "card", "cards")}`
                          : ""}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-600" title={exactTime(item.archived_at)}>
                        arquivado {relativeTime(item.archived_at)}
                        {author ? ` por ${author.name}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canRestore && (
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void restore(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[10px] font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.07] disabled:opacity-50"
                          title="Restaurar"
                        >
                          <Icon name="refresh" size={11} />
                          <span className="hidden sm:inline">Restaurar</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void remove(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-400/20 bg-red-400/5 px-2 py-1.5 text-[10px] font-medium text-red-300 transition hover:border-red-400/40 hover:bg-red-400/10 disabled:opacity-50"
                          title="Apagar de vez (só o host)"
                        >
                          <Icon name="trash" size={11} />
                          <span className="hidden sm:inline">Apagar</span>
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {!canDelete && scoped.length > 0 && (
          <p className="mt-4 text-center text-[10px] text-slate-600">
            Restaurar volta o item para o quadro. Só o host humano pode apagar de vez.
          </p>
        )}
      </div>
    </div>
  );
}
