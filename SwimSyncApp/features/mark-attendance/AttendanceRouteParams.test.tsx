import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { dayOfWeekOf } from "@/lib/lessonDates";
import { calls, expectIdNeverSent, resetHarness, when } from "./testing/saveHarness";

const DATE = "2026-09-05";
const FOREIGN = "sess-foreign-class";

jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-09-05",
}));

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Glyph = (p: { name: string }) => <Text>{`icon:${p.name}`}</Text>;
  return { Ionicons: Glyph, Feather: Glyph };
});

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a) },
  useLocalSearchParams: () => ({ id: "class-1", date: "2026-09-05", sessionId: "sess-foreign-class" }),
}));

jest.mock("./dao/markAttendance.repo", () => require("./testing/saveHarness").repoMock);
jest.mock("./dao/children.repo", () => require("./testing/saveHarness").childrenMock);
jest.mock("./dao/markAttendance.rpc", () => require("./testing/saveHarness").rpcMock);
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: any) => sel(require("./testing/saveHarness").store),
}));
jest.mock("@/lib/confirm", () => ({
  confirmAction: (...a: any[]) => require("./testing/saveHarness").confirmAction(...a),
}));
jest.mock("@/lib/supabase", () => require("./testing/saveHarness").supabaseTripwire);

import MarkAttendanceScreen from "@/app/(coach)/classes/[id]/attendance";

beforeEach(() => {
  resetHarness();
  mockReplace.mockClear();
  when("loadClass", async () => ({
    data: {
      title: "Tadpoles",
      day_of_week: dayOfWeekOf(DATE),
      coach_id: "coach-1",
      student_class_enrolments: [
        {
          is_active: true,
          enrolled_at: "2026-01-01T00:00:00+08:00",
          unenrolled_at: null,
          students: { id: "s1", full_name: "Anna Tan" },
        },
      ],
    },
    error: null,
  }));
  when("loadSession", async () => ({
    data: { id: "sess-1", cancelled_at: null, cancellation_reason: null },
    error: null,
  }));
});

describe("Mark Attendance route params", () => {
  it("a sessionId in the URL is ignored: the session comes from class and date", async () => {
    render(<MarkAttendanceScreen />);
    await screen.findByText("Mark Anna to save");

    expect(screen.getAllByText("Anna Tan")).toHaveLength(1);
    const present = screen.getAllByText("Present");
    expect(present).toHaveLength(1);
    fireEvent.press(present[0]);
    fireEvent.press(screen.getByText("Save: 1 present"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(coach)/schedule"));
    const written = calls.filter((c) => c.fn === "upsertAttendance");
    expect(written).toHaveLength(1);
    expect((written[0].args[0] as { lesson_session_id: string }[]).map((r) => r.lesson_session_id)).toEqual(["sess-1"]);
    expectIdNeverSent(FOREIGN);
  });
});
