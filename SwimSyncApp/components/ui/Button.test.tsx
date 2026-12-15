import React from "react";
import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Button } from "./Button";
import { confirmAction } from "@/lib/confirm";

jest.mock("@/lib/confirm", () => ({ confirmAction: jest.fn() }));

type Node = ReturnType<typeof screen.getByText>;

function hostParent(n: Node): Node | null {
  let p = n.parent;
  while (p && typeof p.type !== "string") p = p.parent;
  return p;
}

describe("Button", () => {
  beforeEach(() => jest.mocked(confirmAction).mockClear());

  it.each([
    ["no icon", undefined],
    ["an icon", <Text key="i" testID="icon">*</Text>],
  ])("the label is the pressable's direct child (%s)", (_name, icon) => {
    render(<Button label="Mark Attendance" icon={icon} onPress={() => {}} />);
    const button = screen.getByRole("button");
    const isButton = (n: Node) => (hostParent(n) === button ? "the button" : `a ${hostParent(n)?.type}`);
    expect(isButton(screen.getByText("Mark Attendance"))).toBe("the button");
    if (icon) expect(isButton(screen.getByTestId("icon"))).toBe("the button");
  });

  it("primary fires onPress directly", () => {
    const onPress = jest.fn();
    render(<Button label="Save" onPress={onPress} />);
    fireEvent.press(screen.getByText("Save"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(confirmAction).not.toHaveBeenCalled();
  });

  it("destructive asks first and only then fires", () => {
    const onPress = jest.fn();
    render(
      <Button
        variant="destructive"
        label="Remove from class"
        confirm={{ title: "Remove?", message: "Remove Anna from Tue 5pm?", confirmLabel: "Remove" }}
        onPress={onPress}
      />,
    );
    fireEvent.press(screen.getByText("Remove from class"));
    expect(onPress).not.toHaveBeenCalled();
    expect(confirmAction).toHaveBeenCalledWith("Remove?", "Remove Anna from Tue 5pm?", expect.any(Function), "Remove");
    jest.mocked(confirmAction).mock.calls[0][2]();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a disabled Button does not fire", () => {
    const onPress = jest.fn();
    render(<Button label="Save" disabled onPress={onPress} />);
    fireEvent.press(screen.getByText("Save"));
    expect(onPress).not.toHaveBeenCalled();
  });
});
