import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render } from "@testing-library/react";
import LessonPage from "./page";


const { params, counter } = vi.hoisted(() => ({
  params: { classId: "A", date: "2026-08-17" },
  counter: { mounts: 0 },
}));

vi.mock("next/navigation", () => ({
  useParams: () => params,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("./domain/useLessonDetail", () => ({
  useLessonDetail: () => {
    useState(() => ++counter.mounts);
    return { loading: true, loadError: null, cls: null, cancelled: null, notALesson: false, table: { labels: new Map() }, reload: () => {} };
  },
}));
vi.mock("./domain/useAttendanceSave", () => ({ useAttendanceSave: () => ({ saving: false, setSaveMsg: () => {} }) }));
vi.mock("./domain/useAbsenceNotices", () => ({ useAbsenceNotices: () => ({ noticeBusy: false }) }));
vi.mock("./domain/useMissedLessons", () => ({ useMissedLessons: () => ({ asking: null }) }));
vi.mock("./domain/useSubstitute", () => ({ useSubstitute: () => ({ coachBusy: false }) }));
vi.mock("./domain/useGuestBooking", () => ({ useGuestBooking: () => ({ bookBusy: false }) }));
vi.mock("./domain/useCancelLesson", () => ({ useCancelLesson: () => ({ cancelBusy: false }) }));
vi.mock("./domain/useLessonNav", () => ({ useLessonNav: () => ({ status: "none", nav: null }) }));

describe("LessonPage — lesson identity", () => {
  it("remounts the body when the lesson changes, and only then", () => {
    const { rerender } = render(<LessonPage />);
    expect(counter.mounts).toBe(1);

    rerender(<LessonPage />);
    expect(counter.mounts).toBe(1);

    params.classId = "B";
    rerender(<LessonPage />);
    expect(counter.mounts).toBe(2);

    params.date = "2026-08-24";
    rerender(<LessonPage />);
    expect(counter.mounts).toBe(3);
  });
});
