import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  authToken,
  fetchAccessStatus,
  getAuthMe,
  logoutAccess,
  refreshSession,
  requestAccess,
  type AccessStatusResult,
} from "../lib/api";
import { can as permissionAllows, type Action } from "../lib/permissions";
import type {
  AccessState,
  Agent,
  ArchiveItemType,
  ArchivedItem,
  AuthInfo,
  Board,
  BoardData,
  BoardList,
  BoardSummary,
  Card,
  ConnectionStatus,
  Permission,
  Question,
  QuotaStatus,
  RemoteUser,
  ServerMessage,
  Session,
  Snapshot,
  TraceEvent,
  WorkspaceSummary,
} from "../types";

const MAX_EVENTS = 3000;

export interface BoardActivity {
  id: number;
  type: "board_created" | "board_updated" | "list_created" | "list_updated" | "card_created" | "card_updated";
  board_id: string;
  card_id?: string;
  list_id?: string;
  agent_id: string | null;
  at: number;
}

interface TraceState {
  agents: Agent[];
  sessions: Session[];
  events: TraceEvent[];
  questions: Question[];
  projects: string[];
  workspaces: WorkspaceSummary[];
  boards: BoardSummary[];
  archive: ArchivedItem[];
  quota: QuotaStatus[];
  boardData: Record<string, BoardData>;
  lastEventId: number;
}

const EMPTY: TraceState = {
  agents: [],
  sessions: [],
  events: [],
  questions: [],
  projects: [],
  workspaces: [],
  boards: [],
  archive: [],
  quota: [],
  boardData: {},
  lastEventId: 0,
};

function mergeById<T extends { id: string | number }>(current: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return current;
  const map = new Map<string | number, T>();
  for (const item of current) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return [...map.values()];
}

function mergeEvents(current: TraceEvent[], incoming: TraceEvent[]): TraceEvent[] {
  const merged = mergeById(current, incoming);
  merged.sort((a, b) => a.id - b.id);
  return merged.length > MAX_EVENTS ? merged.slice(merged.length - MAX_EVENTS) : merged;
}

function applySnapshot(previous: TraceState, snapshot: Snapshot, replace: boolean): TraceState {
  const events = replace ? snapshot.events : mergeEvents(previous.events, snapshot.events);
  return {
    agents: replace
      ? snapshot.agents
      : mergeById(previous.agents, snapshot.agents),
    sessions: replace
      ? snapshot.sessions
      : mergeById(previous.sessions, snapshot.sessions),
    events,
    questions: replace ? snapshot.questions : mergeById(previous.questions, snapshot.questions),
    projects: snapshot.projects,
    workspaces: snapshot.workspaces,
    // The snapshot is authoritative for the board list; stale deleted boards
    // should not survive a reconnect.
    boards: snapshot.boards,
    archive: snapshot.archive ?? [],
    quota: snapshot.quota ?? [],
    boardData: previous.boardData,
    lastEventId: Math.max(previous.lastEventId, snapshot.lastEventId),
  };
}

function boardSummaryFromData(data: BoardData): BoardSummary {
  return {
    ...data.board,
    list_count: data.lists.length,
    card_count: data.cards.length,
  };
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((current) => current.id === item.id)
    ? items.map((current) => (current.id === item.id ? item : current))
    : [...items, item];
}

function applyArchiveChange(
  archive: ArchivedItem[],
  action: "archived" | "restored" | "deleted",
  item: ArchivedItem | null,
): ArchivedItem[] {
  if (!item) return archive;
  const without = archive.filter(
    (current) => !(current.type === item.type && current.id === item.id),
  );
  return action === "archived" ? [item, ...without] : without;
}

function patchBoardData(
  state: TraceState,
  boardId: string,
  update: (data: BoardData) => BoardData,
): TraceState {
  const data = state.boardData[boardId];
  if (!data) return state;
  return { ...state, boardData: { ...state.boardData, [boardId]: update(data) } };
}

export interface BoardInput {
  name: string;
  description?: string | null;
  project?: string | null;
  lists?: string[];
}

