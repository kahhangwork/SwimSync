import { expect,it,vi } from "vitest";
import { useState } from "react";
import { fireEvent,render,screen } from "@testing-library/react";
import { PhoneInput } from "./PhoneInput";

it("shows the actual calling code for non-geographic numbers",()=>{
  render(<PhoneInput value="+80012345678" onChange={vi.fn()}/>);
  expect(screen.getByRole("button",{name:/Calling code.*\+800/})).toBeTruthy();
  expect(screen.getByRole("textbox").getAttribute("value")?.replace(/\s/g,"")).toBe("12345678");
});

it("keeps a rejected service number visible across blur and allows an ordinary replacement", () => {
  function Editor() {
    const [value, set] = useState("");
    return <PhoneInput value={value} onChange={set} label="Edit phone" />;
  }
  render(<Editor />);
  const field = screen.getByRole("textbox", { name: "Edit phone" });
  fireEvent.change(field, { target: { value: "+65 1800 123 4567" } });
  fireEvent.blur(field);
  expect(field.getAttribute("value")).toBe("+65 1800 123 4567");
  expect(screen.getByText(/Check the country/)).toBeTruthy();
  fireEvent.change(field, { target: { value: "91234567" } });
  fireEvent.blur(field);
  expect(screen.queryByText(/Check the country/)).toBeNull();
  expect(field.getAttribute("value")).toBe("9123 4567");
});
