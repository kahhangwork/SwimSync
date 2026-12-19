import { expect,it,vi } from "vitest";
import { render,screen } from "@testing-library/react";
import { PhoneInput } from "./PhoneInput";

it("shows the actual calling code for non-geographic numbers",()=>{
  render(<PhoneInput value="+80012345678" onChange={vi.fn()}/>);
  expect(screen.getByRole("button",{name:/Calling code.*\+800/})).toBeTruthy();
  expect(screen.getByRole("textbox").getAttribute("value")?.replace(/\s/g,"")).toBe("12345678");
});
