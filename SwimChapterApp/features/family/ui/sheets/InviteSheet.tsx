import React from "react";
import { Text, View } from "react-native";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import type { School } from "../../types";
import { useInvite } from "../../domain/useInvite";
import { plural } from "../../domain/format";
import { Card, Press, Problem } from "../bits";

const STEP: Record<string, string> = { converted: "Joined. You earned a reward", void: "Not eligible" };

export function InviteSheet({ school, onClose }: { school: School; onClose: () => void }) {
  const { friends, failed, share, copy } = useInvite(school.id);
  const referral = school.referral;
  if (!referral) return null;
  return (
    <Sheet title="Invite a friend" sub={referral.off ? `You both get ${referral.off}` : school.name} onClose={onClose}>
      <Card className="mb-3.5 items-center">
        <Text className="text-app-sub text-ink-secondary">Your code</Text>
        <Text selectable className="text-app-title font-semibold text-ink">{referral.code}</Text>
      </Card>
      <Press icon="chat" label="Share on WhatsApp" onPress={() => share(school.name, referral)} />
      <Press look="plain" label="Copy the code" className="mt-2.5" onPress={() => copy(referral.code)} />
      {referral.rewards === null ? <Text className="mt-3.5 text-app-sub text-ink-secondary">Your rewards could not be loaded.</Text> : null}
      {referral.rewards ? (
        <Text className="mt-3.5 text-app-row text-ink">
          You have {plural(referral.rewards, "reward")} waiting. {referral.rewards === 1 ? "It comes" : "One comes"} off your next package{referral.onInvoices ? " or monthly invoice" : ""}.
        </Text>
      ) : null}
      {failed ? <View className="mt-3"><Problem text="The friends you invited could not be loaded." /></View> : null}
      {friends.length > 0 ? (
        <View className="mt-3.5">
          <Text className="text-app-row font-semibold text-ink">Friends you invited</Text>
          {friends.map((f, i) => (
            <KeyValue
              key={`${f.created_at}:${i}`}
              name={f.referee_first_name || "A friend"}
              value={STEP[f.status] ?? "Joined, not started yet"}
              last={i === friends.length - 1}
            />
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}
