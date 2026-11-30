import type { AuthInfo, ConnectionStatus, WorkspaceSummary } from "../types";
import type { WorkspaceInput } from "../hooks/useTrace";
import { PERMISSION_META } from "../lib/permissions";
import { Icon } from "./Icon";
import { WorkspacePicker } from "./WorkspacePicker";
import { TokenUsage } from "./TokenUsage";

export function Header({
  workspaces,
  workspace,
  hasUnassigned,
  onWorkspaceChange,
  onCreateWorkspace,
  canCreateWorkspace,
  onUpdateWorkspace,
  onSetWorkspacePath,
  canUpdateWorkspace,
  connection,
  activeCount,
  mode,
  onModeChange,
  archiveCount,
  view,
  onViewChange,
  soundOn,
  onToggleSound,
  decisionsOpen,
  onToggleDecisions,
  onExport,
  onOpenAgents,
  pendingCount,
  taskRunning,
  auth,
  pendingAccessCount,
  onOpenAccess,
  onLogout,
}: {
  workspaces: WorkspaceSummary[];
  workspace: string | null;
  hasUnassigned: boolean;
  onWorkspaceChange: (workspace: string | null) => void;
  onCreateWorkspace: (input: WorkspaceInput) => Promise<WorkspaceSummary>;
  canCreateWorkspace: boolean;
  onUpdateWorkspace: (
    workspaceId: string,
    patch: { name?: string; description?: string | null },
  ) => Promise<WorkspaceSummary>;
  onSetWorkspacePath: (workspaceId: string, path: string) => Promise<WorkspaceSummary>;
  canUpdateWorkspace: boolean;
  connection: ConnectionStatus;
  activeCount: number;
  mode: "trace" | "boards" | "archive";
  onModeChange: (mode: "trace" | "boards" | "archive") => void;
  archiveCount: number;
  view: "timeline" | "columns";
  onViewChange: (view: "timeline" | "columns") => void;
  soundOn: boolean;
  onToggleSound: () => void;
  decisionsOpen: boolean;
  onToggleDecisions: () => void;
  onExport: () => void;
  onOpenAgents: () => void;
  pendingCount: number;
  taskRunning: boolean;
  auth: AuthInfo | null;
  pendingAccessCount: number;
  onOpenAccess: () => void;
  onLogout: () => void;
}) {
  const connectionMeta =
    connection === "online"
      ? { label: "ao vivo", color: "#34d399" }
      : connection === "connecting"
        ? { label: "conectando", color: "#fbbf24" }
        : { label: "reconectando", color: "#f87171" };

  return (
    <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#070b12]/80 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-2 px-3 sm:h-[60px] sm:gap-3 sm:px-5">
        <button
          type="button"
          onClick={onOpenAgents}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 lg:hidden"
          title="Agentes"
        >
          <Icon name="timeline" size={18} />
        </button>

        <div className="flex items-center gap-2">
          <span className="relative grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-blue-500/25 via-violet-500/15 to-emerald-500/10 text-blue-200">
            <Icon name="sparkles" size={16} />
          </span>
          <div className="hidden leading-tight sm:block">
            <h1 className="text-[13px] font-semibold tracking-tight text-slate-100">Agent Trace</h1>
            <p className="text-[10px] text-slate-500">raciocínio ao vivo</p>
          </div>
        </div>

        <div className="flex items-center rounded-lg border border-white/[0.07] bg-white/[0.02] p-0.5">
          <button
            type="button"
            onClick={() => onModeChange("trace")}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
              mode === "trace" ? "bg-white/[0.09] text-slate-100" : "text-slate-500 hover:text-slate-300"
            }`}
            title="Linha de raciocínio"
          >
            <Icon name="timeline" size={13} />
            <span className="hidden md:inline">Raciocínio</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange("boards")}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
              mode === "boards" ? "bg-white/[0.09] text-slate-100" : "text-slate-500 hover:text-slate-300"
            }`}
            title="Quadros kanban"
          >
            <Icon name="board" size={13} />
            <span className="hidden md:inline">Quadros</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange("archive")}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
              mode === "archive" ? "bg-white/[0.09] text-slate-100" : "text-slate-500 hover:text-slate-300"
            }`}
            title="Itens arquivados"
          >
            <Icon name="archive" size={13} />
            <span className="hidden md:inline">Arquivados</span>
            {archiveCount > 0 && (
              <span className="rounded-full bg-white/[0.08] px-1.5 text-[9px] tabular-nums text-slate-300">
                {archiveCount}
              </span>
            )}
          </button>
        </div>

        <WorkspacePicker
          workspaces={workspaces}
          value={workspace}
          hasUnassigned={hasUnassigned}
          canCreate={canCreateWorkspace}
          canUpdate={canUpdateWorkspace}
          onSelect={onWorkspaceChange}
          onCreate={onCreateWorkspace}
          onUpdate={onUpdateWorkspace}
          onSetPath={onSetWorkspacePath}
        />

        <span className="hidden sm:contents">
          <TokenUsage workspaces={workspaces} workspace={workspace} />
        </span>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          {pendingCount > 0 && (
            <span className="hidden items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold text-amber-200 sm:inline-flex">
              <Icon name="question" size={11} /> {pendingCount}
            </span>
          )}

          <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.02] px-2.5 py-1 text-[10px] font-medium text-slate-400 sm:inline-flex">
            <span className="relative flex h-1.5 w-1.5">
              {taskRunning && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              )}
              <span
                className="relative h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: taskRunning ? "#34d399" : "#64748b" }}
              />
            </span>
            {activeCount} ativo{activeCount === 1 ? "" : "s"}
          </span>

          <span
            className="flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.02] px-2 py-1 text-[10px] font-medium"
            style={{ color: connectionMeta.color }}
            title={`conexão: ${connectionMeta.label}`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {connection !== "online" && (
                <span
                  className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
                  style={{ backgroundColor: connectionMeta.color }}
                />
              )}
              <span className="relative h-1.5 w-1.5 rounded-full" style={{ backgroundColor: connectionMeta.color }} />
            </span>
            <span className="hidden sm:inline">{connectionMeta.label}</span>
          </span>

          {mode === "trace" && (
            <div className="mx-0.5 hidden items-center rounded-lg border border-white/[0.07] bg-white/[0.02] p-0.5 sm:flex">
              <button
                type="button"
                onClick={() => onViewChange("timeline")}
                className={`rounded-md p-1.5 transition ${view === "timeline" ? "bg-white/[0.09] text-slate-100" : "text-slate-500 hover:text-slate-300"}`}
                title="Timeline única"
              >
                <Icon name="timeline" size={14} />
              </button>
              <button
                type="button"
                onClick={() => onViewChange("columns")}
                className={`rounded-md p-1.5 transition ${view === "columns" ? "bg-white/[0.09] text-slate-100" : "text-slate-500 hover:text-slate-300"}`}
                title="Colunas por agente"
              >
                <Icon name="columns" size={14} />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleSound}
            className={`hidden rounded-lg p-1.5 transition hover:bg-white/5 sm:block ${soundOn ? "text-slate-200" : "text-slate-600 hover:text-slate-400"}`}
            title={soundOn ? "Desligar som das perguntas" : "Ligar som das perguntas"}
          >
            <Icon name={soundOn ? "sound" : "mute"} size={15} />
          </button>

          {auth?.host && (
            <button
              type="button"
              onClick={onOpenAccess}
              className="relative rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
              title="Acessos remotos"
            >
              <Icon name="users" size={15} />
              {pendingAccessCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-amber-400 px-0.5 text-[9px] font-bold text-amber-950">
                  {pendingAccessCount}
                </span>
              )}
            </button>
          )}

          {auth?.mode === "remote" && auth.user && (
            <span
              className="hidden items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium sm:inline-flex"
              style={{
                color: PERMISSION_META[auth.permission].color,
                borderColor: `${PERMISSION_META[auth.permission].color}44`,
                backgroundColor: `${PERMISSION_META[auth.permission].color}14`,
              }}
              title={`${auth.user.display_name} · ${PERMISSION_META[auth.permission].label}`}
            >
              <Icon name="shield" size={11} />
              {PERMISSION_META[auth.permission].short}
            </span>
          )}

          {auth?.mode === "remote" && (
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
              title="Sair deste dispositivo"
            >
              <Icon name="logout" size={15} />
            </button>
          )}

          {mode === "trace" && (
            <button
              type="button"
              onClick={onToggleDecisions}
              className={`hidden rounded-lg p-1.5 transition hover:bg-white/5 sm:block ${decisionsOpen ? "text-slate-200" : "text-slate-600 hover:text-slate-400"}`}
              title="Painel de decisões"
            >
              <Icon name="panel" size={15} />
            </button>
          )}

          {mode === "trace" && (
            <button
              type="button"
              onClick={onExport}
              className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 sm:block"
              title="Exportar para Markdown"
            >
              <Icon name="download" size={15} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
