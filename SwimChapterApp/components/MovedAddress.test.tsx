import { Platform } from "react-native";
import { render } from "@testing-library/react-native";
import LoginScreen from "@/app/(auth)/login";
import { MoveAfterPaymentPage } from "./MovedAddress";

let mockCame = false;
let mockPath = "/";
jest.mock("@/lib/movedAddress", () =>
  Object.defineProperty({ ...jest.requireActual("@/lib/movedAddress") }, "cameFromOldAddress", { get: () => mockCame })
);
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, usePathname: () => mockPath }));
jest.mock("@/features/login/domain/useLogin", () => ({
  useLogin: () => ({ email: "", setEmail: jest.fn(), password: "", setPassword: jest.fn(), loading: false, handleLogin: jest.fn() }),
}));

it.each([[true, 1], [false, 0]])("shows the move on the sign-in page only to someone sent from the old address (%s)", (came, notes) => {
  mockCame = came;
  expect(render(<LoginScreen />).queryAllByText("We've moved to SwimChapter. Please update your bookmark.")).toHaveLength(notes);
});

describe("moving around after opening the old address", () => {
  const os = Platform.OS;
  afterEach(() => Object.assign(Platform, { OS: os }));

  function walk(hostname: string, paths: string[], on = "web") {
    Object.assign(Platform, { OS: on });
    const replace = jest.fn();
    Object.assign(window, { location: { hostname, replace } });
    mockPath = paths[0];
    const view = render(<MoveAfterPaymentPage />);
    for (const path of paths.slice(1)) {
      mockPath = path;
      view.rerender(<MoveAfterPaymentPage />);
    }
    return replace.mock.calls.flat();
  }

  it("goes to the new address once someone leaves a payment page", () => {
    for (const from of ["/invoice/abc", "/package/abc"]) {
      expect(walk("swimsync.sg", [from])).toEqual([]);
      expect(walk("swimsync.sg", [from, "/login"])).toEqual(["https://app.swimchapter.com/login#moved"]);
    }
  });

  it("never interrupts someone setting up an account or changing a password", () => {
    for (const from of ["/accept-invite", "/reset-password"]) {
      expect(walk("swimsync.sg", [from, "/privacy", from, "/home", "/login"])).toEqual([]);
    }
  });

  it("does nothing on the new address or on a phone", () => {
    expect(walk("app.swimchapter.com", ["/invoice/abc", "/login"])).toEqual([]);
    expect(walk("swimsync.sg", ["/invoice/abc", "/login"], "ios")).toEqual([]);
  });
});
