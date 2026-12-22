import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { PayNowQrCard } from "./PayNowQrCard";
import { SignOutButton } from "./SignOutButton";
import { Avatar } from "./Avatar";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

function renderCard(over: Partial<{ hasPaynowId: boolean; showQrUpload: boolean; qrReady: boolean }> = {}) {
  const setShowQrUpload = jest.fn();
  const handleUploadQR = jest.fn();
  render(
    <PayNowQrCard
      hasPaynowId={over.hasPaynowId ?? false}
      showQrUpload={over.showQrUpload ?? false}
      setShowQrUpload={setShowQrUpload}
      paynowUrl={null}
      uploading={false}
      qrReady={over.qrReady ?? true}
      handleUploadQR={handleUploadQR}
    />
  );
  return { setShowQrUpload, handleUploadQR };
}

function panelOf(text: RegExp): string {
  let node = screen.getByText(text).parent;
  while (node && !/\bborder\b/.test(node.props.className ?? "")) node = node.parent;
  return node?.props.className ?? "";
}

describe("coach Settings UI", () => {
  it("no PayNow ID → a Warning panel; set → Success", () => {
    renderCard({ hasPaynowId: false });
    expect(panelOf(/^No PayNow ID set yet/)).toContain("bg-status-warning-bg");
    renderCard({ hasPaynowId: true });
    expect(panelOf(/^Your PayNow ID is set/)).toContain("bg-status-success-bg");
  });

  it("with no PayNow ID, names the settings page that holds it", () => {
    renderCard({ hasPaynowId: false });
    expect(screen.getByText(/admin panel \(Settings → Invoices and PayNow\)/)).toBeTruthy();
  });

  it("the fallback toggle flips, and the expanded card offers the upload", () => {
    const { setShowQrUpload } = renderCard();
    fireEvent.press(screen.getByText("Fallback QR image — advanced"));
    const flip = setShowQrUpload.mock.calls[0][0] as (v: boolean) => boolean;
    expect(flip(false)).toBe(true);
    const open = renderCard({ showQrUpload: true });
    fireEvent.press(screen.getByText("Upload QR Code"));
    expect(open.handleUploadQR).toHaveBeenCalledTimes(1);
  });

  it("until the load settles the upload reads Loading… and cannot be pressed", () => {
    const { handleUploadQR } = renderCard({ showQrUpload: true, qrReady: false });
    expect(screen.queryByText("Upload QR Code")).toBeNull();
    fireEvent.press(screen.getByText("Loading…"));
    expect(handleUploadQR).not.toHaveBeenCalled();
  });

  it("Sign Out is confirmLogout, in Danger text", () => {
    const confirmLogout = jest.fn();
    render(<SignOutButton confirmLogout={confirmLogout} />);
    fireEvent.press(screen.getByText("Sign Out"));
    expect(confirmLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Sign Out").props.className).toContain("text-status-danger-text");
  });

  it("the title never doubles 'Coach'", () => {
    const session = { fullName: "Coach Marcus", email: "m@x.sg" } as Parameters<typeof Avatar>[0]["session"];
    render(<Avatar session={session} />);
    expect(screen.getByText("Coach Marcus")).toBeTruthy();
    expect(screen.queryByText(/Coach Coach/)).toBeNull();
  });
});

it("explains the PayNow QR without changing the fallback setting", () => {
  const { setShowQrUpload, handleUploadQR } = renderCard({ hasPaynowId: true });
  expect(screen.getByText("Your PayNow ID is set.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("About PayNow QR Code"));
  expect(screen.getByText(/amount and reference filled in/)).toBeTruthy();
  expect(setShowQrUpload).not.toHaveBeenCalled();
  expect(handleUploadQR).not.toHaveBeenCalled();
});
