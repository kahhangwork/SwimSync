import React from "react";
import { Text, View } from "react-native";
import { payNowId } from "@/lib/payNowId";

type Props = { school: { business_name: string; paynow_uen: string | null; paynow_mobile: string | null }; claimed: boolean };

export function PayByHand({ school, claimed }: Props) {
  const id = payNowId(school);
  if (!id && claimed) return null;
  return (
    <View className="mt-5 w-full bg-ground border border-border rounded-card px-4 py-3">
      {id ? (
        <>
          <Text className="text-body-secondary text-ink-secondary text-center">PayNow to {school.business_name}</Text>
          <Text selectable className="text-headline font-semibold text-ink text-center my-1">{id}</Text>
          {claimed ? null : (
            <Text className="text-body text-ink text-center">
              In your bank app, pay this PayNow number. Type in the amount and reference above.
            </Text>
          )}
        </>
      ) : (
        <Text className="text-body text-ink text-center">
          Pay by PayNow using the amount and reference above, or contact your coach for payment details.
        </Text>
      )}
    </View>
  );
}
