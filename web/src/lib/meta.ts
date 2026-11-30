import type { AgentStatus, EventKind } from "../types";

export interface KindMeta {
  label: string;
  short: string;
  color: string;
  icon: "decision" | "hypothesis" | "discovery" | "blocker" | "next" | "conclusion" | "question" | "answer";
}

export const KIND_META: Record<EventKind, KindMeta> = {
  decisao: { label: "Decisão", short: "decisão", color: "#60a5fa", icon: "decision" },
  hipotese: { label: "Hipótese", short: "hipótese", color: "#c084fc", icon: "hypothesis" },
  descoberta: { label: "Descoberta", short: "descoberta", color: "#34d399", icon: "discovery" },
  bloqueio: { label: "Bloqueio", short: "bloqueio", color: "#f87171", icon: "blocker" },
  proximo_passo: { label: "Próximo passo", short: "próximo passo", color: "#fbbf24", icon: "next" },
  conclusao: { label: "Conclusão", short: "conclusão", color: "#10b981", icon: "conclusion" },
  pergunta: { label: "Pergunta", short: "pergunta", color: "#22d3ee", icon: "question" },
  resposta: { label: "Resposta", short: "resposta", color: "#818cf8", icon: "answer" },
};

export interface StatusMeta {
  label: string;
  color: string;
  dot: string;
  pulse: boolean;
}

export const STATUS_META: Record<AgentStatus, StatusMeta> = {
  working: { label: "trabalhando", color: "#34d399", dot: "bg-emerald-400", pulse: true },
  waiting: { label: "aguardando você", color: "#fbbf24", dot: "bg-amber-400", pulse: true },
  blocked: { label: "bloqueado", color: "#f87171", dot: "bg-red-400", pulse: false },
  done: { label: "concluído", color: "#38bdf8", dot: "bg-sky-400", pulse: false },
  idle: { label: "inativo", color: "#94a3b8", dot: "bg-slate-400", pulse: false },
};

export const KIND_ORDER: EventKind[] = [
  "decisao",
  "hipotese",
  "descoberta",
  "bloqueio",
  "proximo_passo",
  "conclusao",
  "pergunta",
  "resposta",
];

export const AGENT_PALETTE = [
  "#60a5fa",
  "#c084fc",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#22d3ee",
  "#a3e635",
  "#fb923c",
  "#818cf8",
  "#f87171",
];
