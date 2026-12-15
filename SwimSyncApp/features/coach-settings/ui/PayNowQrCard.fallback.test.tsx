import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { PayNowQrCard } from "./PayNowQrCard";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

function renderCard(showQrUpload: boolean, paynowUrl: string | null = null) {
  const setShowQrUpload = jest.fn();
  const handleUploadQR = jest.fn();
  render(
    <PayNowQrCard
      hasPaynowId
      showQrUpload={showQrUpload}
      setShowQrUpload={setShowQrUpload}
      paynowUrl={paynowUrl}
      uploading={false}
      qrReady
      handleUploadQR={handleUploadQR}
    />
  );
  return { setShowQrUpload, handleUploadQR };
}

describe("PayNowQrCard fallback upload with a PayNow ID set", () => {
  it("hasPaynowId true still shows the fallback toggle and its upload", () => {
    const { setShowQrUpload } = renderCard(false);
    expect(screen.getByText(/^Your PayNow ID is set/)).toBeTruthy();
    fireEvent.press(screen.getByText("Fallback QR image — advanced"));
    expect(setShowQrUpload).toHaveBeenCalledTimes(1);
    screen.unmount();

    const open = renderCard(true);
    fireEvent.press(screen.getByText("Upload QR Code"));
    expect(open.handleUploadQR).toHaveBeenCalledTimes(1);
    screen.unmount();

    renderCard(true, "https://cdn.example/qr.png");
    expect(screen.getByText("Replace QR Code")).toBeTruthy();
  });
});
