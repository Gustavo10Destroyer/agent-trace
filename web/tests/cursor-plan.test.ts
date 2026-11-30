import { describe, expect, test } from "bun:test";
import { intersectsViewport, listAnchor, planCursor, type Rect } from "../src/lib/cursorPlan";

const viewport = { width: 1200, height: 800 };

function rect(left: number, top: number, width = 300, height = 120): Rect {
  return { left, top, width, height };
}

describe("cursorPlan", () => {
  test("visible card keeps the precise target and can be dragged", () => {
    const plan = planCursor({
      from: rect(420, 180),
      to: rect(820, 260),
      toList: rect(800, 120, 320, 620),
      viewport,
    });
    expect(plan).not.toBeNull();
    expect(plan!.anchorAtList).toBe(false);
    expect(plan!.canDrag).toBe(true);
    expect(plan!.to).toEqual(rect(820, 260));
  });

  test("off-screen source still targets the visible card, without a ghost", () => {
    const plan = planCursor({
      from: rect(420, 3000),
      to: rect(820, 260),
      toList: rect(800, 120, 320, 620),
      viewport,
    });
    expect(plan!.anchorAtList).toBe(false);
    expect(plan!.canDrag).toBe(false);
    expect(plan!.to).toEqual(rect(820, 260));
  });

  test("off-screen card lands on the visible list header", () => {
    const plan = planCursor({
      from: rect(420, 3000),
      to: rect(820, 3317),
      toList: rect(800, 120, 320, 620),
      viewport,
    });
    expect(plan).not.toBeNull();
    expect(plan!.anchorAtList).toBe(true);
    expect(plan!.canDrag).toBe(false);
    expect(plan!.to.left).toBe(800);
    expect(plan!.to.top).toBe(120);
    expect(plan!.to.width).toBe(320);
    expect(plan!.to.height).toBeLessThanOrEqual(56);
  });

  test("a card out of view with no visible list is skipped", () => {
    const plan = planCursor({
      from: rect(420, 3000),
      to: rect(820, 3317),
      toList: null,
      viewport,
    });
    expect(plan).toBeNull();
  });

  test("a list mostly off screen is clipped to the viewport", () => {
    const plan = planCursor({
      from: rect(420, 3000),
      to: rect(-500, 3317),
      toList: rect(-120, -40, 320, 900),
      viewport,
    });
    expect(plan).not.toBeNull();
    expect(plan!.to.left).toBe(0);
    expect(plan!.to.top).toBe(0);
    expect(plan!.to.width).toBe(200);
  });
});

describe("listAnchor", () => {
  test("keeps the list header inside the viewport", () => {
    const anchor = listAnchor(rect(100, 200, 300, 500), viewport);
    expect(anchor).toEqual({ left: 100, top: 200, width: 300, height: 56 });
  });

  test("clips a list that starts above the viewport", () => {
    const anchor = listAnchor(rect(100, -30, 300, 500), viewport);
    expect(anchor).toEqual({ left: 100, top: 0, width: 300, height: 56 });
  });

  test("returns null when too little of the list is visible", () => {
    expect(listAnchor(rect(-300, 0, 300, 500), viewport)).toBeNull();
    expect(listAnchor(rect(100, 790, 300, 500), viewport)).toBeNull();
  });
});

describe("intersectsViewport", () => {
  test("accepts partial intersections and rejects fully hidden rects", () => {
    expect(intersectsViewport(rect(-100, -100), viewport)).toBe(true);
    expect(intersectsViewport(rect(1201, 0), viewport)).toBe(false);
    expect(intersectsViewport(rect(0, 900), viewport)).toBe(false);
    expect(intersectsViewport(rect(0, 0, 0, 120), viewport)).toBe(false);
  });
});
