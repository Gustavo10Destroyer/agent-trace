import type { BoardList, Card } from "../types";

export function sortByPosition<T extends { position: number; created_at: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.created_at - b.created_at);
}

export function cardsOfList(cards: Card[], listId: string): Card[] {
  return sortByPosition(cards.filter((card) => card.list_id === listId));
}

export function sortLists(lists: BoardList[]): BoardList[] {
  return sortByPosition(lists);
}

/** A short, safe plain-text preview for cards (the full Markdown lives in the dialog). */
export function previewText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LABEL_COLORS = ["#60a5fa", "#c084fc", "#34d399", "#fbbf24", "#f472b6", "#22d3ee", "#a3e635", "#fb923c"];

export function labelColor(label: string): string {
  let hash = 0;
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return LABEL_COLORS[Math.abs(hash) % LABEL_COLORS.length]!;
}

export function parseLabels(value: string): string[] {
  return value
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export function selectorForCard(cardId: string): string {
  const safe = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(cardId) : cardId;
  return `[data-card-id="${safe}"]`;
}
