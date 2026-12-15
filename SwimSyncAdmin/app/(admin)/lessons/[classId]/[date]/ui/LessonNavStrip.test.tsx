import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LessonNavStrip } from "./LessonNavStrip";
import type { LessonNavState } from "../domain/useLessonNav";

function ready(go = vi.fn()) {
  const nav = {
    status: "ready",
    busy: false,
    go,
    nav: {
      lesson: { position: 2, total: 3, prevHref: "/lessons/k1/2026-08-17", nextHref: "/lessons/k3/2026-08-17" },
      coach: { name: "Kah Hang", position: 1, total: 2, prevHref: null, nextHref: "/lessons/k9/2026-08-17" },
    },
    leaveOpen: false,
    stay: vi.fn(),
    leave: vi.fn(),
  } as unknown as LessonNavState;
  return { nav, go };
}

describe("LessonNavStrip — navigation is buttons through go, never links", () => {
  it("the strip carries no <a href>, and each control routes its href through go", () => {
    const { nav, go } = ready();
    render(<LessonNavStrip nav={nav} />);
    const strip = screen.getByTestId("lesson-nav");
    expect(strip.querySelectorAll("a[href]")).toHaveLength(0);
    fireEvent.click(screen.getByTestId("nav-next-lesson"));
    expect(go).toHaveBeenLastCalledWith("/lessons/k3/2026-08-17");
    fireEvent.click(screen.getByTestId("nav-prev-lesson"));
    expect(go).toHaveBeenLastCalledWith("/lessons/k1/2026-08-17");
    fireEvent.click(screen.getByTestId("nav-next-coach"));
    expect(go).toHaveBeenLastCalledWith("/lessons/k9/2026-08-17");
    expect(go).toHaveBeenCalledTimes(3);
    for (const id of ["nav-prev-lesson", "nav-next-lesson", "nav-prev-coach", "nav-next-coach"]) {
      expect(screen.getByTestId(id).tagName).toBe("BUTTON");
    }
  });
});
