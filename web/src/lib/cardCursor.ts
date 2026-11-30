import gsap from "gsap";
import confetti from "canvas-confetti";
import type { Agent } from "../types";
import type { Rect } from "./cursorPlan";

export interface CursorMove {
  /** Monotonic key, used only to space the cursors. */
  key: number;
  /** The card being animated; a newer move for the same card replaces it. */
  cardId: string;
  agent: Agent;
  /** Card rects in viewport coordinates (getBoundingClientRect). */
  from: Rect;
  to: Rect;
  /** The real card element, cloned to travel with the cursor while dragging. */
  source: HTMLElement | null;
  /** Whether the card changed list/position (drag) or only its done state. */
  drag: boolean;
  /** Whether the card became done in this update. */
  complete: boolean;
  /**
   * Destination list title when the card itself is out of view and the cursor
   * stops at the list header instead.
   */
  toLabel?: string | null;
  /** The done control of the destination card, used as the click target. */
  doneRect?: DOMRect | null;
  /** Called when the card is dropped: reveal the real one. */
  onDrop?: () => void;
  /** Called when the cursor reaches the target (used to pulse the list). */
  onArrive?: () => void;
  /** Called when the animation dies before dropping, to reveal the card. */
  onRestore?: () => void;
  /** Called at the click on the done control. */
  onDoneClick?: () => void;
}

const CURSOR_STAGGER_MS = 500;
/** Hard ceiling for one cursor, regardless of how many steps it has. */
const MAX_ANIMATION_MS = 3_000;

