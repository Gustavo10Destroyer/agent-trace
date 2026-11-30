import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Agent, EventKind, QuotaSettings, TraceEvent } from "./types";
import { useTrace } from "./hooks/useTrace";
import { api, downloadExport } from "./lib/api";
import { KIND_META } from "./lib/meta";
import { dayLabel, relativeTime } from "./lib/time";
import { AgentSidebar } from "./components/AgentSidebar";
import { AccessPanel } from "./components/AccessPanel";
import { ColumnsView } from "./components/ColumnsView";
import { DecisionsPanel } from "./components/DecisionsPanel";
import { Filters } from "./components/Filters";
import { Header } from "./components/Header";
import { Icon } from "./components/Icon";
import { JoinPage } from "./components/JoinPage";
import { KanbanView } from "./components/KanbanView";
import { QuestionBanner } from "./components/QuestionBanner";
import { QuotaBanner } from "./components/QuotaBanner";
import { QuotaProbeWidget } from "./components/QuotaProbeWidget";
import { QuotaSettingsPanel } from "./components/QuotaSettingsPanel";
import { ArchiveView } from "./components/ArchiveView";
import { TimelinePane } from "./components/Timeline";
import { NO_WORKSPACE } from "./components/WorkspacePicker";

function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function beep(audio: AudioContext | null): void {
  if (!audio) return;
  const context = audio;
  void context.resume();
  const start = context.currentTime;
  for (const [index, frequency] of [880, 1174.66].entries()) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    const at = start + index * 0.14;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.14, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.34);
  }
}

