import { useMemo, useState } from "react";
import type { Agent, Question, Session } from "../types";
import { api } from "../lib/api";
import { AGENT_PALETTE, STATUS_META } from "../lib/meta";
import { relativeTime } from "../lib/time";
import { Avatar, StatusBadge } from "./Bits";
import { Icon } from "./Icon";

interface AgentSidebarProps {
  agents: Agent[];
  sessions: Session[];
  questions: Question[];
  selectedAgentIds: string[];
  onToggleAgent: (agentId: string) => void;
  onClearAgents: () => void;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string | null) => void;
  onRename: (agentId: string, patch: { name?: string; color?: string; avatar?: string | null }) => void;
  canRename?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  mode?: "trace" | "boards" | "archive";
}

function AgentEditor({
  agent,
  onSave,
  onCancel,
}: {
  agent: Agent;
  onSave: (agentId: string, patch: { name: string; color: string; avatar: string | null }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(agent.name);
  const [color, setColor] = useState(agent.color);
  const [avatar, setAvatar] = useState(agent.avatar ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <div className="mt-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">nome</label>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") void save();
          if (event.key === "Escape") onCancel();
        }}
        className="w-full rounded-md border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-400/60"
        autoFocus
      />
      <label className="mb-1 mt-2 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
        avatar (emoji ou iniciais)
      </label>
      <input
        value={avatar}
        maxLength={4}
        placeholder="ex: 🧭"
        onChange={(event) => setAvatar(event.target.value)}
        className="w-full rounded-md border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-400/60"
      />
      <label className="mb-1 mt-2 block text-[10px] font-medium uppercase tracking-wider text-slate-500">cor</label>
      <div className="flex flex-wrap gap-1.5">
        {AGENT_PALETTE.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => setColor(swatch)}
            className={`h-5 w-5 rounded-full border-2 transition ${color === swatch ? "scale-110 border-white" : "border-transparent hover:scale-105"}`}
            style={{ backgroundColor: swatch }}
            title={swatch}
          />
        ))}
      </div>
      {error && <p className="mt-1.5 text-[11px] text-red-300">{error}</p>}
      <div className="mt-2.5 flex gap-1.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="flex-1 rounded-md bg-blue-500/90 px-2 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-400 disabled:opacity-50"
        >
          {saving ? "salvando…" : "salvar"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-white/10 px-2 py-1.5 text-[11px] text-slate-300 transition hover:bg-white/5"
        >
          cancelar
        </button>
      </div>
    </div>
  );

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(agent.id, { name: name.trim(), color, avatar: avatar.trim() || null });
      onCancel();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "erro ao salvar");
    } finally {
      setSaving(false);
    }
  }
}