export interface WorkspaceInput {
  name: string;
  description?: string | null;
  path?: string | null;
}

export interface CardInput {
  title: string;
  description?: string | null;
  labels?: string[];
  assignee?: string | null;
  position?: number;
}

export interface CardPatch {
  title?: string;
  description?: string | null;
  labels?: string[];
  assignee?: string | null;
  done?: boolean;
  list_id?: string;
  position?: number;
}

export interface TraceApi {
  agents: Agent[];
  sessions: Session[];
  events: TraceEvent[];
  questions: Question[];
  projects: string[];
  workspaces: WorkspaceSummary[];
  boards: BoardSummary[];
  archive: ArchivedItem[];
  quota: QuotaStatus[];
  boardData: Record<string, BoardData>;
  lastEventId: number;
  connection: ConnectionStatus;
  /** True once the first snapshot has been applied, so empty lists mean "none". */
  ready: boolean;
  auth: AuthInfo | null;
  authLoading: boolean;
  access: AccessState;
  can: (action: Action) => boolean;
  refreshAuth: () => Promise<AuthInfo | null>;
  loadAccess: () => Promise<void>;
  join: (displayName: string) => Promise<{ user: RemoteUser; claimToken: string }>;
  checkJoin: (claimToken: string) => Promise<AccessStatusResult>;
  approveAccess: (userId: string, permission: Permission) => Promise<void>;
  rejectAccess: (userId: string) => Promise<void>;
  setAccessPermission: (userId: string, permission: Permission) => Promise<void>;
  revokeAccess: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
  resolvedQuestion: Question | null;
  boardActivity: BoardActivity | null;
  clearResolved: () => void;
  answer: (questionId: string, text: string) => Promise<void>;
  renameAgent: (agentId: string, patch: { name?: string; color?: string; avatar?: string | null }) => void;
  pin: (eventId: number, pinned: boolean) => void;
  createWorkspace: (input: WorkspaceInput) => Promise<WorkspaceSummary>;
  updateWorkspace: (workspaceId: string, patch: { name?: string; description?: string | null }) => Promise<WorkspaceSummary>;
  setWorkspacePath: (workspaceId: string, path: string) => Promise<WorkspaceSummary>;
  loadBoard: (boardId: string) => Promise<BoardData>;
  createBoard: (input: BoardInput) => Promise<BoardData>;
  updateBoard: (boardId: string, patch: { name?: string; description?: string | null; project?: string | null }) => Promise<Board>;
  deleteBoard: (boardId: string) => Promise<void>;
  createList: (boardId: string, title: string, position?: number) => Promise<BoardList>;
  updateList: (listId: string, patch: { title?: string; position?: number }) => Promise<BoardList>;
  deleteList: (listId: string) => Promise<void>;
  createCard: (listId: string, input: CardInput) => Promise<Card>;
  updateCard: (cardId: string, patch: CardPatch) => Promise<Card>;
  deleteCard: (cardId: string) => Promise<void>;
  archiveItem: (type: ArchiveItemType, id: string) => Promise<ArchivedItem>;
  restoreArchived: (type: ArchiveItemType, id: string) => Promise<ArchivedItem>;
  deleteArchived: (type: ArchiveItemType, id: string) => Promise<ArchivedItem>;
}

