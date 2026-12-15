import React, { useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMyPay } from "@/features/coach-pay/domain/useMyPay";
import { PayoutCards } from "@/features/coach-pay/ui/PayoutCards";
import { Surface } from "@/components/ui/Surface";


export default function CoachPayScreen() {
  const { myPayouts, breakdowns, loading, loadData, totalPaid, totalPaidLabel } = useMyPay();

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView
        contentContainerClassName="px-5 py-6 pb-10"
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-5">
          <Text className="text-display font-semibold text-ink">My Pay</Text>
          <Text className="text-body-secondary text-ink-secondary mt-0.5">
            What you&apos;re paid for teaching
          </Text>
        </View>

        {loading ? (
          <View className="items-center justify-center py-16">
            <ActivityIndicator size="large" color="#2563eb" />
          </View>
        ) : myPayouts.length === 0 ? (
          <View className="items-center py-16">
            <Ionicons name="wallet-outline" size={40} color="#6b6b6b" />
            <Text className="text-body text-ink-secondary mt-3 text-center px-8">
              No pay periods yet. Your business&apos;s admin prepares these.
            </Text>
          </View>
        ) : (
          <>
            {totalPaid > 0 && (
              <Surface className="items-center mb-5">
                <Text className="text-body-secondary text-ink-secondary">Paid to you so far</Text>
                <Text className="text-display font-semibold text-ink mt-0.5" style={{ fontVariant: ["tabular-nums"] }}>
                  {totalPaidLabel}
                </Text>
              </Surface>
            )}

            <Text className="text-headline font-semibold text-ink mb-2">
              Your pay
            </Text>
            <PayoutCards myPayouts={myPayouts} breakdowns={breakdowns} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
