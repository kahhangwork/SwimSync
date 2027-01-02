import { Alert, Platform } from "react-native";
import { confirmAction, showNotice } from "./confirm";

const realOS = Platform.OS;
const realAlert = window.alert;
const realConfirm = window.confirm;
const webAlert = jest.fn();
const webConfirm = jest.fn();
let nativeAlert: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  nativeAlert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  window.alert = webAlert;
  window.confirm = webConfirm;
});

afterEach(() => {
  Platform.OS = realOS;
  nativeAlert.mockRestore();
  window.alert = realAlert;
  window.confirm = realConfirm;
});

describe("showNotice", () => {
  it("on a phone, opens the native alert", () => {
    Platform.OS = "ios";
    showNotice("Permission needed", "Allow photos");
    expect(nativeAlert).toHaveBeenCalledWith("Permission needed", "Allow photos");
    expect(webAlert).not.toHaveBeenCalled();
  });

  it("on web, opens the browser's alert, never the native no-op", () => {
    Platform.OS = "web";
    showNotice("Permission needed", "Allow photos");
    expect(webAlert).toHaveBeenCalledWith("Allow photos");
    expect(nativeAlert).not.toHaveBeenCalled();
  });
});

describe("confirmAction", () => {
  it("on web, acts only when the browser's confirm is accepted", () => {
    Platform.OS = "web";
    const go = jest.fn();
    webConfirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    confirmAction("Sign Out", "Sure?", go);
    expect(go).not.toHaveBeenCalled();
    confirmAction("Sign Out", "Sure?", go);
    expect(go).toHaveBeenCalledTimes(1);
    expect(nativeAlert).not.toHaveBeenCalled();
  });

  it("on a phone, acts only from the confirm button", () => {
    Platform.OS = "ios";
    const go = jest.fn();
    confirmAction("Sign Out", "Sure?", go, "Sign Out");
    expect(go).not.toHaveBeenCalled();
    const buttons = nativeAlert.mock.calls[0][2];
    expect(buttons[0]).toEqual({ text: "Cancel", style: "cancel" });
    expect(buttons[1].text).toBe("Sign Out");
    buttons[1].onPress();
    expect(go).toHaveBeenCalledTimes(1);
  });
});
