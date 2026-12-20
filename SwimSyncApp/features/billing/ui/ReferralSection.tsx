
import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";
import { useReferral } from "../domain/useReferral";
import { rewardSummary } from "../domain/referralShare";

export function ReferralSection() {
  const { memberships, rewardsByTenant, referrals, copy, share } = useReferral();

  const withCode = memberships.filter((m) => m.referral_code);
  if (withCode.length === 0) return null;

  return (
    <View className="mt-6">
      <View className="flex-row flex-wrap items-center">
        <Text className="text-headline font-semibold text-ink mb-1">Your referral code</Text>
        <InfoTip about="your referral code" text="Share your code with a friend. They can get a discount on their first package, and you can earn one towards your next." />
      </View>

      {withCode.map((m) => {
        const disabled = !!m.referral_code_disabled_at;
        const brought = referrals.filter((r) => r.tenant_id === m.tenant_id);
        return (
          <Surface key={m.id}>
            <Text className="text-body-secondary text-ink-secondary mb-1">
              {m.business_name}
            </Text>

            {disabled ? (
              <Text className="text-body text-ink-secondary">
                This code has been turned off by {m.business_name}. Contact your coach or school for help.
              </Text>
            ) : (
              <>
                <View className="flex-row items-center justify-between">
                  <Text selectable className="text-display font-semibold tracking-widest text-ink">
                    {m.referral_code}
                  </Text>
                  <View className="flex-row gap-2">
                    <TouchableOpacity
                      onPress={() => copy(m.referral_code!)}
                      className="min-h-11 flex-row items-center px-3 rounded-control border border-border-strong bg-surface"
                    >
                      <Ionicons name="copy-outline" size={16} color="#0a0a0a" />
                      <Text className="ml-1 text-body font-semibold text-ink">Copy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => share(m.business_name, m.referral_code!)}
                      className="min-h-11 flex-row items-center px-3 rounded-control border border-border-strong bg-surface"
                    >
                      <Ionicons name="logo-whatsapp" size={16} color="#0a0a0a" />
                      <Text className="ml-1 text-body font-semibold text-ink">Share</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Text className="mt-3 text-body font-medium text-ink">
                  {rewardSummary(rewardsByTenant[m.tenant_id] ?? 0)}
                </Text>

                {brought.length > 0 && (
                  <View className="mt-3 border-t border-divider pt-3">
                    <Text className="text-label font-semibold text-ink-muted mb-1">
                      Friends you&rsquo;ve referred
                    </Text>
                    {brought.map((r, i) => (
                      <Text key={i} className="text-body text-ink">
                        {r.referee_first_name ?? "A friend"} ·{" "}
                        {r.status === "converted"
                          ? "joined & started — reward earned"
                          : r.status === "void"
                            ? "not eligible"
                            : "joined, not started yet"}
                      </Text>
                    ))}
                  </View>
                )}
              </>
            )}
          </Surface>
        );
      })}
    </View>
  );
}
