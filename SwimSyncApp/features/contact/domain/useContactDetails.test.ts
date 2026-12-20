import { act, renderHook, waitFor } from "@testing-library/react-native";


const mockFetchAddress = jest.fn();
const mockFetchContact = jest.fn();
const mockUpdateAddress = jest.fn();
const mockUpdateContact = jest.fn();
jest.mock("../dao/contact.repo", () => ({
  fetchParentAddress: (...a: unknown[]) => mockFetchAddress(...a),
  fetchProfileContact: (...a: unknown[]) => mockFetchContact(...a),
  updateParentAddress: (...a: unknown[]) => mockUpdateAddress(...a),
  updateProfileContact: (...a: unknown[]) => mockUpdateContact(...a),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useContactDetails test reached the real supabase client");
});

const mockShowToast = jest.fn();
let mockSession: { id: string } | null = null;
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: { session: typeof mockSession; showToast: typeof mockShowToast }) => unknown) =>
    sel({ session: mockSession, showToast: mockShowToast }),
}));

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  router: { back: () => mockBack() },
  useFocusEffect: (cb: () => void | (() => void)) => require("react").useEffect(cb, [cb]),
}));

import { useContactDetails } from "./useContactDetails";

beforeEach(() => {
  jest.clearAllMocks();
  mockSession = null;
  mockFetchAddress.mockResolvedValue({ data: { address: "1 Pool Rd", postal_code: "123456" }, error: null });
  mockFetchContact.mockResolvedValue({ data: { full_name: "Pat Lee", phone: "91234567" }, error: null });
});

it("with no session id the load never runs, so the screen stays on its spinner (no form, no Save)", async () => {
  const { result } = renderHook(() => useContactDetails());
  await act(async () => {});
  expect(mockFetchAddress).not.toHaveBeenCalled();
  expect(mockFetchContact).not.toHaveBeenCalled();
  expect(result.current.ready).toBe(false);
});

it("with a session id the load runs with THAT id and the form becomes ready", async () => {
  mockSession = { id: "p1" };
  const { result } = renderHook(() => useContactDetails());
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(mockFetchAddress).toHaveBeenCalledWith("p1");
  expect(mockFetchContact).toHaveBeenCalledWith("p1");
  expect(result.current.fullName).toBe("Pat Lee");
});

it("a Save reached without an id (unreachable through contact.tsx) fails VISIBLY — never a silent success", async () => {
  const bad = { error: { code: "22P02", message: 'invalid input syntax for type uuid: "undefined"' } };
  mockUpdateAddress.mockResolvedValue(bad);
  mockUpdateContact.mockResolvedValue(bad);
  const { result } = renderHook(() => useContactDetails());
  act(() => result.current.setFullName("Pat Lee"));
  await act(() => result.current.handleSave());
  expect(mockUpdateAddress).toHaveBeenCalledWith(undefined, { address: null, postal_code: null });
  expect(mockUpdateContact).toHaveBeenCalledWith(undefined, { full_name: "Pat Lee", phone: null });
  expect(mockShowToast).toHaveBeenCalledWith("Could not save your details. Please try again.", "error");
  expect(mockShowToast).not.toHaveBeenCalledWith("Your details have been saved.", "success");
  expect(mockBack).not.toHaveBeenCalled();
});

async function loadLegacyContact() {
  mockSession = { id: "p1" };
  mockFetchContact.mockResolvedValueOnce({ data: { full_name: "Pat Lee", phone: "964" }, error: null });
  mockUpdateAddress.mockResolvedValue({ error: null });
  mockUpdateContact.mockResolvedValue({ error: null });
  const { result } = renderHook(() => useContactDetails());
  await waitFor(() => expect(result.current.ready).toBe(true));
  return result;
}

it.each<[string, string | null]>([
  ["964", "964"],
  ["9123 4567", "+6591234567"],
  ["+61 491 234 567", "+61491234567"],
  ["", null],
])("preserves a legacy phone or saves the canonical edit for %s", async (input, expected) => {
  const result = await loadLegacyContact();
  act(() => {
    result.current.setFullName("Pat Lim");
    result.current.setPhone(input);
  });
  await act(() => result.current.handleSave());
  expect(mockUpdateContact).toHaveBeenCalledWith("p1", { full_name: "Pat Lim", phone: expected });
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("rejects a different malformed number before either write", async () => {
  const result = await loadLegacyContact();
  act(() => result.current.setPhone("965"));
  await act(() => result.current.handleSave());
  expect(mockUpdateAddress).not.toHaveBeenCalled();
  expect(mockUpdateContact).not.toHaveBeenCalled();
  expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/valid phone/), "error");
});

it("keeps the editor open if the database refuses a changed phone", async () => {
  const result = await loadLegacyContact();
  mockUpdateContact.mockResolvedValueOnce({ error: { code: "23514", message: "Invalid phone" } });
  act(() => result.current.setPhone("91234567"));
  await act(() => result.current.handleSave());
  expect(mockUpdateContact).toHaveBeenCalledTimes(1);
  expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/could not save/i), "error");
  expect(mockBack).not.toHaveBeenCalled();
  expect(result.current.saving).toBe(false);
});

it("keeps the editor open and identifies an address-only failure", async () => {
  const result = await loadLegacyContact();
  mockUpdateAddress.mockResolvedValueOnce({ error: { message: "refused" } });
  await act(() => result.current.handleSave());
  expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/profile saved.*address/i), "error");
  expect(mockBack).not.toHaveBeenCalled();
});

it("reports a phone constraint separately from other profile failures", async () => {
  const result = await loadLegacyContact();
  mockUpdateContact.mockResolvedValueOnce({ error: { code: "23514", message: "Please refresh and enter a valid international phone number." } });
  act(() => result.current.setPhone("91234567"));
  await act(() => result.current.handleSave());
  expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/address saved.*phone number/i), "error");
  expect(mockBack).not.toHaveBeenCalled();
});

it("preserves an existing empty string on a name-only edit", async () => {
  mockSession = { id: "p1" };
  mockFetchContact.mockResolvedValueOnce({ data: { full_name: "Pat Lee", phone: "" }, error: null });
  mockUpdateAddress.mockResolvedValue({ error: null });
  mockUpdateContact.mockResolvedValue({ error: null });
  const { result } = renderHook(() => useContactDetails());
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => result.current.setFullName("Pat Lim"));
  await act(() => result.current.handleSave());
  expect(mockUpdateContact).toHaveBeenCalledWith("p1", { full_name: "Pat Lim", phone: "" });
});
