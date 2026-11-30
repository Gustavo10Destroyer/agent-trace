import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import type { Agent, BoardData, BoardSummary, Card } from "../types";
import type { TraceApi } from "../hooks/useTrace";
import { CardCursorLayer } from "../lib/cardCursor";
import { planCursor } from "../lib/cursorPlan";
import { TokenUsage } from "./TokenUsage";
import { cardsOfList, labelColor, previewText, selectorForCard, sortLists } from "../lib/kanban";
import { relativeTime } from "../lib/time";
import { Avatar } from "./Bits";
import { BoardDialog } from "./BoardDialog";
import { CardDialog } from "./CardDialog";
import { Icon } from "./Icon";
import { NO_WORKSPACE } from "./WorkspacePicker";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function glow(node: HTMLElement, color: string): void {
  gsap.fromTo(
    node,
    { boxShadow: `0 0 0 2px ${color}cc, 0 0 28px ${color}55` },
    {
      boxShadow: `0 0 0 0 ${color}00, 0 0 0 ${color}00`,
      duration: 1.15,
      ease: "power2.out",
      clearProps: "boxShadow",
    },
  );
}

/** The virtual cursor "presses" the real done control, so it reacts too. */
function pulseDone(button: HTMLElement): void {
  const previousTransition = button.style.transition;
  button.style.transition = "none";
  gsap.fromTo(
    button,
    { scale: 1 },
    {
      scale: 1.4,
      duration: 0.12,
      yoyo: true,
      repeat: 1,
      ease: "power2.inOut",
      clearProps: "transform",
      onComplete: () => {
        button.style.transition = previousTransition;
      },
    },
  );
  gsap.fromTo(
    button,
    { boxShadow: "0 0 0 0 rgba(52,211,153,0.65)" },
    { boxShadow: "0 0 0 12px rgba(52,211,153,0)", duration: 0.5, ease: "power2.out", clearProps: "boxShadow" },
  );
}

interface CardSnapshot {
  list_id: string;
  position: number;
  done: boolean;
  updated_at: number;
  rect: DOMRect;
}

function dropIndex(container: HTMLElement, draggingId: string | null, clientY: number): number {
  const cards = [...container.querySelectorAll<HTMLElement>("[data-card-id]")].filter(
    (node) => node.dataset.cardId !== draggingId,
  );
  for (const [index, node] of cards.entries()) {
    const rect = node.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) return index;
  }
  return cards.length;
}

interface BoardChip {
  key: number;
  agent: Agent;
  verb: string;
}