export function useTrace(): TraceApi {
  const [state, setState] = useState<TraceState>(EMPTY);
  const [connection, setConnection] = useState<ConnectionStatus>("connecting");
  const [ready, setReady] = useState(false);
  const [resolvedQuestion, setResolvedQuestion] = useState<Question | null>(null);
  const [boardActivity, setBoardActivity] = useState<BoardActivity | null>(null);
  const [auth, setAuth] = useState<AuthInfo | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [access, setAccess] = useState<AccessState>({ pending: [], users: [] });
  const activityIdRef = useRef(0);
  const socketRef = useRef<WebSocket | null>(null);
  const attemptsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bootstrappedRef = useRef(false);
  const closedRef = useRef(false);
  const lastIdRef = useRef(0);
  const authRef = useRef<AuthInfo | null>(null);
  const refreshAuthRef = useRef<(() => Promise<AuthInfo | null>) | null>(null);

  const applyAuth = useCallback((next: AuthInfo | null) => {
    authRef.current = next;
    setAuth(next);
  }, []);

  const send = useCallback((payload: unknown): boolean => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const loadAccess = useCallback(async () => {
    try {
      const data = await api<AccessState>("/api/access", undefined, { retry: false });
      setAccess(data);
    } catch {
      // A non-host gets a 403 here; the panel stays empty.
    }
  }, []);

  const refreshAuth = useCallback(async (): Promise<AuthInfo | null> => {
    try {
      let info = await getAuthMe();
      // A page reload after the one-week access token expired still has the
      // refresh cookie. Try a silent refresh before showing the join page.
      if (!info.authenticated && info.mode === "anonymous" && (await refreshSession())) {
        info = await getAuthMe();
      }
      applyAuth(info);
      if (info.host) void loadAccess();
      return info;
    } catch {
      applyAuth(null);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [applyAuth, loadAccess]);

  refreshAuthRef.current = refreshAuth;

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const connect = useCallback(() => {
    if (closedRef.current) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams();
    if (lastIdRef.current > 0) params.set("since", String(lastIdRef.current));
    if (authToken) params.set("token", authToken);
    const url = `${proto}//${window.location.host}/ws${params.toString() ? `?${params}` : ""}`;
    setConnection((current) => (current === "online" ? "online" : "connecting"));

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }
    socketRef.current = socket;

    socket.onopen = () => {
      attemptsRef.current = 0;
      setConnection("online");
    };

    socket.onmessage = (message) => {
      let payload: ServerMessage;
      try {
        payload = JSON.parse(message.data as string) as ServerMessage;
      } catch {
        return;
      }
      switch (payload.type) {
        case "snapshot": {
          const replace = !bootstrappedRef.current;
          bootstrappedRef.current = true;
          lastIdRef.current = Math.max(lastIdRef.current, payload.lastEventId);
          setState((previous) => applySnapshot(previous, payload, replace));
          setReady(true);
          break;
        }
        case "subscribed": {
          lastIdRef.current = Math.max(lastIdRef.current, payload.snapshot.lastEventId);
          setState((previous) => applySnapshot(previous, payload.snapshot, false));
          break;
        }
        case "replay": {
          lastIdRef.current = Math.max(lastIdRef.current, payload.lastEventId);
          setState((previous) => ({
            ...previous,
            events: mergeEvents(previous.events, payload.events),
            lastEventId: Math.max(previous.lastEventId, payload.lastEventId),
          }));
          break;
        }
        case "event": {
          const event = payload.event;
          lastIdRef.current = Math.max(lastIdRef.current, event.id);
          setState((previous) => ({
            ...previous,
            events: mergeEvents(previous.events, [event]),
            lastEventId: Math.max(previous.lastEventId, event.id),
          }));
          break;
        }
        case "event_updated": {
          setState((previous) => ({
            ...previous,
            events: previous.events.map((event) =>
              event.id === payload.event.id ? payload.event : event,
            ),
          }));
          break;
        }
        case "agent_update": {
          setState((previous) => ({
            ...previous,
            agents: previous.agents.some((agent) => agent.id === payload.agent.id)
              ? previous.agents.map((agent) => (agent.id === payload.agent.id ? payload.agent : agent))
              : [...previous.agents, payload.agent],
          }));
          break;
        }
        case "session_update": {
          setState((previous) => ({
            ...previous,
            sessions: previous.sessions.some((session) => session.id === payload.session.id)
              ? previous.sessions.map((session) =>
                  session.id === payload.session.id ? payload.session : session,
                )
              : [...previous.sessions, payload.session],
          }));
          break;
        }
        case "board_created":
        case "board_updated": {
          setState((previous) => ({
            ...previous,
            boards: upsertById(previous.boards, payload.board),
          }));
          setBoardActivity({
            id: ++activityIdRef.current,
            type: payload.type,
            board_id: payload.board.id,
            agent_id: payload.board.created_by,
            at: Date.now(),
          });
          break;
        }
        case "board_deleted": {
          setState((previous) => {
            const boardData = { ...previous.boardData };
            delete boardData[payload.board_id];
            return {
              ...previous,
              boards: previous.boards.filter((board) => board.id !== payload.board_id),
              boardData,
            };
          });
          break;
        }
        case "list_created":
        case "list_updated": {
          setState((previous) =>
            patchBoardData(previous, payload.list.board_id, (data) => ({
              ...data,
              lists: upsertById(data.lists, payload.list),
            })),
          );
          break;
        }
        case "list_deleted": {
          setState((previous) =>
            patchBoardData(previous, payload.board_id, (data) => ({
              ...data,
              lists: data.lists.filter((list) => list.id !== payload.list_id),
              cards: data.cards.filter((card) => card.list_id !== payload.list_id),
            })),
          );
          break;
        }
        case "card_created":
        case "card_updated": {
          const card = payload.card;
          setState((previous) =>
            patchBoardData(previous, card.board_id, (data) => ({
              ...data,
              cards: upsertById(data.cards, card),
            })),
          );
          setBoardActivity({
            id: ++activityIdRef.current,
            type: payload.type,
            board_id: card.board_id,
            card_id: card.id,
            list_id: card.list_id,
            agent_id: payload.type === "card_created" ? card.created_by : card.updated_by,
            at: Date.now(),
          });
          break;
        }
        case "card_deleted": {
          setState((previous) =>
            patchBoardData(previous, payload.board_id, (data) => ({
              ...data,
              cards: data.cards.filter((card) => card.id !== payload.card_id),
            })),
          );
          break;
        }
        case "archive_changed": {
          const item = payload.item;
          setState((previous) => ({
            ...previous,
            archive: applyArchiveChange(previous.archive, payload.action, item),
          }));
          break;
        }
        case "workspace_created":
        case "workspace_updated": {
          setState((previous) => ({
            ...previous,
            workspaces: upsertById(previous.workspaces, payload.workspace),
          }));
          break;
        }
        case "quota_updated": {
          setState((previous) => ({ ...previous, quota: payload.quota }));
          break;
        }
        case "question": {
          setState((previous) => ({
            ...previous,
            questions: previous.questions.some((question) => question.id === payload.question.id)
              ? previous.questions
              : [...previous.questions, payload.question],
          }));
          break;
        }
        case "question_resolved": {
          setState((previous) => ({
            ...previous,
            questions: previous.questions.filter((question) => question.id !== payload.question.id),
          }));
          setResolvedQuestion(payload.question);
          break;
        }
        case "access_request": {
          setAccess((previous) => ({
            ...previous,
            pending: previous.pending.some((user) => user.id === payload.user.id)
              ? previous.pending
              : [...previous.pending, payload.user],
          }));
          break;
        }
        case "access_updated": {
          setAccess((previous) => ({
            pending: previous.pending.filter((user) => user.id !== payload.user.id),
            users: upsertById(previous.users, payload.user),
          }));
          const current = authRef.current;
          if (current?.user?.id === payload.user.id) {
            applyAuth({ ...current, permission: payload.user.permission, user: payload.user });
          }
          break;
        }
        case "access_revoked": {
          setAccess((previous) => ({
            pending: previous.pending.filter((user) => user.id !== payload.user.id),
            users: upsertById(previous.users, payload.user),
          }));
          const current = authRef.current;
          if (current?.user?.id === payload.user.id) {
            applyAuth({ ...current, authenticated: false, permission: "read", user: null });
          }
          break;
        }
        case "ping": {
          send({ type: "pong" });
          break;
        }
        default:
          break;
      }
    };

    socket.onclose = (event) => {
      socketRef.current = null;
      if (closedRef.current) return;
      if (event.code === 4403) {
        // Access was revoked or the session expired. Re-check who we are
        // instead of hammering the socket with reconnect attempts.
        setConnection("offline");
        void refreshAuthRef.current?.();
        return;
      }
      setConnection("offline");
      scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };
  }, [applyAuth, send]);

  const scheduleReconnect = useCallback(() => {
    if (closedRef.current || timerRef.current) return;
    attemptsRef.current += 1;
    const base = Math.min(30_000, 800 * 2 ** Math.min(attemptsRef.current, 5));
    const delay = base + Math.random() * 400;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      connect();
    }, delay);
  }, [connect]);

  useEffect(() => {
    if (auth?.authenticated !== true) return;
    closedRef.current = false;
    connect();
    const onVisible = () => {
      if (document.visibilityState === "visible" && socketRef.current === null) {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        connect();
      }
    };
    const onOnline = () => {
      if (socketRef.current === null) connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      closedRef.current = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
    };
  }, [auth?.authenticated, connect]);

  // Remote access tokens last a week; refresh proactively so an open tab does
  // not lose the session while it sits in the background.
  useEffect(() => {
    if (auth?.mode !== "remote" || !auth.authenticated) return;
    const timer = setInterval(() => {
      void refreshSession().then((ok) => {
        if (!ok) void refreshAuthRef.current?.();
      });
    }, 12 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, [auth?.mode, auth?.authenticated]);

  const answer = useCallback(
    async (questionId: string, text: string) => {
      if (send({ type: "answer", question_id: questionId, text })) return;
      const { question } = await api<{ question: Question }>(
        `/api/questions/${encodeURIComponent(questionId)}/answer`,
        { method: "POST", body: JSON.stringify({ text }) },
      );
      setState((previous) => ({
        ...previous,
        questions: previous.questions.filter((item) => item.id !== questionId),
      }));
      setResolvedQuestion(question);
    },
    [send],
  );

  const renameAgent = useCallback(
    (agentId: string, patch: { name?: string; color?: string; avatar?: string | null }) => {
      send({ type: "rename_agent", agent_id: agentId, ...patch });
    },
    [send],
  );

  const pin = useCallback(
    (eventId: number, pinned: boolean) => {
      send({ type: "pin", event_id: eventId, pinned });
    },
    [send],
  );

  const createWorkspace = useCallback(async (input: WorkspaceInput) => {
    const { workspace } = await api<{ workspace: WorkspaceSummary }>("/api/workspaces", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setState((previous) => ({
      ...previous,
      workspaces: upsertById(previous.workspaces, workspace),
    }));
    return workspace;
  }, []);

  const updateWorkspace = useCallback(
    async (workspaceId: string, patch: { name?: string; description?: string | null }) => {
      const { workspace } = await api<{ workspace: WorkspaceSummary }>(
        `/api/workspaces/${encodeURIComponent(workspaceId)}`,
        { method: "PUT", body: JSON.stringify(patch) },
      );
      setState((previous) => ({
        ...previous,
        workspaces: upsertById(previous.workspaces, workspace),
      }));
      return workspace;
    },
    [],
  );

  const setWorkspacePath = useCallback(async (workspaceId: string, path: string) => {
    const { workspace } = await api<{ workspace: WorkspaceSummary }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/path`,
      { method: "PUT", body: JSON.stringify({ path }) },
    );
    setState((previous) => ({
      ...previous,
      workspaces: upsertById(previous.workspaces, workspace),
    }));
    return workspace;
  }, []);

  const loadBoard = useCallback(async (boardId: string) => {
    const data = await api<BoardData>(`/api/boards/${encodeURIComponent(boardId)}`);
    setState((previous) => ({
      ...previous,
      boards: upsertById(previous.boards, boardSummaryFromData(data)),
      boardData: { ...previous.boardData, [data.board.id]: data },
    }));
    return data;
  }, []);

  const createBoard = useCallback(async (input: BoardInput) => {
    const data = await api<BoardData>("/api/boards", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setState((previous) => ({
      ...previous,
      boards: upsertById(previous.boards, boardSummaryFromData(data)),
      boardData: { ...previous.boardData, [data.board.id]: data },
    }));
    return data;
  }, []);

  const updateBoard = useCallback(
    async (boardId: string, patch: { name?: string; description?: string | null; project?: string | null }) => {
      const { board } = await api<{ board: Board }>(`/api/boards/${encodeURIComponent(boardId)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setState((previous) => ({
        ...previous,
        boards: previous.boards.map((item) => (item.id === board.id ? { ...item, ...board } : item)),
        boardData: previous.boardData[boardId]
          ? {
              ...previous.boardData,
              [boardId]: { ...previous.boardData[boardId]!, board },
            }
          : previous.boardData,
      }));
      return board;
    },
    [],
  );

  const deleteBoard = useCallback(async (boardId: string) => {
    await api(`/api/boards/${encodeURIComponent(boardId)}`, { method: "DELETE" });
    setState((previous) => {
      const boardData = { ...previous.boardData };
      delete boardData[boardId];
      return {
        ...previous,
        boards: previous.boards.filter((board) => board.id !== boardId),
        boardData,
      };
    });
  }, []);

  const createList = useCallback(async (boardId: string, title: string, position?: number) => {
    const { list } = await api<{ list: BoardList }>(`/api/boards/${encodeURIComponent(boardId)}/lists`, {
      method: "POST",
      body: JSON.stringify({ title, position }),
    });
    setState((previous) =>
      patchBoardData(previous, boardId, (data) => ({ ...data, lists: upsertById(data.lists, list) })),
    );
    return list;
  }, []);

  const updateList = useCallback(async (listId: string, patch: { title?: string; position?: number }) => {
    const { list } = await api<{ list: BoardList }>(`/api/lists/${encodeURIComponent(listId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    setState((previous) =>
      patchBoardData(previous, list.board_id, (data) => ({ ...data, lists: upsertById(data.lists, list) })),
    );
    return list;
  }, []);

  const deleteList = useCallback(async (listId: string) => {
    await api(`/api/lists/${encodeURIComponent(listId)}`, { method: "DELETE" });
    setState((previous) => {
      const boardId = Object.keys(previous.boardData).find((id) =>
        previous.boardData[id]?.lists.some((list) => list.id === listId),
      );
      if (!boardId) return previous;
      return patchBoardData(previous, boardId, (data) => ({
        ...data,
        lists: data.lists.filter((list) => list.id !== listId),
        cards: data.cards.filter((card) => card.list_id !== listId),
      }));
    });
  }, []);

  const createCard = useCallback(async (listId: string, input: CardInput) => {
    const { card } = await api<{ card: Card }>(`/api/lists/${encodeURIComponent(listId)}/cards`, {
      method: "POST",
      body: JSON.stringify(input),
    });
    setState((previous) =>
      patchBoardData(previous, card.board_id, (data) => ({ ...data, cards: upsertById(data.cards, card) })),
    );
    return card;
  }, []);

  const updateCard = useCallback(async (cardId: string, patch: CardPatch) => {
    const { card } = await api<{ card: Card }>(`/api/cards/${encodeURIComponent(cardId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    setState((previous) =>
      patchBoardData(previous, card.board_id, (data) => ({ ...data, cards: upsertById(data.cards, card) })),
    );
    return card;
  }, []);

  const deleteCard = useCallback(async (cardId: string) => {
    await api(`/api/cards/${encodeURIComponent(cardId)}`, { method: "DELETE" });
    setState((previous) => {
      const boardId = Object.keys(previous.boardData).find((id) =>
        previous.boardData[id]?.cards.some((card) => card.id === cardId),
      );
      if (!boardId) return previous;
      return patchBoardData(previous, boardId, (data) => ({
        ...data,
        cards: data.cards.filter((card) => card.id !== cardId),
      }));
    });
  }, []);

  const applyArchived = useCallback(
    (action: "archived" | "restored" | "deleted", item: ArchivedItem | null) => {
      setState((previous) => ({
        ...previous,
        archive: applyArchiveChange(previous.archive, action, item),
      }));
    },
    [],
  );

  const archiveItem = useCallback(
    async (type: ArchiveItemType, id: string) => {
      const { item } = await api<{ item: ArchivedItem }>("/api/archive", {
        method: "POST",
        body: JSON.stringify({ type, id }),
      });
      applyArchived("archived", item);
      return item;
    },
    [applyArchived],
  );

  const restoreArchived = useCallback(
    async (type: ArchiveItemType, id: string) => {
      const { item } = await api<{ item: ArchivedItem }>(
        `/api/archive/${type}/${encodeURIComponent(id)}/restore`,
        { method: "POST", body: JSON.stringify({}) },
      );
      applyArchived("restored", item);
      return item;
    },
    [applyArchived],
  );

  const deleteArchived = useCallback(
    async (type: ArchiveItemType, id: string) => {
      const { item } = await api<{ item: ArchivedItem }>(
        `/api/archive/${type}/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      applyArchived("deleted", item);
      return item;
    },
    [applyArchived],
  );

  const clearResolved = useCallback(() => setResolvedQuestion(null), []);

  const can = useCallback((action: Action): boolean => {
    const current = authRef.current;
    if (!current || !current.authenticated) return false;
    if (current.host) return true;
    return permissionAllows(current.permission, action);
  }, []);

  const join = useCallback(async (displayName: string) => {
    const result = await requestAccess(displayName);
    return { user: result.request, claimToken: result.claim_token };
  }, []);

  const checkJoin = useCallback(
    async (claimToken: string): Promise<AccessStatusResult> => {
      const result = await fetchAccessStatus(claimToken);
      if (result.status === "approved") {
        const info = await getAuthMe().catch(() => null);
        if (info?.authenticated) {
          applyAuth(info);
          if (info.host) void loadAccess();
        }
      }
      return result;
    },
    [applyAuth, loadAccess],
  );

  const approveAccess = useCallback(async (userId: string, permission: Permission) => {
    const { user } = await api<{ user: RemoteUser }>(
      `/api/access/requests/${encodeURIComponent(userId)}/approve`,
      { method: "POST", body: JSON.stringify({ permission }) },
    );
    setAccess((previous) => ({
      pending: previous.pending.filter((item) => item.id !== user.id),
      users: upsertById(previous.users, user),
    }));
  }, []);

  const rejectAccess = useCallback(async (userId: string) => {
    const { user } = await api<{ user: RemoteUser }>(
      `/api/access/requests/${encodeURIComponent(userId)}/reject`,
      { method: "POST", body: JSON.stringify({}) },
    );
    setAccess((previous) => ({
      pending: previous.pending.filter((item) => item.id !== user.id),
      users: upsertById(previous.users, user),
    }));
  }, []);

  const setAccessPermission = useCallback(async (userId: string, permission: Permission) => {
    const { user } = await api<{ user: RemoteUser }>(
      `/api/access/users/${encodeURIComponent(userId)}`,
      { method: "PATCH", body: JSON.stringify({ permission }) },
    );
    setAccess((previous) => ({
      ...previous,
      users: upsertById(previous.users, user),
    }));
  }, []);

  const revokeAccess = useCallback(async (userId: string) => {
    const { user } = await api<{ ok: boolean; user: RemoteUser }>(
      `/api/access/users/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    );
    setAccess((previous) => ({
      pending: previous.pending.filter((item) => item.id !== user.id),
      users: upsertById(previous.users, user),
    }));
  }, []);

  const logout = useCallback(async () => {
    await logoutAccess();
    await refreshAuth();
  }, [refreshAuth]);

  return {
    ...state,
    connection,
    ready,
    auth,
    authLoading,
    access,
    can,
    refreshAuth,
    loadAccess,
    join,
    checkJoin,
    approveAccess,
    rejectAccess,
    setAccessPermission,
    revokeAccess,
    logout,
    resolvedQuestion,
    boardActivity,
    clearResolved,
    answer,
    renameAgent,
    pin,
    loadBoard,
    createWorkspace,
    updateWorkspace,
    setWorkspacePath,
    createBoard,
    updateBoard,
    deleteBoard,
    createList,
    updateList,
    deleteList,
    createCard,
    updateCard,
    deleteCard,
    archiveItem,
    restoreArchived,
    deleteArchived,
  };
}
