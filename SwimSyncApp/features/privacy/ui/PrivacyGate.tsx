import React from "react";
import { AcceptPolicy } from "@/components/AcceptPolicy";
import { useAcceptPrivacy } from "../domain/useAcceptPrivacy";

export function PrivacyGate({ onSignOut }: { onSignOut: () => void }) {
  const { saving, error, accept } = useAcceptPrivacy();
  return (
    <AcceptPolicy title="Before you continue" saving={saving} error={error} onAccept={accept} leave={{ label: "Sign out", onPress: onSignOut }} />
  );
}