export default function App() {
  const trace = useTrace();
  const now = useNow(15_000);
  const canAnswer = trace.can("question:answer");
  const canPin = trace.can("event:pin");
  const canRename = trace.can("agent:rename");
  const canExport = trace.can("export");

  const [mode, setMode] = useState<"trace" | "boards" | "archive">(
    () => (localStorage.getItem("agent-trace-mode") as "trace" | "boards" | "archive") ?? "trace",
  );
  const [view, setView] = useState<"timeline" | "columns">(
    () => (localStorage.getItem("agent-trace-view") as "timeline" | "columns") ?? "timeline",
  );
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<string | null>(
    () => localStorage.getItem("agent-trace-workspace") || null,
  );
  const [search, setSearch] = useState("");
  const [selectedKinds, setSelectedKinds] = useState<EventKind[]>([]);
  const [decisionsOnly, setDecisionsOnly] = useState(false);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("agent-trace-sound") === "1");
  const [decisionsOpen, setDecisionsOpen] = useState(() => window.innerWidth >= 1280);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [focusEventId, setFocusEventId] = useState<number | null>(null);
  const [historyEvents, setHistoryEvents] = useState<TraceEvent[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [accessOpen, setAccessOpen] = useState(false);
  const [quotaPanelOpen, setQuotaPanelOpen] = useState(false);
  const [quotaSettings, setQuotaSettings] = useState<QuotaSettings | null>(null);
  const [quotaRunning, setQuotaRunning] = useState(false);
  const [quotaCycling, setQuotaCycling] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const canControlQuota = trace.auth?.mode === "local";

  const audioRef = useRef<AudioContext | null>(null);
  const seenQuestionsRef = useRef<Set<string>>(new Set());
  const questionsReadyRef = useRef(false);

  // Ao estreitar a janela, fecha o painel de decisões para não cobrir a página.
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1280) setDecisionsOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const agentsById = useMemo(
    () => new Map(trace.agents.map((agent) => [agent.id, agent])),
    [trace.agents],
  );

  const workspaces = trace.workspaces ?? [];

  const hasUnassigned = useMemo(
    () => trace.sessions.some((session) => !session.project) || trace.boards.some((board) => !board.project),
    [trace.sessions, trace.boards],
  );

  const archiveCount = useMemo(() => {
    if (!workspace) return trace.archive.length;
    if (workspace === NO_WORKSPACE) return trace.archive.filter((item) => !item.workspace).length;
    const needle = workspace.toLowerCase();
    return trace.archive.filter((item) => item.workspace?.toLowerCase() === needle).length;
  }, [trace.archive, workspace]);

  const loadQuotaSettings = useCallback(async () => {
    if (!canControlQuota) return;
    try {
      const data = await api<{ settings: QuotaSettings; running: boolean }>("/api/quota/settings");
      setQuotaSettings(data.settings);
      setQuotaRunning(data.running);
      setQuotaError(null);
    } catch (error) {
      setQuotaError(error instanceof Error ? error.message : "não consegui ler a configuração de cota");
    }
  }, [canControlQuota]);

  useEffect(() => {
    void loadQuotaSettings();
  }, [loadQuotaSettings]);

  const saveQuotaSettings = useCallback(async (patch: Partial<QuotaSettings>) => {
    const data = await api<{ settings: QuotaSettings; running: boolean }>("/api/quota/settings", {
      method: "POST",
      body: JSON.stringify(patch),
    });
    setQuotaSettings(data.settings);
    setQuotaRunning(data.running);
    setQuotaError(null);
  }, []);

  const dryRunQuota = useCallback(async () => {
    const data = await api<{
      ip: string;
      probe: { available: boolean; message: string };
    }>("/api/quota/cycle", {
      method: "POST",
      body: JSON.stringify({ dry_run: true }),
    });
    return {
      ip: data.ip,
      available: data.probe.available,
      message: data.probe.message || (data.probe.available ? "cota disponível" : "sem cota"),
    };
  }, []);

  const runQuotaCycle = useCallback(async () => {
    setQuotaError(null);
    setQuotaCycling(true);
    setQuotaRunning(true);
    try {
      await api("/api/quota/cycle", {
        method: "POST",
        body: JSON.stringify({}),
      });
    } catch (error) {
      setQuotaCycling(false);
      setQuotaRunning(false);
      throw error;
    }
  }, []);

  const openQuotaSettings = useCallback(() => {
    setQuotaPanelOpen(true);
    void loadQuotaSettings();
  }, [loadQuotaSettings]);

  const quotaPhase = trace.quota.find((item) => item.scope === "free")?.phase ?? null;
  useEffect(() => {
    if (quotaPhase && ["probing", "reconnecting", "resuming"].includes(quotaPhase)) return;
    setQuotaCycling(false);
    setQuotaRunning(false);
  }, [quotaPhase]);

  // Drop a stored workspace that no longer exists.
  useEffect(() => {
    if (!workspace || workspace === NO_WORKSPACE) return;
    if (!workspaces.some((item) => item.name.toLowerCase() === workspace.toLowerCase())) {
      setWorkspace(null);
      localStorage.removeItem("agent-trace-workspace");
    }
  }, [workspace, workspaces]);

  const scopedSessions = useMemo(() => {
    if (!workspace) return trace.sessions;
    if (workspace === NO_WORKSPACE) return trace.sessions.filter((session) => !session.project);
    const needle = workspace.toLowerCase();
    return trace.sessions.filter((session) => session.project?.toLowerCase() === needle);
  }, [trace.sessions, workspace]);

  const scopedSessionIds = useMemo(
    () => new Set(scopedSessions.map((session) => session.id)),
    [scopedSessions],
  );

  const scopeAgents = useMemo(() => {
    if (!workspace) return trace.agents;
    const ids = new Set(scopedSessions.map((session) => session.agent_id));
    return trace.agents.filter((agent) => ids.has(agent.id));
  }, [trace.agents, scopedSessions, workspace]);

  const visibleAgents = useMemo(
    () =>
      (selectedAgentIds.length > 0
        ? scopeAgents.filter((agent) => selectedAgentIds.includes(agent.id))
        : scopeAgents),
    [scopeAgents, selectedAgentIds],
  );

  const scopedQuestions = useMemo(
    () => (workspace ? trace.questions.filter((question) => scopedSessionIds.has(question.session_id)) : trace.questions),
    [trace.questions, scopedSessionIds, workspace],
  );

  const allEvents = useMemo(() => {
    if (historyEvents.length === 0) return trace.events;
    const map = new Map<number, TraceEvent>();
    for (const event of historyEvents) map.set(event.id, event);
    for (const event of trace.events) map.set(event.id, event);
    return [...map.values()].sort((a, b) => a.id - b.id);
  }, [trace.events, historyEvents]);

  const scopedEvents = useMemo(
    () => (workspace ? allEvents.filter((event) => scopedSessionIds.has(event.session_id)) : allEvents),
    [allEvents, scopedSessionIds, workspace],
  );

  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scopedEvents.filter((event) => {
      if (selectedAgentIds.length > 0 && !selectedAgentIds.includes(event.agent_id)) return false;
      if (selectedSessionId && event.session_id !== selectedSessionId) return false;
      if (decisionsOnly) {
        if (event.kind !== "decisao" && event.kind !== "conclusao") return false;
      } else if (selectedKinds.length > 0 && !selectedKinds.includes(event.kind)) {
        return false;
      }
      if (term) {
        const agent = agentsById.get(event.agent_id);
        const haystack = `${event.text} ${event.tags.join(" ")} ${KIND_META[event.kind].label} ${agent?.name ?? ""}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [scopedEvents, selectedAgentIds, selectedSessionId, decisionsOnly, selectedKinds, search, agentsById]);

  const filtered = Boolean(
    search.trim() || selectedKinds.length > 0 || decisionsOnly || selectedSessionId || selectedAgentIds.length > 0,
  );

  const activeCount = visibleAgents.filter(
    (agent) => agent.status === "working" || agent.status === "waiting",
  ).length;

  const selectedSession = selectedSessionId
    ? trace.sessions.find((session) => session.id === selectedSessionId)
    : null;

  const selectedSessionLabel = selectedSession
    ? `${selectedSession.title || "sessão"} · ${dayLabel(selectedSession.started_at)}`
    : null;

  const changeWorkspace = useCallback((next: string | null) => {
    setWorkspace(next);
    if (next) localStorage.setItem("agent-trace-workspace", next);
    else localStorage.removeItem("agent-trace-workspace");
    setSelectedAgentIds([]);
    setSelectedSessionId(null);
    setHistoryEvents([]);
  }, []);

  const onToggleAgent = useCallback((agentId: string) => {
    setSelectedAgentIds((current) =>
      current.includes(agentId) ? current.filter((id) => id !== agentId) : [...current, agentId],
    );
  }, []);

  const onToggleKind = useCallback((kind: EventKind) => {
    setSelectedKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  }, []);

  const onPin = useCallback(
    (eventId: number, pinned: boolean) => {
      if (!trace.can("event:pin")) {
        setNotice("Seu acesso não permite fixar eventos.");
        return;
      }
      trace.pin(eventId, pinned);
    },
    [trace],
  );

  const onJumpTo = useCallback((eventId: number) => {
    setMode("trace");
    setView("timeline");
    setFocusEventId(eventId);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundOn((current) => {
      const next = !current;
      localStorage.setItem("agent-trace-sound", next ? "1" : "0");
      if (next) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx && !audioRef.current) audioRef.current = new Ctx();
        void audioRef.current?.resume();
        beep(audioRef.current);
      }
      return next;
    });
  }, []);

  const changeView = useCallback((next: "timeline" | "columns") => {
    setView(next);
    localStorage.setItem("agent-trace-view", next);
  }, []);

  const changeMode = useCallback((next: "trace" | "boards" | "archive") => {
    setMode(next);
    localStorage.setItem("agent-trace-mode", next);
  }, []);

  const onExport = useCallback(() => {
    if (!trace.can("export")) {
      setNotice("Seu acesso não permite exportar.");
      return;
    }
    void downloadExport({ sessionId: selectedSessionId, agentIds: selectedAgentIds })
      .then(() => setNotice("Exportado para Markdown."))
      .catch((error: unknown) => setNotice(error instanceof Error ? error.message : "falha ao exportar"));
  }, [selectedSessionId, selectedAgentIds, trace]);

  const renameAgent = useCallback(
    (agentId: string, patch: { name?: string; color?: string; avatar?: string | null }) => {
      if (!trace.can("agent:rename")) {
        setNotice("Seu acesso não permite renomear agentes.");
        return;
      }
      trace.renameAgent(agentId, patch);
    },
    [trace],
  );

  // Load the full history when a session is selected.
  useEffect(() => {
    if (!selectedSessionId) {
      setHistoryEvents([]);
      return;
    }
    let cancelled = false;
    void api<{ events: TraceEvent[] }>(`/api/events?session_id=${encodeURIComponent(selectedSessionId)}&limit=5000`)
      .then((data) => {
        if (!cancelled) setHistoryEvents(data.events);
      })
      .catch(() => {
        if (!cancelled) setHistoryEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId]);

  // Pending questions: update the tab title and beep for new arrivals.
  useEffect(() => {
    document.title = scopedQuestions.length > 0 ? `(${scopedQuestions.length}) Agent Trace` : "Agent Trace";
    for (const question of scopedQuestions) {
      if (!seenQuestionsRef.current.has(question.id)) {
        seenQuestionsRef.current.add(question.id);
        if (questionsReadyRef.current && soundOn) {
          const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (Ctx && !audioRef.current) audioRef.current = new Ctx();
          beep(audioRef.current);
        }
      }
    }
    questionsReadyRef.current = true;
  }, [scopedQuestions, soundOn]);

  useEffect(() => {
    if (!trace.resolvedQuestion) return;
    const timer = setTimeout(trace.clearResolved, 6000);
    return () => clearTimeout(timer);
  }, [trace.resolvedQuestion, trace.clearResolved]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (trace.authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#070b12] text-slate-500">
        <span className="inline-flex items-center gap-2 text-xs">
          <Icon name="refresh" size={14} className="animate-spin" /> conectando…
        </span>
      </div>
    );
  }

  if (!trace.auth?.authenticated) {
    return <JoinPage onJoin={trace.join} onCheck={trace.checkJoin} onApproved={trace.refreshAuth} />;
  }

  return (
    <div className="relative flex h-dvh overflow-hidden bg-[#070b12] text-slate-200">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(1200px_500px_at_20%_-10%,rgba(59,130,246,0.07),transparent),radial-gradient(900px_400px_at_100%_0%,rgba(139,92,246,0.05),transparent)]" />

      <AgentSidebar
        agents={scopeAgents}
        sessions={scopedSessions}
        questions={scopedQuestions}
        selectedAgentIds={selectedAgentIds}
        onToggleAgent={onToggleAgent}
        onClearAgents={() => setSelectedAgentIds([])}
        selectedSessionId={selectedSessionId}
        onSelectSession={(sessionId) => {
          setSelectedSessionId(sessionId);
          setHistoryEvents([]);
        }}
        onRename={renameAgent}
        canRename={canRename}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        mode={mode}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          workspaces={workspaces}
          workspace={workspace}
          hasUnassigned={hasUnassigned}
          onWorkspaceChange={changeWorkspace}
          onCreateWorkspace={trace.createWorkspace}
          canCreateWorkspace={trace.can("workspace:create")}
          onUpdateWorkspace={trace.updateWorkspace}
          onSetWorkspacePath={trace.setWorkspacePath}
          canUpdateWorkspace={trace.can("workspace:update")}
          connection={trace.connection}
          activeCount={activeCount}
          mode={mode}
          onModeChange={changeMode}
          archiveCount={archiveCount}
          view={view}
          onViewChange={changeView}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          decisionsOpen={decisionsOpen}
          onToggleDecisions={() => setDecisionsOpen((value) => !value)}
          onExport={onExport}
          onOpenAgents={() => setSidebarOpen(true)}
          pendingCount={scopedQuestions.length}
          taskRunning={activeCount > 0}
          auth={trace.auth}
          pendingAccessCount={trace.access.pending.length}
          onOpenAccess={() => {
            setAccessOpen(true);
            void trace.loadAccess();
          }}
          onLogout={() => void trace.logout()}
        />

        <QuotaBanner
          quota={trace.quota}
          now={now}
          canCycle={canControlQuota && quotaSettings?.router_configured === true}
          cycling={quotaCycling}
          onCycle={() => {
            void runQuotaCycle().catch((error) => {
              setQuotaError(error instanceof Error ? error.message : "falha ao iniciar o ciclo");
              setNotice(error instanceof Error ? error.message : "falha ao iniciar o ciclo");
            });
          }}
          onOpenSettings={canControlQuota ? openQuotaSettings : undefined}
        />

        <QuestionBanner
          questions={scopedQuestions}
          agentsById={agentsById}
          onAnswer={trace.answer}
          canAnswer={canAnswer}
          now={now}
          resolved={trace.resolvedQuestion}
          onDismissResolved={trace.clearResolved}
        />

        {mode === "trace" ? (
          <>
            <Filters
              search={search}
              onSearch={setSearch}
              selectedKinds={selectedKinds}
              onToggleKind={onToggleKind}
              onClearKinds={() => setSelectedKinds([])}
              decisionsOnly={decisionsOnly}
              onToggleDecisionsOnly={() => setDecisionsOnly((value) => !value)}
              sessionLabel={selectedSessionLabel}
              onClearSession={() => setSelectedSessionId(null)}
              count={filteredEvents.length}
              view={view}
              onViewChange={changeView}
            />

            <div className="flex min-h-0 flex-1">
              <main className="min-w-0 flex-1">
                {view === "timeline" ? (
                  <TimelinePane
                    events={filteredEvents}
                    agentsById={agentsById}
                    onPin={canPin ? onPin : undefined}
                    filtered={filtered}
                    focusEventId={focusEventId}
                  />
                ) : (
                  <ColumnsView
                    events={filteredEvents}
                    agents={visibleAgents}
                    agentsById={agentsById}
                    onPin={canPin ? onPin : undefined}
                  />
                )}
              </main>

              <DecisionsPanel
                events={filteredEvents}
                agentsById={agentsById}
                open={decisionsOpen}
                onClose={() => setDecisionsOpen(false)}
                onJumpTo={onJumpTo}
              />
            </div>
          </>
        ) : mode === "boards" ? (
          <main className="min-h-0 flex-1">
            <KanbanView
              trace={trace}
              agentsById={agentsById}
              workspace={workspace}
              onNotice={setNotice}
            />
          </main>
        ) : (
          <main className="min-h-0 flex-1">
            <ArchiveView trace={trace} workspace={workspace} onNotice={setNotice} />
          </main>
        )}
      </div>

      {quotaPanelOpen && canControlQuota && (
        <QuotaSettingsPanel
          settings={quotaSettings}
          running={quotaRunning || quotaCycling}
          canControl={canControlQuota}
          error={quotaError}
          onClose={() => setQuotaPanelOpen(false)}
          onSave={saveQuotaSettings}
          onDryRun={dryRunQuota}
          onCycle={runQuotaCycle}
        />
      )}

      {accessOpen && trace.auth?.host && (
        <AccessPanel
          access={trace.access}
          onClose={() => setAccessOpen(false)}
          onRefresh={trace.loadAccess}
          onApprove={trace.approveAccess}
          onReject={trace.rejectAccess}
          onSetPermission={trace.setAccessPermission}
          onRevoke={trace.revokeAccess}
        />
      )}

      {canControlQuota && (
        <QuotaProbeWidget
          offsetForPanel={mode === "trace" && decisionsOpen}
          onOpenSettings={openQuotaSettings}
        />
      )}

      {notice && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-white/10 bg-slate-900/95 px-3 py-2 text-xs text-slate-200 shadow-xl backdrop-blur">
          {notice}
        </div>
      )}

      <span className="sr-only">
        {trace.agents.length} agentes · {filteredEvents.length} eventos · {scopedQuestions.length} perguntas pendentes ·{" "}
        {relativeTime(now)}
      </span>
    </div>
  );
}