function element(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function initials(name: string): string {
  return name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function cursorArrow(color: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.style.filter = "drop-shadow(0 3px 6px rgba(0,0,0,0.55))";
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M5 3.2 19.2 12l-6.7 1.7L9.6 20 5 3.2Z");
  path.setAttribute("fill", color);
  path.setAttribute("stroke", "#08111f");
  path.setAttribute("stroke-width", "1.4");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/** Same look as the agent avatar in the app: initials in the agent colour. */
function avatarNode(agent: Agent): HTMLElement {
  const badge = element(
    "span",
    "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-bold leading-none",
  );
  badge.style.color = agent.color;
  badge.style.backgroundColor = `${agent.color}26`;
  badge.style.borderColor = `${agent.color}66`;
  badge.textContent = initials(agent.name) || "AI";
  return badge;
}

function buildCursor(move: CursorMove): {
  root: HTMLElement;
  press: HTMLElement;
  verb: HTMLElement;
} {
  const root = element("div", "at-cursor pointer-events-none fixed left-0 top-0 will-change-transform");
  root.style.zIndex = "70";
  const press = element("div", "relative z-[2] inline-block origin-top-left will-change-transform");
  press.append(cursorArrow(move.agent.color));

  const label = element(
    "div",
    "absolute left-4 top-5 flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-[#0a111b]/95 py-1 pl-1 pr-2.5 shadow-xl shadow-black/50 backdrop-blur",
  );
  label.style.borderColor = `${move.agent.color}55`;
  label.append(avatarNode(move.agent));

  const text = element("div", "flex min-w-0 items-baseline gap-1 leading-none");
  const name = element("span", "max-w-[7.5rem] truncate text-[10px] font-semibold");
  name.textContent = move.agent.name;
  name.style.color = move.agent.color;
  const verb = element("span", "text-[9px] text-slate-400");
  const target = move.toLabel ? ` → ${move.toLabel}` : "";
  verb.textContent = move.drag
    ? "movendo card"
    : move.complete
      ? move.toLabel
        ? `concluiu${target}`
        : "concluindo card"
      : move.toLabel
        ? `moveu${target}`
        : "atualizando card";
  text.append(name, verb);
  label.append(text);

  press.append(label);
  root.append(press);
  return { root, press, verb };
}

function ghostFrom(move: CursorMove): HTMLElement | null {
  if (!move.drag || !move.source) return null;
  const ghost = move.source.cloneNode(true) as HTMLElement;
  ghost.classList.add("at-cursor-ghost");
  ghost.removeAttribute("data-card-id");
  ghost.setAttribute("aria-hidden", "true");
  ghost.querySelectorAll<HTMLElement>("button, a, input, select, textarea").forEach((node) => {
    node.setAttribute("tabindex", "-1");
  });
  // Tailwind transitions on the card would fight the GSAP transforms.
  ghost.style.transition = "none";
  ghost.style.animation = "none";
  ghost.querySelectorAll<HTMLElement>("*").forEach((node) => {
    node.style.transition = "none";
    node.style.animation = "none";
  });
  ghost.style.position = "fixed";
  ghost.style.left = "0";
  ghost.style.top = "0";
  ghost.style.margin = "0";
  ghost.style.zIndex = "55";
  ghost.style.pointerEvents = "none";
  // The clone would inherit whatever transform GSAP left on the card.
  ghost.style.transform = "none";
  ghost.style.transformOrigin = "top left";
  ghost.style.boxShadow = `0 18px 42px rgba(0,0,0,0.5), 0 0 0 1px ${move.agent.color}66`;
  ghost.style.borderRadius = "0.5rem";
  ghost.style.overflow = "hidden";
  return ghost;
}

function ripple(press: HTMLElement, color: string): void {
  const ring = element("span", "pointer-events-none absolute h-5 w-5 rounded-full");
  ring.style.left = "-10px";
  ring.style.top = "-10px";
  ring.style.border = `2px solid ${color}`;
  press.append(ring);
  gsap.fromTo(
    ring,
    { scale: 0.3, autoAlpha: 0.9 },
    {
      scale: 1.9,
      autoAlpha: 0,
      duration: 0.45,
      ease: "power2.out",
      onComplete: () => ring.remove(),
    },
  );
}

function fireConfetti(x: number, y: number, color: string): void {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  confetti({
    particleCount: 90,
    spread: 70,
    startVelocity: 36,
    gravity: 0.9,
    ticks: 150,
    scalar: 0.9,
    origin: {
      x: clamp(x / window.innerWidth, 0.05, 0.95),
      y: clamp(y / window.innerHeight, 0.1, 0.9),
    },
    colors: [color, "#34d399", "#60a5fa", "#fbbf24", "#f472b6"],
    disableForReducedMotion: true,
  });
}

/**
 * Draws a "another participant" cursor – avatar and all – entering the board,
 * grabbing the card and dropping it in its new list. A completion also gets a
 * click on the done control and a confetti burst. Every cursor is capped at
 * three seconds, and successive ones start half a second apart.
 */
export class CardCursorLayer {
  private readonly host: HTMLElement;
  private nextSlot = 0;
  private readonly pending = new Set<{
    key: number;
    cardId: string;
    tl: gsap.core.Timeline;
    root: HTMLElement;
    ghost: HTMLElement | null;
    restore: () => void;
  }>();

  constructor(host: HTMLElement) {
    this.host = host;
  }

  destroy(): void {
    for (const item of this.pending) {
      item.tl.kill();
      item.restore();
      item.root.remove();
      item.ghost?.remove();
    }
    this.pending.clear();
  }

  play(move: CursorMove): void {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // A card can change twice in a row (move, then done). Drop the older cursor
    // for it without restoring the card: the new animation owns that card now,
    // and revealing it mid-drag would make it jump.
    for (const item of [...this.pending]) {
      if (item.cardId !== move.cardId) continue;
      item.tl.kill();
      item.root.remove();
      item.ghost?.remove();
      this.pending.delete(item);
    }

    const now = window.performance.now();
    const delay = Math.max(0, this.nextSlot - now) / 1000;
    this.nextSlot = Math.max(now, this.nextSlot) + CURSOR_STAGGER_MS;

    const { root, press, verb } = buildCursor(move);
    this.host.append(root);

    const { from, to } = move;
    const fromVisible =
      from.left + from.width > 0 &&
      from.left < window.innerWidth &&
      from.top + from.height > 0 &&
      from.top < window.innerHeight;
    // Where the cursor actually presses: the old card when dragging it, or the
    // card's new spot when the move happened off screen.
    const grabAt = move.drag ? from : to;
    const anchor = fromVisible ? from : to;
    // Alternate the entry edge so two cursors never share the same path.
    const fromRight = anchor.left + anchor.width / 2 > window.innerWidth / 2;
    const enterX = fromRight ? window.innerWidth + 46 : -46;
    const enterY = anchor.top + anchor.height / 2 + ((move.key % 3) - 1) * 34;

    const grabX = grabAt.left + Math.min(30, grabAt.width * 0.34);
    const grabY = grabAt.top + Math.min(22, grabAt.height * 0.3);
    const dropX = to.left + Math.min(30, to.width * 0.34);
    const dropY = to.top + Math.min(22, to.height * 0.3);
    const done = move.doneRect ?? null;
    const doneX = done ? done.left + done.width / 2 : to.left + 20;
    const doneY = done ? done.top + done.height / 2 : to.top + 20;

    const ghost = ghostFrom(move);
    if (ghost) {
      ghost.style.width = `${from.width}px`;
      ghost.style.height = `${from.height}px`;
      // The ghost lives outside the cursor so it can hold the card's old spot
      // while the cursor approaches; it only starts moving at pickup.
      this.host.append(ghost);
    }

    gsap.set(root, { x: enterX, y: enterY, autoAlpha: 0 });
    // The real card is already hidden by the caller; the ghost keeps its exact
    // old spot visible while the cursor enters, so nothing appears to teleport.
    if (ghost) gsap.set(ghost, { x: from.left, y: from.top, autoAlpha: 1, scale: 1 });

    const state = { done: false, dropped: false };
    let entry: {
      key: number;
      cardId: string;
      tl: gsap.core.Timeline;
      root: HTMLElement;
      ghost: HTMLElement | null;
      restore: () => void;
    } | null = null;

    const finish = (restore: boolean) => {
      if (state.done) return;
      state.done = true;
      if (entry) this.pending.delete(entry);
      gsap.killTweensOf(ghost ? [root, press, ghost] : [root, press]);
      root.remove();
      ghost?.remove();
      if (restore && move.drag && !state.dropped) move.onRestore?.();
    };

    const timeline = gsap.timeline({
      delay,
      defaults: { ease: "power2.out" },
      // The timeline ran to the end: everything that should be visible is.
      onComplete: () => finish(false),
    });

    // Enter the page from the nearest edge and glide to the card.
    timeline.to(root, { autoAlpha: 1, duration: 0.12 }, 0);
    timeline.to(root, { x: grabX, y: grabY, duration: 0.42, ease: "power3.out" });
    timeline.to(press, { scale: 0.8, duration: 0.08, ease: "power2.in" });
    timeline.call(() => ripple(press, move.agent.color));
    timeline.to(press, { scale: 1, duration: 0.1, ease: "back.out(2.2)" });

    if (ghost) {
      const card = ghost;
      timeline.call(() => {
        gsap.to(card, { scale: 1.03, duration: 0.15, ease: "power2.out" });
        gsap.fromTo(card, { rotation: -1.2 }, { rotation: 0.8, duration: 0.7, ease: "power1.inOut" });
      });
      timeline.to(root, { x: dropX, y: dropY, duration: 0.7, ease: "power2.inOut" });
      timeline.to(card, { x: to.left, y: to.top, duration: 0.7, ease: "power2.inOut" }, "<");
      timeline.to(card, { scale: 1, duration: 0.14, ease: "power2.out" });
      timeline.call(() => {
        state.dropped = true;
        move.onDrop?.();
      });
      timeline.to(card, { autoAlpha: 0, duration: 0.16, ease: "power1.in" }, "<");
    } else {
      // No ghost: the court is the card itself (or the list header when the
      // card is out of view). Let the caller pulse whatever received it.
      timeline.call(() => move.onArrive?.());
    }

    if (move.complete) {
      timeline.to(root, { x: doneX, y: doneY, duration: 0.28, ease: "power2.inOut" });
      timeline.to(press, { scale: 0.72, duration: 0.07, ease: "power2.in" });
      timeline.call(() => {
        ripple(press, move.agent.color);
        move.onDoneClick?.();
        fireConfetti(doneX, doneY, move.agent.color);
        verb.textContent = move.toLabel ? `concluído → ${move.toLabel}` : "concluído";
      });
      timeline.to(press, { scale: 1, duration: 0.1, ease: "back.out(2.2)" });
    }

    timeline.to(
      root,
      {
        x: fromRight ? window.innerWidth + 60 : -60,
        y: enterY + 28,
        autoAlpha: 0,
        duration: 0.3,
        ease: "power2.in",
      },
      "+=0.1",
    );

    entry = { key: move.key, cardId: move.cardId, tl: timeline, root, ghost, restore: () => finish(true) };
    this.pending.add(entry);

    // Safety net: no cursor ever outlives its three seconds.
    gsap.delayedCall(delay + MAX_ANIMATION_MS / 1000, () => {
      timeline.kill();
      finish(true);
    });
  }
}
