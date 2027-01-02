import React from "react";
import { Text, View } from "react-native";
import { Sheet } from "@/components/ui/Sheet";
import type { School } from "../../types";
import { useOpenLink } from "../../domain/useOpenLink";
import { phoneLabel } from "../../domain/format";
import { Press } from "../bits";

export function ContactSheet({ schools, onClose }: { schools: School[]; onClose: () => void }) {
  const { whatsApp, call } = useOpenLink();
  const reachable = schools.flatMap((s) => (s.phone ? [{ ...s, phone: s.phone }] : []));
  const [only] = reachable;
  return (
    <Sheet
      title="Contact the school"
      sub={reachable.length === 1 ? `${only.name}, ${phoneLabel(only.phone)}` : undefined}
      onClose={onClose}
    >
      {reachable.map((s) => (
        <View key={s.id} className="mb-4">
          {reachable.length > 1 ? (
            <Text className="mb-2 text-app-row font-semibold text-ink">{s.name}, {phoneLabel(s.phone)}</Text>
          ) : null}
          <Press icon="chat" label="WhatsApp" onPress={() => whatsApp(s.phone)} />
          <Press look="plain" label="Call" className="mt-2.5" onPress={() => call(s.phone)} />
        </View>
      ))}
    </Sheet>
  );
}