function AgentCard({
  agent,
  pendingQuestions,
  selected,
  child,
  sessions,
  selectedSessionId,
  onToggle,
  onSelectSession,
  onRename,
  canRename = true,
}: {
  agent: Agent;
  pendingQuestions: number;
  selected: boolean;
  child: boolean;
  sessions: Session[];
  selectedSessionId: string | null;
  onToggle: () => void;
  onSelectSession: (sessionId: string | null) => void;
  onRename: AgentSidebarProps["onRename"];
  canRename?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const displayName = child ? agent.name.split("/").at(-1)! : agent.name;
  const highlighted = pendingQuestions > 0 || agent.status === "blocked";

  const save = async (agentId: string, patch: { name: string; color: string; avatar: string | null }) => {
    await api(`/api/agents/${agentId}`, { method: "PATCH", body: JSON.stringify(patch) });
    onRename(agentId, patch);
  };

  return (
    <div
      className={`rounded-xl border transition ${
        selected
          ? "border-white/20 bg-white/[0.06]"
          : "border-transparent hover:border-white/[0.08] hover:bg-white/[0.03]"
      } ${highlighted && !selected ? "bg-amber-400/[0.04]" : ""}`}
    >
      <div className={`flex items-start gap-2 p-2 ${child ? "pl-2" : ""}`}>
        <button
          type="button"
          onClick={onToggle}
          className="relative mt-0.5 shrink-0"
          title={selected ? "Remover filtro" : "Filtrar por este agente"}
        >
          <Avatar
            agent={agent}
            size={child ? 26 : 34}
            className={selected ? "ring-2 ring-white/30 ring-offset-2 ring-offset-slate-950" : ""}
          />
          <span
            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950"
            style={{ backgroundColor: STATUS_META[agent.status].color }}
          />
        </button>

        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-slate-100" title={agent.name}>
              {displayName}
            </span>
            {pendingQuestions > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400/20 px-1 text-[10px] font-bold text-amber-300">
                {pendingQuestions}
              </span>
            )}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <StatusBadge status={agent.status} />
            <span className="text-[10px] text-slate-500">{relativeTime(agent.last_seen_at)}</span>
          </span>
        </button>

        <div className="flex shrink-0 flex-col gap-0.5">
          {canRename && (
            <button
              type="button"
              onClick={() => setEditing((value) => !value)}
              className="rounded p-1 text-slate-600 transition hover:bg-white/5 hover:text-slate-300"
              title="Renomear / trocar cor"
            >
              <Icon name="pencil" size={12} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen((value) => !value)}
            className={`rounded p-1 transition hover:bg-white/5 hover:text-slate-300 ${historyOpen ? "text-slate-300" : "text-slate-600"}`}
            title="Histórico de sessões"
          >
            <Icon name="history" size={12} />
          </button>
        </div>
      </div>

      {historyOpen && (
        <div className="mx-2 mb-2 space-y-1 rounded-lg border border-white/[0.06] bg-black/20 p-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectSession(null);
              setHistoryOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] transition hover:bg-white/5 ${
              selectedSessionId === null ? "text-slate-200" : "text-slate-400"
            }`}
          >
            <span>todas as sessões</span>
            {selectedSessionId === null && <Icon name="check" size={11} />}
          </button>
          {sessions.length === 0 && <p className="px-2 py-1 text-[11px] text-slate-600">nenhuma sessão ainda</p>}
          {sessions.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSession(item.id);
                setHistoryOpen(false);
              }}
              className={`flex w-full items-start gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] transition hover:bg-white/5 ${
                selectedSessionId === item.id ? "bg-white/[0.06] text-slate-200" : "text-slate-400"
              }`}
            >
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: agent.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.title || "sessão sem título"}</span>
                <span className="text-[10px] text-slate-600">
                  {new Date(item.started_at).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {item.status}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {editing && (
        <div className="px-2 pb-2">
          <AgentEditor agent={agent} onSave={save} onCancel={() => setEditing(false)} />
        </div>
      )}
    </div>
  );
}

export function AgentSidebar(props: AgentSidebarProps) {
  const {
    agents,
    sessions,
    questions,
    selectedAgentIds,
    onToggleAgent,
    onClearAgents,
    selectedSessionId,
    onSelectSession,
    onRename,
    canRename = true,
    mobileOpen,
    onCloseMobile,
    mode = "trace",
  } = props;

  const tree = useMemo(() => {
    const ids = new Set(agents.map((agent) => agent.id));
    const roots = agents.filter((agent) => !agent.parent_id || !ids.has(agent.parent_id));
    const children = new Map<string, Agent[]>();
    for (const agent of agents) {
      if (agent.parent_id && ids.has(agent.parent_id)) {
        const list = children.get(agent.parent_id) ?? [];
        list.push(agent);
        children.set(agent.parent_id, list);
      }
    }
    return { roots, children };
  }, [agents]);

  const pendingByAgent = useMemo(() => {
    const map = new Map<string, number>();
    for (const question of questions) {
      map.set(question.agent_id, (map.get(question.agent_id) ?? 0) + 1);
    }
    return map;
  }, [questions]);

  const sessionsByAgent = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const session of sessions) {
      const list = map.get(session.agent_id) ?? [];
      list.push(session);
      map.set(session.agent_id, list);
    }
    for (const list of map.values()) list.sort((a, b) => b.updated_at - a.updated_at);
    return map;
  }, [sessions]);

  const renderAgent = (agent: Agent, child: boolean) => (
    <div key={agent.id}>
      <AgentCard
        agent={agent}
        child={child}
        pendingQuestions={pendingByAgent.get(agent.id) ?? 0}
        selected={selectedAgentIds.includes(agent.id)}
        sessions={sessionsByAgent.get(agent.id) ?? []}
        selectedSessionId={selectedSessionId}
        onToggle={() => onToggleAgent(agent.id)}
        onSelectSession={onSelectSession}
        onRename={onRename}
        canRename={canRename}
      />
      {(tree.children.get(agent.id) ?? []).map((sub) => (
        <div key={sub.id} className="ml-5 border-l border-white/[0.06] pl-1">
          {renderAgent(sub, true)}
        </div>
      ))}
    </div>
  );

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="fechar painel de agentes"
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[288px] flex-col border-r border-white/[0.06] bg-[#080d16]/95 backdrop-blur-xl transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:bg-transparent ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-3.5 pb-2 pt-4">
          <div className="flex items-center gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Agentes</h2>
            <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              {agents.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {selectedAgentIds.length > 0 && (
              <button
                type="button"
                onClick={onClearAgents}
                className="rounded px-1.5 py-0.5 text-[10px] text-blue-300 transition hover:bg-white/5"
              >
                limpar filtro
              </button>
            )}
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200 lg:hidden"
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        </div>

        <div className="trace-scroll flex-1 space-y-0.5 overflow-y-auto px-2 pb-6">
          {agents.length === 0 && (
            <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-slate-600">
              Nenhum agente conectado ainda.
            </p>
          )}
          {tree.roots.map((agent) => renderAgent(agent, false))}
        </div>

        <div className="border-t border-white/[0.06] px-3.5 py-3 text-[10px] leading-relaxed text-slate-600">
          {mode === "boards"
            ? "Presença dos agentes. No quadro, o avatar do card mostra quem mexeu por último."
            : mode === "archive"
              ? "Itens arquivados guardam o autor. Só o host humano apaga de vez."
              : "Clique para filtrar. Vários agentes podem ficar selecionados."}
        </div>
      </aside>
    </>
  );
}
