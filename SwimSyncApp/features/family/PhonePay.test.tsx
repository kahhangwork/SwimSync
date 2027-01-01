import React from "react";
import { Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import QRCode from "qrcode";
import type { Bill } from "./types";

const mockPhone = { granted: true, breaks: "", loads: 0, calls: [] as unknown[][] };
jest.mock("expo-clipboard", () => {
  mockPhone.loads++;
  return { setStringAsync: async (text: string) => mockPhone.calls.push(["copy", text]) > 0 };
});
jest.mock("expo-media-library", () => {
  mockPhone.loads++;
  return {
    requestPermissionsAsync: async (writeOnly: boolean) => {
      mockPhone.calls.push(["ask", writeOnly]);
      return { granted: mockPhone.granted };
    },
    Asset: {
      create: async (uri: string) => {
        if (mockPhone.breaks === "photos") throw new Error("no room");
        mockPhone.calls.push(["photos", uri]);
      },
    },
  };
});
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    create() {}
    async write(content: string, options: unknown) {
      mockPhone.calls.push(["write", content, options]);
    }
  },
}));
const mockQr = { breaks: false };
jest.mock("@/lib/qrPicture", () => ({
  qrPicture: (text: string) => {
    if (mockQr.breaks) throw new Error("cannot draw");
    return `data:image/png;base64,${text}`;
  },
}));
const mockToast = jest.fn();
jest.mock("@/store/useAppStore", () => ({ useAppStore: (pick: (s: unknown) => unknown) => pick({ showToast: mockToast }) }));
jest.mock("@/components/Toast", () => () => null);
const mockTenant = { display_name: "Splash", paynow_uen: "202312345K", paynow_mobile: null, paynow_qr_url: "https://pic" };
jest.mock("./dao/family.repo", () => ({
  fetchInvoiceForPay: async () => ({
    data: { net_amount: 160, status: "outstanding", paid_claimed_at: null, reference_number: "INV-2026-0142", tenants: mockTenant },
  }),
}));
jest.mock("./dao/family.rpc", () => ({}));

import { PaySheet } from "./ui/sheets/PaySheet";

const bill = { kind: "invoice", id: "i", amount: 160, state: "due", title: "November", what: "November", reference: "INV-2026-0142" } as unknown as Bill;
const sheets = { open: null, close: jest.fn(), swap: jest.fn(), show: jest.fn() } as never;
const settle = () => act(async () => {});
const press = async (label: string) => {
  fireEvent.press(screen.getByRole("button", { name: label }));
  await settle();
};
const picture = () => screen.getByLabelText("PayNow QR code").props.source.uri as string;

async function open(os: typeof Platform.OS) {
  jest.replaceProperty(Platform, "OS", os);
  render(<PaySheet bill={bill} sheets={sheets} reload={async () => null} />);
  await settle();
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockPhone, { granted: true, breaks: "", calls: [] });
  mockQr.breaks = false;
});
afterEach(() => jest.restoreAllMocks());

it("the web draws its QR in the browser and loads no phone package", async () => {
  jest.spyOn(QRCode, "toDataURL").mockImplementation(async (text: unknown) => `web:${text}`);
  await open("web");
  expect(picture()).toMatch(/^web:0002.*5406160\.00.*INV-2026-0142/);
  const link = { click: jest.fn() } as never;
  const page = { createElement: () => link };
  Object.assign(globalThis, { document: page });
  await press("Save QR");
  await press("Copy PayNow ID");
  Reflect.deleteProperty(globalThis, "document");
  expect(link).toMatchObject({ download: "INV-2026-0142.png" });
  expect(mockPhone.calls).toEqual([]);
  expect(mockPhone.loads).toBe(0);
});

describe.each(["ios", "android"] as const)("paying on %s", (os) => {
  it("the QR carries this bill's amount and reference", async () => {
    await open(os);
    expect(picture()).toMatch(/^data:image\/png;base64,0002.*202312345K.*5406160\.00.*INV-2026-0142/);
    expect(screen.getByText(/The amount and reference are already filled in/)).toBeTruthy();
  });

  it("a QR that can't be drawn shows the PayNow ID, amount and reference, never the school's old picture", async () => {
    mockQr.breaks = true;
    await open(os);
    expect(screen.queryByLabelText("PayNow QR code")).toBeNull();
    for (const text of ["202312345K", "S$160.00", "INV-2026-0142"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save QR" })).toBeNull();
    await press("Copy PayNow ID");
    expect(mockPhone.calls).toEqual([["copy", "202312345K"]]);
  });

  it("Save QR asks only to add a picture, puts this QR in Photos and says so", async () => {
    await open(os);
    const shown = picture();
    await press("Save QR");
    expect(mockPhone.calls).toEqual([
      ["ask", true],
      ["write", shown.split(",")[1], { encoding: "base64" }],
      ["photos", "file:///cache/INV-2026-0142.png"],
    ]);
    expect(mockToast.mock.calls).toEqual([["QR saved to your photos.", "success"]]);
  });

  it("refused: nothing is written, and the parent is told how to pay instead", async () => {
    mockPhone.granted = false;
    await open(os);
    await press("Save QR");
    expect(mockPhone.calls).toEqual([["ask", true]]);
    expect(screen.getByText(/can't save to your photos.*copy the PayNow ID/)).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("a save that fails says so, and a later one that works clears it", async () => {
    mockPhone.breaks = "photos";
    await open(os);
    await press("Save QR");
    expect(screen.getByText(/could not be saved/)).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
    mockPhone.breaks = "";
    await press("Save QR");
    expect(screen.queryByText(/could not be saved/)).toBeNull();
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("Copy PayNow ID really copies it", async () => {
    await open(os);
    await press("Copy PayNow ID");
    expect(mockPhone.calls).toEqual([["copy", "202312345K"]]);
    expect(mockToast.mock.calls).toEqual([["PayNow ID copied.", "success"]]);
  });
});