export function KanbanView({
  trace,
  agentsById,
  workspace,
  onNotice,
}: {
  trace: TraceApi;
  agentsById: Map<string, Agent>;
  workspace: string | null;
  onNotice: (message: string) => void;
}) {
  const [selectedId, setSelectedIdState] = useState<string | null>(() =>
    typeof window === "undefined" ? null : window.localStorage.getItem("agent-trace-board"),
  );

  const boards = useMemo(() => {
    if (!workspace) return trace.boards;
    if (workspace === NO_WORKSPACE) return trace.boards.filter((board) => !board.project);
    const needle = workspace.toLowerCase();
    return trace.boards.filter((board) => board.project?.toLowerCase() === needle);
  }, [trace.boards, workspace]);

  const boardProject = workspace === NO_WORKSPACE ? null : workspace;
  const [boardDialog, setBoardDialog] = useState<{ mode: "create" } | { mode: "edit"; board: BoardSummary } | null>(
    null,
  );
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [addingList, setAddingList] = useState(false);
  const [listTitle, setListTitle] = useState("");
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListTitle, setEditingListTitle] = useState("");
  const [composerListId, setComposerListId] = useState<string | null>(null);
  const [composerTitle, setComposerTitle] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ listId: string; index: number } | null>(null);
  const [chip, setChip] = useState<BoardChip | null>(null);
  const [busy, setBusy] = useState(false);

  const boardRef = useRef<HTMLDivElement>(null);
  const cursorEngineRef = useRef<CardCursorLayer | null>(null);
  const cursorKeyRef = useRef(0);
  const chipRef = useRef<HTMLDivElement>(null);
  const previousCards = useRef<Map<string, CardSnapshot>>(new Map());
  const hiddenCards = useRef<Set<string>>(new Set());
  const previousLists = useRef<Set<string>>(new Set());
  const previousBoardId = useRef<string | null>(null);
  const initialized = useRef(false);

  const setSelectedId = useCallback((boardId: string | null) => {
    setSelectedIdState(boardId);
    if (boardId) window.localStorage.setItem("agent-trace-board", boardId);
    else window.localStorage.removeItem("agent-trace-board");
  }, []);

  // Keep the selection valid as boards are created/deleted or the workspace changes.
  useEffect(() => {
    // Before the first snapshot the list is empty for a moment; dropping the
    // stored board here made the panel silently jump to the newest board.
    if (!trace.ready) return;
    if (boards.length === 0) {
      if (selectedId) setSelectedIdState(null);
      return;
    }
    if (!selectedId) {
      // Prefer the remembered board when it still exists in this workspace.
      const stored = typeof window === "undefined" ? null : window.localStorage.getItem("agent-trace-board");
      const remembered = stored ? boards.find((board) => board.id === stored) : null;
      setSelectedIdState((remembered ?? boards[0])!.id);
      return;
    }
    if (!boards.some((board) => board.id === selectedId)) {
      setSelectedIdState(boards[0]!.id);
    }
  }, [boards, selectedId, trace.ready]);

  // Fetch the full board the first time it is opened; WS updates keep it fresh.
  useEffect(() => {
    if (!selectedId || trace.boardData[selectedId]) return;
    void trace.loadBoard(selectedId).catch((error: unknown) => {
      onNotice(error instanceof Error ? error.message : "falha ao carregar quadro");
    });
  }, [selectedId, trace.boardData, trace.loadBoard, onNotice]);

  const data: BoardData | null = selectedId ? (trace.boardData[selectedId] ?? null) : null;
  const lists = useMemo(() => (data ? sortLists(data.lists) : []), [data]);
  const cardsById = useMemo(() => new Map((data?.cards ?? []).map((card) => [card.id, card])), [data]);
  const editingCard = editingCardId ? (cardsById.get(editingCardId) ?? null) : null;
  const selectedBoard = selectedId ? (boards.find((board) => board.id === selectedId) ?? null) : null;

  const canCreateBoard = trace.can("board:create");
  const canUpdateBoard = trace.can("board:update");
  const canArchive = trace.can("archive:write");
  // Permanent deletion is the host's call, never an agent or remote visitor.
  const isHost = Boolean(trace.auth?.host);
  const canDeleteBoard = trace.can("board:delete") && isHost;
  const canCreateCard = trace.can("card:create");
  const canMoveCard = trace.can("card:move");
  const canUpdateCard = trace.can("card:update");
  const canDeleteCard = trace.can("card:delete") && isHost;
  const canCreateList = trace.can("list:create");
  const canUpdateList = trace.can("list:update");
  const canDeleteList = trace.can("list:delete") && isHost;

  // --------------------------------------------------------------- animations

  // A callback ref keeps the engine alive even when the board data (and this
  // layer) only renders after the first snapshot arrives.
  const attachCursorLayer = useCallback((node: HTMLDivElement | null) => {
    cursorEngineRef.current?.destroy();
    cursorEngineRef.current = node ? new CardCursorLayer(node) : null;
  }, []);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board || !data) return;
    const reduce = prefersReducedMotion();
    const boardChanged = previousBoardId.current !== data.board.id;
    previousBoardId.current = data.board.id;

    const nodes = board.querySelectorAll<HTMLElement>("[data-card-id]");
    const current = new Map<string, CardSnapshot>();
    for (const node of nodes) {
      const id = node.dataset.cardId;
      const card = id ? cardsById.get(id) : null;
      if (!id || !card) continue;
      gsap.killTweensOf(node);
      // A card being carried by the virtual cursor must stay hidden, even if
      // an unrelated render re-runs this effect mid-flight.
      gsap.set(node, {
        clearProps: hiddenCards.current.has(id) ? "transform" : "transform,opacity,visibility",
      });
      current.set(id, {
        list_id: card.list_id,
        position: card.position,
        done: card.done,
        updated_at: card.updated_at,
        rect: node.getBoundingClientRect(),
      });
    }

    if (boardChanged || !initialized.current) {
      initialized.current = true;
      previousCards.current = current;
      previousLists.current = new Set(data.lists.map((list) => list.id));
      if (!reduce && boardChanged) {
        gsap.fromTo(board, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.32, ease: "power2.out" });
      }
      return;
    }

    const engine = cursorEngineRef.current;

    const viewport = { width: window.innerWidth, height: window.innerHeight };

    if (!reduce) {
      for (const [id, next] of current) {
        const previous = previousCards.current.get(id);
        const card = cardsById.get(id);
        const node = board.querySelector<HTMLElement>(selectorForCard(id));
        if (!node || !card) continue;

        if (!previous) {
          gsap.from(node, { autoAlpha: 0, y: -14, scale: 0.96, duration: 0.45, ease: "back.out(1.6)" });
          const agent = card.created_by ? agentsById.get(card.created_by) : null;
          if (agent) glow(node, agent.color);
          continue;
        }

        const moved = previous.list_id !== next.list_id || previous.position !== next.position;
        const completed = !previous.done && next.done;
        const rectMoved =
          Math.abs(previous.rect.left - next.rect.left) > 1 || Math.abs(previous.rect.top - next.rect.top) > 1;
        // Only the card the agent wrote to has a new `updated_at`. The others
        // merely shift because a card entered or left their list, so they must
        // not spawn a cursor of their own.
        const explicit = previous.updated_at !== next.updated_at || previous.list_id !== next.list_id;
        // The human editing through the panel sends no agent identity, so only
        // real agent writes (with `updated_by`) replay as a virtual cursor.
        const agent = card.updated_by ? agentsById.get(card.updated_by) : null;
        // Cards deep inside long lists are often out of view. The cursor then
        // lands on the visible header of the destination list instead of being
        // silently dropped (the toast alone is not enough feedback).
        const plan =
          explicit && (moved || completed) && agent && engine
            ? planCursor({
                from: previous.rect,
                to: next.rect,
                toList:
                  board.querySelector<HTMLElement>(`[data-list-id="${card.list_id}"]`)?.getBoundingClientRect() ?? null,
                viewport,
              })
            : null;
        const animateCursor = !!plan && !!agent && !!engine;
        // Dragging only makes sense when the old spot is on screen too.
        const drag = animateCursor && moved && plan.canDrag;
        const anchorTitle = plan?.anchorAtList
          ? (data.lists.find((list) => list.id === card.list_id)?.title ?? null)
          : null;

        // Cards that only shift because another one moved still glide instead
        // of teleporting. The animated card is handled by the cursor instead.
        if (rectMoved && !drag) {
          const dx = previous.rect.left - next.rect.left;
          const dy = previous.rect.top - next.rect.top;
          gsap.fromTo(
            node,
            { x: dx, y: dy },
            { x: 0, y: 0, duration: 0.45, ease: "power3.out", clearProps: "transform" },
          );
        }

        // The virtual cursor replays the agent's edit: it enters the page,
        // grabs the card where it was and drops it in the new list, clicking
        // the done control (and firing confetti) when the card completes.
        if (animateCursor && plan && agent && engine) {
          const doneButton = board.querySelector<HTMLElement>(`${selectorForCard(id)} [data-done-toggle]`);
          // Hide the real card right away: the ghost holds its old spot while
          // the cursor enters, so the card never "teleports" to the new list
          // before the animation reaches it.
          if (drag) {
            hiddenCards.current.add(id);
            gsap.set(node, { autoAlpha: 0 });
          }
          engine.play({
            key: ++cursorKeyRef.current,
            cardId: id,
            agent,
            from: previous.rect,
            to: plan.to,
            source: drag ? node : null,
            drag,
            complete: completed,
            toLabel: anchorTitle,
            doneRect: plan.anchorAtList ? null : (doneButton?.getBoundingClientRect() ?? null),
            onArrive: plan.anchorAtList
              ? () => {
                  const listNode = board.querySelector<HTMLElement>(`[data-list-id="${card.list_id}"]`);
                  if (listNode) glow(listNode, agent.color);
                }
              : undefined,
            onDrop: () => {
              hiddenCards.current.delete(id);
              gsap.fromTo(
                node,
                { autoAlpha: 0, scale: 0.97 },
                {
                  autoAlpha: 1,
                  scale: 1,
                  duration: 0.24,
                  ease: "back.out(1.4)",
                  clearProps: "opacity,visibility,transform",
                },
              );
              glow(node, agent.color);
            },
            onRestore: () => {
              hiddenCards.current.delete(id);
              gsap.set(node, { clearProps: "opacity,visibility,transform" });
            },
            onDoneClick: doneButton ? () => pulseDone(doneButton) : undefined,
          });
        }
      }

      for (const list of data.lists) {
        if (previousLists.current.has(list.id)) continue;
        const node = board.querySelector<HTMLElement>(`[data-list-id="${list.id}"]`);
        if (node) {
          gsap.from(node, { autoAlpha: 0, x: 24, duration: 0.35, ease: "power2.out" });
        }
      }
    }

    previousCards.current = current;
    previousLists.current = new Set(data.lists.map((list) => list.id));
  }, [data, cardsById, agentsById]);

  // Activity chip: shows who changed what, with the agent's colour.
  useEffect(() => {
    const activity = trace.boardActivity;
    if (!activity || activity.board_id !== selectedId || !activity.agent_id) return;
    const agent = agentsById.get(activity.agent_id);
    if (!agent) return;
    const verb =
      activity.type === "card_created"
        ? "criou um card"
        : activity.type === "card_updated"
          ? "moveu ou atualizou um card"
          : "mexeu no quadro";
    setChip({ key: activity.id, agent, verb });
  }, [trace.boardActivity, selectedId, agentsById]);

  useLayoutEffect(() => {
    const element = chipRef.current;
    if (!chip || !element) return;
    const reduce = prefersReducedMotion();
    gsap.killTweensOf(element);
    if (!reduce) {
      gsap.fromTo(
        element,
        { autoAlpha: 0, y: 14, scale: 0.96 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.5)" },
      );
    }
    const timer = window.setTimeout(() => {
      if (reduce) {
        setChip((current) => (current?.key === chip.key ? null : current));
        return;
      }
      gsap.to(element, {
        autoAlpha: 0,
        y: 8,
        duration: 0.28,
        ease: "power2.in",
        onComplete: () => setChip((current) => (current?.key === chip.key ? null : current)),
      });
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [chip]);

  // A pulsing ring on the exact card that an agent touched.
  useLayoutEffect(() => {
    const activity = trace.boardActivity;
    if (!activity || activity.board_id !== selectedId || !activity.card_id || !activity.agent_id) return;
    const agent = agentsById.get(activity.agent_id);
    const node = boardRef.current?.querySelector<HTMLElement>(selectorForCard(activity.card_id));
    if (agent && node && !prefersReducedMotion()) glow(node, agent.color);
  }, [trace.boardActivity, selectedId, agentsById]);

  // ----------------------------------------------------------------- actions

  const run = useCallback(
    async (action: () => Promise<unknown>, fallback: string) => {
      setBusy(true);
      try {
        await action();
      } catch (error) {
        onNotice(error instanceof Error ? error.message : fallback);
      } finally {
        setBusy(false);
      }
    },
    [onNotice],
  );

  const createBoard = async (input: { name: string; description: string | null; lists?: string[] }) => {
    const created = await trace.createBoard({ ...input, project: boardProject });
    setSelectedId(created.board.id);
    onNotice("Quadro criado.");
  };

  const updateBoard = async (input: { name: string; description: string | null }) => {
    if (!selectedBoard) return;
    await trace.updateBoard(selectedBoard.id, { name: input.name, description: input.description });
    onNotice("Quadro atualizado.");
  };

  const deleteBoard = async () => {
    if (!selectedBoard) return;
    await trace.deleteBoard(selectedBoard.id);
    onNotice("Quadro apagado.");
  };

  const archiveBoard = async () => {
    if (!selectedBoard) return;
    if (
      !window.confirm(
        `Arquivar o quadro "${selectedBoard.name}"?\n\nEle some da lista e vai para Arquivados com listas e cards; dá para restaurar depois.`,
      )
    ) {
      return;
    }
    await run(() => trace.archiveItem("board", selectedBoard.id), "falha ao arquivar quadro");
    onNotice("Quadro arquivado. Ele está em Arquivados.");
  };

  const submitCard = async (listId: string) => {
    const title = composerTitle.trim();
    if (!title || !data) return;
    setComposerTitle("");
    await run(() => trace.createCard(listId, { title }), "falha ao criar card");
  };

  const moveCard = async (cardId: string, listId: string, index: number) => {
    if (!data) return;
    const card = data.cards.find((item) => item.id === cardId);
    if (!card) return;
    if (card.list_id === listId) {
      const currentIndex = cardsOfList(data.cards, listId).findIndex((item) => item.id === cardId);
      if (currentIndex === index) return;
    }
    await run(() => trace.updateCard(cardId, { list_id: listId, position: index }), "falha ao mover card");
  };

  const addList = async () => {
    const title = listTitle.trim();
    if (!title || !data) return;
    setListTitle("");
    setAddingList(false);
    await run(() => trace.createList(data.board.id, title), "falha ao criar lista");
  };

  const saveListTitle = async (listId: string) => {
    const title = editingListTitle.trim();
    setEditingListId(null);
    if (!title) return;
    await run(() => trace.updateList(listId, { title }), "falha ao renomear lista");
  };

  const removeList = async (listId: string, title: string) => {
    if (!window.confirm(`Apagar a lista "${title}" e todos os cards dela?`)) return;
    await run(() => trace.deleteList(listId), "falha ao apagar lista");
  };

  const archiveList = async (listId: string, title: string) => {
    if (
      !window.confirm(
        `Arquivar a lista "${title}"?\n\nEla e os cards somem do quadro e vão para Arquivados; dá para restaurar depois.`,
      )
    ) {
      return;
    }
    await run(() => trace.archiveItem("list", listId), "falha ao arquivar lista");
    onNotice("Lista arquivada. Ela está em Arquivados.");
  };

  const archiveCard = async () => {
    if (!editingCard) return;
    await trace.archiveItem("card", editingCard.id);
  };

  const openBoardDialog = () => {
    if (selectedBoard) setBoardDialog({ mode: "edit", board: selectedBoard });
  };

  // ------------------------------------------------------------------- render

  if (boards.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="relative mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-blue-500/15 via-violet-500/10 to-emerald-500/10 text-blue-300 shadow-2xl shadow-blue-500/10">
          <Icon name="board" size={26} />
          <span className="absolute inset-0 -z-10 animate-pulse rounded-2xl bg-blue-500/10 blur-xl" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-slate-200">
          {workspace ? "Nenhum quadro neste workspace" : "Nenhum quadro ainda"}
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
          {canCreateBoard
            ? "Crie um quadro para planejar com o agente. Ele pode ler, criar e mover cards pelo MCP, e tudo aparece aqui ao vivo."
            : "Nenhum quadro foi criado ainda. Peça ao host para criar um quadro e liberar seu acesso."}
        </p>
        {canCreateBoard && (
          <button
            type="button"
            onClick={() => setBoardDialog({ mode: "create" })}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-400"
          >
            <Icon name="plus" size={14} /> Criar primeiro quadro
          </button>
        )}
        {boardDialog && <BoardDialog mode="create" onClose={() => setBoardDialog(null)} onSubmit={createBoard} />}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={attachCursorLayer} aria-hidden className="pointer-events-none fixed inset-0 z-40" />

      {/* board switcher */}
      <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.05] px-3 py-2 sm:px-4">
        <div className="trace-scroll flex min-w-0 flex-1 snap-x items-center gap-1.5 overflow-x-auto">
          {boards.map((board) => (
            <button
              key={board.id}
              type="button"
              onClick={() => setSelectedId(board.id)}
              className={`flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-medium transition sm:px-2.5 sm:py-1.5 ${
                board.id === selectedId
                  ? "border-white/20 bg-white/[0.08] text-slate-100"
                  : "border-white/[0.06] bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200"
              }`}
              title={board.description ?? board.name}
            >
              <Icon name="board" size={12} />
              <span className="max-w-[9rem] truncate sm:max-w-[11rem]">{board.name}</span>
              <span className="rounded-full bg-white/[0.06] px-1.5 text-[9px] tabular-nums text-slate-400">
                {board.card_count}
              </span>
            </button>
          ))}
        </div>
        {canCreateBoard && (
          <button
            type="button"
            onClick={() => setBoardDialog({ mode: "create" })}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.06] sm:px-2.5 sm:py-1.5"
            title="Novo quadro"
            aria-label="Novo quadro"
          >
            <Icon name="plus" size={12} /> <span className="hidden sm:inline">quadro</span>
          </button>
        )}
      </div>

      {selectedBoard && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/[0.05] px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-100">
              <span className="truncate">{selectedBoard.name}</span>
              {selectedBoard.project && (
                <span className="hidden rounded-full border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-medium text-violet-300 sm:inline">
                  {selectedBoard.project}
                </span>
              )}
            </h2>
            <p className="mt-0.5 hidden line-clamp-1 text-[11px] text-slate-500 sm:block">
              {selectedBoard.description || "Sem descrição. Edite para dar contexto ao agente."}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-600 sm:hidden">
              deslize para as listas · toque num card para mover
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1.5 text-[10px] text-slate-500">
            <TokenUsage workspaces={trace.workspaces} workspace={workspace} />
            <span className="hidden rounded-full bg-white/[0.04] px-2 py-1 tabular-nums sm:inline">
              {lists.length} listas · {data?.cards.length ?? 0} cards
            </span>
            {canUpdateBoard && (
              <button
                type="button"
                onClick={openBoardDialog}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 sm:p-1.5"
                title="Editar quadro"
              >
                <Icon name="pencil" size={14} />
              </button>
            )}
            {canArchive && (
              <button
                type="button"
                onClick={() => void archiveBoard()}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-amber-200 sm:p-1.5"
                title="Arquivar quadro"
              >
                <Icon name="archive" size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      <div ref={boardRef} className="relative flex min-h-0 flex-1">
        {!data ? (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <Icon name="refresh" size={14} className="animate-spin" /> carregando quadro…
            </span>
          </div>
        ) : (
          <div className="trace-scroll flex min-h-0 flex-1 snap-x snap-mandatory items-stretch gap-3 overflow-x-auto overflow-y-hidden scroll-px-3 p-3 sm:snap-none sm:p-4">
            {lists.map((list) => {
              const cards = cardsOfList(data.cards, list.id);
              const isTarget = dropTarget?.listId === list.id;
              return (
                <section
                  key={list.id}
                  data-list-id={list.id}
                  className={`flex h-full min-h-0 w-[86vw] max-w-[320px] shrink-0 snap-start flex-col rounded-xl border bg-white/[0.015] transition-colors sm:w-[310px] sm:max-w-none ${
                    isTarget ? "border-blue-400/40 bg-blue-400/[0.04]" : "border-white/[0.06]"
                  }`}
                >
                  <header className="flex shrink-0 items-center gap-1.5 border-b border-white/[0.06] px-2.5 py-2">
                    {canUpdateList && editingListId === list.id ? (
                      <input
                        autoFocus
                        value={editingListTitle}
                        onChange={(event) => setEditingListTitle(event.target.value)}
                        onBlur={() => void saveListTitle(list.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void saveListTitle(list.id);
                          if (event.key === "Escape") setEditingListId(null);
                        }}
                        maxLength={120}
                        className="min-w-0 flex-1 rounded-md border border-blue-400/40 bg-black/30 px-2 py-1 text-[12px] font-semibold text-slate-100 outline-none"
                      />
                    ) : canUpdateList ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingListId(list.id);
                          setEditingListTitle(list.title);
                        }}
                        className="min-w-0 flex-1 truncate text-left text-[12px] font-semibold text-slate-200"
                        title="Renomear lista"
                      >
                        {list.title}
                      </button>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-200">
                        {list.title}
                      </span>
                    )}
                    <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
                      {cards.length}
                    </span>
                    {canArchive && (
                      <button
                        type="button"
                        onClick={() => void archiveList(list.id, list.title)}
                        className="rounded p-1.5 text-slate-600 transition hover:bg-white/5 hover:text-amber-200"
                        title="Arquivar lista"
                      >
                        <Icon name="archive" size={12} />
                      </button>
                    )}
                    {canDeleteList && (
                      <button
                        type="button"
                        onClick={() => void removeList(list.id, list.title)}
                        className="rounded p-1.5 text-slate-600 transition hover:bg-white/5 hover:text-red-300"
                        title="Apagar lista"
                      >
                        <Icon name="trash" size={12} />
                      </button>
                    )}
                  </header>

                  <div
                    className="trace-scroll min-h-0 flex-1 overflow-y-auto p-2"
                    onDragOver={(event) => {
                      if (!canMoveCard || !draggingId) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      const index = dropIndex(event.currentTarget, draggingId, event.clientY);
                      setDropTarget((current) =>
                        current?.listId === list.id && current.index === index ? current : { listId: list.id, index },
                      );
                    }}
                    onDragLeave={(event) => {
                      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                      setDropTarget((current) => (current?.listId === list.id ? null : current));
                    }}
                    onDrop={(event) => {
                      if (!canMoveCard) return;
                      event.preventDefault();
                      const cardId = draggingId ?? event.dataTransfer.getData("text/plain");
                      const index =
                        dropTarget?.listId === list.id
                          ? dropTarget.index
                          : dropIndex(event.currentTarget, cardId || null, event.clientY);
                      setDraggingId(null);
                      setDropTarget(null);
                      if (cardId) void moveCard(cardId, list.id, index);
                    }}
                  >
                    {cards.map((card, index) => (
                      <div key={card.id}>
                        {isTarget && dropTarget?.index === index && <DropLine />}
                        <CardTile
                          card={card}
                          agent={
                            card.created_by
                              ? (agentsById.get(card.created_by) ?? null)
                              : card.updated_by
                                ? (agentsById.get(card.updated_by) ?? null)
                                : null
                          }
                          dragging={draggingId === card.id}
                          draggable={canMoveCard}
                          onOpen={() => setEditingCardId(card.id)}
                          onToggleDone={
                            canUpdateCard
                              ? () =>
                                  void run(
                                    () => trace.updateCard(card.id, { done: !card.done }),
                                    "falha ao atualizar card",
                                  )
                              : undefined
                          }
                          onDragStart={(event) => {
                            if (!canMoveCard) return;
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", card.id);
                            setDraggingId(card.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDropTarget(null);
                          }}
                        />
                      </div>
                    ))}
                    {isTarget && dropTarget?.index === cards.length && <DropLine />}

                    {canCreateCard && composerListId === list.id ? (
                      <div className="mt-2 rounded-lg border border-blue-400/30 bg-black/25 p-2">
                        <textarea
                          autoFocus
                          value={composerTitle}
                          onChange={(event) => setComposerTitle(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              void submitCard(list.id);
                            }
                            if (event.key === "Escape") {
                              setComposerListId(null);
                              setComposerTitle("");
                            }
                          }}
                          rows={2}
                          maxLength={240}
                          placeholder="Título do card…"
                          className="w-full resize-none rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-[12px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400/50"
                        />
                        <div className="mt-1.5 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setComposerListId(null);
                              setComposerTitle("");
                            }}
                            className="rounded-md px-2 py-1 text-[10px] text-slate-500 transition hover:text-slate-300"
                          >
                            cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitCard(list.id)}
                            disabled={!composerTitle.trim()}
                            className="rounded-md bg-blue-500 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-blue-400 disabled:opacity-40"
                          >
                            adicionar
                          </button>
                        </div>
                      </div>
                    ) : canCreateCard ? (
                      <button
                        type="button"
                        onClick={() => {
                          setComposerListId(list.id);
                          setComposerTitle("");
                        }}
                        className="mt-1.5 flex w-full items-center gap-1.5 rounded-lg px-2 py-2.5 text-[11px] text-slate-500 transition hover:bg-white/[0.04] hover:text-slate-300 sm:py-1.5"
                      >
                        <Icon name="plus" size={12} /> Adicionar card
                      </button>
                    ) : null}
                  </div>
                </section>
              );
            })}

            {canCreateList && (
              <div className="flex w-[70vw] max-w-[240px] shrink-0 snap-start flex-col sm:w-[240px] sm:max-w-none">
                {addingList ? (
                  <div className="rounded-xl border border-blue-400/30 bg-black/25 p-2">
                    <input
                      autoFocus
                      value={listTitle}
                      onChange={(event) => setListTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void addList();
                        if (event.key === "Escape") {
                          setAddingList(false);
                          setListTitle("");
                        }
                      }}
                      maxLength={120}
                      placeholder="Nome da lista…"
                      className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-[12px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400/50"
                    />
                    <div className="mt-1.5 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAddingList(false);
                          setListTitle("");
                        }}
                        className="rounded-md px-2 py-1 text-[10px] text-slate-500 transition hover:text-slate-300"
                      >
                        cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void addList()}
                        disabled={!listTitle.trim()}
                        className="rounded-md bg-blue-500 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-blue-400 disabled:opacity-40"
                      >
                        criar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingList(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/10 bg-white/[0.01] px-3 py-2.5 text-[11px] text-slate-500 transition hover:border-white/20 hover:text-slate-300"
                  >
                    <Icon name="plus" size={13} /> Nova lista
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {chip && (
          <div ref={chipRef} className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2">
            <div
              className="flex items-center gap-2 rounded-full border bg-[#0b111c]/95 py-1.5 pl-1.5 pr-3 shadow-2xl shadow-black/50 backdrop-blur"
              style={{ borderColor: `${chip.agent.color}55` }}
            >
              <Avatar agent={chip.agent} size={22} />
              <span className="text-[11px] text-slate-300">
                <strong style={{ color: chip.agent.color }}>{chip.agent.name}</strong> {chip.verb}
              </span>
            </div>
          </div>
        )}
      </div>

      {boardDialog && (
        <BoardDialog
          mode={boardDialog.mode}
          board={boardDialog.mode === "edit" ? boardDialog.board : undefined}
          onClose={() => setBoardDialog(null)}
          onSubmit={boardDialog.mode === "create" ? createBoard : updateBoard}
          onDelete={boardDialog.mode === "edit" && canDeleteBoard ? deleteBoard : undefined}
        />
      )}

      {editingCard && data && (
        <CardDialog
          card={editingCard}
          lists={lists}
          agentsById={agentsById}
          onClose={() => setEditingCardId(null)}
          canEdit={canUpdateCard}
          canDelete={canDeleteCard}
          canArchive={canArchive}
          onArchive={archiveCard}
          onSave={async (patch) => {
            await trace.updateCard(editingCard.id, patch);
          }}
          onDelete={() => trace.deleteCard(editingCard.id)}
        />
      )}

      {busy && <span className="sr-only">salvando</span>}
    </div>
  );
}

function DropLine() {
  return <div className="my-1 h-0.5 rounded-full bg-blue-400/80 shadow-[0_0_10px_rgba(96,165,250,0.8)]" />;
}

function CardTile({
  card,
  agent,
  dragging,
  draggable,
  onOpen,
  onToggleDone,
  onDragStart,
  onDragEnd,
}: {
  card: Card;
  agent: Agent | null;
  dragging: boolean;
  draggable: boolean;
  onOpen: () => void;
  onToggleDone?: () => void;
  onDragStart: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  const preview = card.description ? previewText(card.description) : "";
  return (
    <article
      data-card-id={card.id}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      className={`group mb-1.5 rounded-lg border border-white/[0.07] bg-[#0c1320] p-3 shadow-sm shadow-black/20 transition hover:border-white/[0.16] hover:bg-[#0e1727] sm:p-2.5 ${
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      } ${dragging ? "opacity-40" : ""} ${card.done ? "opacity-70" : ""}`}
    >
      <div className="flex items-start gap-2">
        {onToggleDone && (
          <button
            type="button"
            data-done-toggle
            onClick={(event) => {
              event.stopPropagation();
              onToggleDone();
            }}
            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border transition sm:h-4 sm:w-4 ${
              card.done
                ? "border-emerald-400/60 bg-emerald-400/20 text-emerald-300"
                : "border-white/15 text-transparent hover:border-emerald-400/50 hover:text-emerald-300/60"
            }`}
            title={card.done ? "Marcar como pendente" : "Marcar como concluído"}
          >
            <Icon name="check" size={11} strokeWidth={2.5} />
          </button>
        )}
        <h3
          className={`min-w-0 flex-1 text-[13px] font-medium leading-snug sm:text-[12.5px] ${
            card.done ? "text-slate-400 line-through" : "text-slate-100"
          }`}
        >
          {card.title}
        </h3>
        <Icon
          name="drag"
          size={12}
          className="mt-0.5 hidden shrink-0 text-slate-700 opacity-0 transition group-hover:opacity-100 sm:block"
        />
      </div>

      {preview && <p className="mt-1.5 line-clamp-2 pl-6 text-[11px] leading-snug text-slate-500">{preview}</p>}

      {(card.labels.length > 0 || card.assignee || agent) && (
        <div className="mt-2 flex flex-wrap items-center gap-1 pl-6">
          {card.labels.map((label) => {
            const color = labelColor(label);
            return (
              <span
                key={label}
                className="rounded-full px-1.5 py-0.5 text-[9px] font-medium"
                style={{ color, backgroundColor: `${color}1a`, border: `1px solid ${color}33` }}
              >
                {label}
              </span>
            );
          })}
          {card.assignee && (
            <span className="rounded-full border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[9px] text-slate-400">
              @{card.assignee}
            </span>
          )}
          {agent && (
            <span
              className="ml-auto inline-flex items-center gap-1"
              title={`${agent.name} · ${relativeTime(card.updated_at)}`}
            >
              <Avatar agent={agent} size={16} />
            </span>
          )}
        </div>
      )}
    </article>
  );
}
