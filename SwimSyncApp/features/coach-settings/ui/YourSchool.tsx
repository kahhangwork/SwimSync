import React, { useState } from "react";
import { Text, View } from "react-native";
import { ListRow, RowCard } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import type { useCoachSettings } from "../domain/useCoachSettings";
import { PayNowQrCard } from "./PayNowQrCard";

type Settings = ReturnType<typeof useCoachSettings>;

export function YourSchool(p: { s: Settings }) {
  const { s } = p;
  const [paynow, setPaynow] = useState(false);
  if (!s.runsSchool) return null;
  return (
    <View>
      <Text className="mb-2 mt-[26px] text-app-section font-semibold text-ink">Your school</Text>
      <RowCard>
        {s.isAdmin ? (
          <ListRow
            icon="screen"
            title="Admin panel"
            lines={["Classes, invoices and families"]}
            onPress={s.openAdminPanel}
          />
        ) : null}
        <ListRow
          icon="card"
          title="PayNow"
          lines={[!s.qrReady ? "Loading…" : s.schoolFailed ? "Could not be loaded" : s.hasPaynowId ? "Your PayNow ID is set" : "No PayNow ID set yet"]}
          last
          onPress={() => setPaynow(true)}
        />
      </RowCard>
      <Text className="mt-2 text-app-sub text-ink-secondary">Only coaches who also run the school see this part.</Text>
      {paynow ? (
        <Sheet title="PayNow" sub={s.schoolName ?? undefined} onClose={() => setPaynow(false)}>
          {s.schoolFailed ? (
            <Text className="text-app-row text-ink">The payment details could not be loaded. Open this page again to retry.</Text>
          ) : (
            <PayNowQrCard
              hasPaynowId={s.hasPaynowId}
              showQrUpload={s.showQrUpload}
              setShowQrUpload={s.setShowQrUpload}
              paynowUrl={s.paynowUrl}
              uploading={s.uploading}
              qrReady={s.qrReady}
              handleUploadQR={s.handleUploadQR}
            />
          )}
        </Sheet>
      ) : null}
    </View>
  );
}
