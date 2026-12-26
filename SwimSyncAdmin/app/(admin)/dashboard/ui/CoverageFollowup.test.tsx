import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CoverageFollowup } from "./CoverageFollowup";

const gap = { student_id: "a", child: "Ava", title: "Dolphins", category: "Group", class_id: "c",
  held: "p", category_id: "group", next_day: "2027-01-08" };
const sibling = { ...gap, student_id: "b", child: "Ben" };
const families = [{ id: "f", name: "Family A", phone: "+6581234567", email: "family@example.test", gaps: [gap, sibling] }];

it.each([{ student_id: "other" }, { category_id: "other" }, { class_id: "other" }, { held: "other" }])(
  "does not restore an obsolete choice after a change to %j", change => {
    const save = vi.fn();
    const page = render(<CoverageFollowup families={families} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Follow up" }));
    fireEvent.click(screen.getByRole("button", { name: /pay per lesson for Ava/i }));
    expect(screen.getByRole("button", { name: "Confirm choice" })).toBeTruthy();
    page.rerender(<CoverageFollowup families={[{ ...families[0], gaps: [{ ...gap, ...change }] }]} save={save} />);
    expect(screen.queryByRole("button", { name: "Confirm choice" })).toBeNull();
    page.rerender(<CoverageFollowup families={families} save={save} />);
    expect(screen.queryByRole("button", { name: "Confirm choice" })).toBeNull();
    expect(save).not.toHaveBeenCalled();
  },
);

it("does not transfer a choice to a different family with the same child and class", () => {
  const save = vi.fn();
  const page = render(<CoverageFollowup families={families} save={save} />);
  fireEvent.click(screen.getByRole("button", { name: "Follow up" }));
  fireEvent.click(screen.getByRole("button", { name: /pay per lesson for Ava/i }));
  expect(screen.getByRole("button", { name: "Confirm choice" })).toBeTruthy();
  page.rerender(<CoverageFollowup families={[{ ...families[0], id: "other" }]} save={save} />);
  expect(screen.queryByRole("button", { name: "Confirm choice" })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it("offers contact once per family and keeps a failed acknowledgement visible without changing a sibling", async () => {
  const save = vi.fn().mockRejectedValue(new Error("Private details"));
  render(<CoverageFollowup families={families} save={save} />);
  fireEvent.click(screen.getByRole("button", { name: "Follow up" }));
  expect(screen.getByRole("link", { name: "Call" }).getAttribute("href")).toBe("tel:+6581234567");
  expect(screen.getByRole("link", { name: "Email" }).getAttribute("href")).toBe("mailto:family@example.test");
  const choices = screen.getAllByRole("button", { name: /pay per lesson/i });
  expect(choices).toHaveLength(2);
  fireEvent.click(choices[0]);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: /pay per lesson/i })[1]);
  fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(sibling));
  const error = await screen.findByRole("alert");
  expect(error.textContent).toMatch(/reload/i);
  expect(error.textContent).not.toContain("Private details");
  expect(screen.getByText("Ava · Group")).toBeTruthy();
  expect(screen.getByText("Ben · Group")).toBeTruthy();
});
