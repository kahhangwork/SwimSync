import React from "react";
import { Modal, Pressable, TextInput } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { InfoTip } from "./InfoTip";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));

it("keeps edits and the parent overlay intact through dismissal and Back", () => {
  const submit = jest.fn();
  const select = jest.fn();
  const close = jest.fn();
  function Form() {
    const [value, setValue] = React.useState("initial");
    return (
      <Modal visible onRequestClose={close}>
        <TextInput accessibilityLabel="Name" value={value} onChangeText={setValue} onSubmitEditing={submit} onBlur={submit} />
        <Pressable accessible={false} onPress={select}>
          <InfoTip about="rates" text="Rate details" />
        </Pressable>
      </Modal>
    );
  }
  render(<Form />);
  fireEvent.changeText(screen.getByLabelText("Name"), "draft");
  for (const action of ["Close help", "Dismiss help", "Back"]) {
    fireEvent.press(screen.getByLabelText("About rates"));
    expect(screen.getByRole("header", { name: "About rates" })).toBeTruthy();
    const details = screen.getByText("Rate details");
    if (action === "Back") fireEvent(details, "requestClose");
    else fireEvent.press(screen.getByLabelText(action));
    expect(screen.queryByText("Rate details")).toBeNull();
    expect(screen.getByLabelText("Name").props.value).toBe("draft");
    expect(close).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  }
  fireEvent(screen.getByLabelText("Name"), "requestClose");
  expect(close).toHaveBeenCalledTimes(1);
});
