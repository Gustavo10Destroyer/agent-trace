/**
 * Pure geometry for the virtual cursor. Cards usually change state while their
 * old or new position is outside the viewport (long lists), and that used to
 * silence the animation completely. When the card itself is not visible the
 * cursor lands on the visible header of its list instead, so the human still
 * sees where the change happened.
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CursorPlan {
  /** Where the cursor should stop (the card rect or a visible list anchor). */
  to: Rect;
  /** True when `to` is a list anchor because the card is out of view. */
  anchorAtList: boolean;
  /** The source card is visible, so the ghost can carry it. */
  canDrag: boolean;
}

export interface CursorPlanInput {
  /** The card's old rect. */
  from: Rect;
  /** The card's new rect. */
  to: Rect;
  /** The destination list column, used when the card is out of view. */
  toList: Rect | null;
  viewport: ViewportSize;
}

export function intersectsViewport(rect: Rect, viewport: ViewportSize): boolean {
  if (rect.width <= 0 || rect.height <= 0) return false;
  return (
    rect.left + rect.width > 0 &&
    rect.left < viewport.width &&
    rect.top + rect.height > 0 &&
    rect.top < viewport.height
  );
}

/**
 * The visible header band of a list column. Returns null when there is not
 * enough of the list on screen to point at.
 */
export function listAnchor(list: Rect, viewport: ViewportSize): Rect | null {
  const left = Math.max(list.left, 0);
  const right = Math.min(list.left + list.width, viewport.width);
  const top = Math.max(list.top, 0);
  const bottom = Math.min(list.top + list.height, viewport.height);
  const width = right - left;
  const height = bottom - top;
  if (width < 48 || height < 32) return null;
  return { left, top, width, height: Math.min(56, height) };
}

export function planCursor(input: CursorPlanInput): CursorPlan | null {
  const toVisible = intersectsViewport(input.to, input.viewport);
  const fromVisible = intersectsViewport(input.from, input.viewport);
  if (toVisible) return { to: input.to, anchorAtList: false, canDrag: fromVisible };
  const anchor = input.toList ? listAnchor(input.toList, input.viewport) : null;
  if (!anchor) return null;
  return { to: anchor, anchorAtList: true, canDrag: false };
}
