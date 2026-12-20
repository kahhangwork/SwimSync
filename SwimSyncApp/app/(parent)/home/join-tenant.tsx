import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";
import { Button } from "@/components/ui/Button";
import { useJoinTenant } from "@/features/join-tenant/domain/useJoinTenant";

export default function JoinTenantScreen() {
  const {
    code,
    setCode,
    loading,
    handleJoin,
  } = useJoinTenant();

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView contentContainerClassName="p-5">
        <TouchableOpacity
          onPress={() => router.back()}
          className="mb-4 -ml-1 min-h-11 flex-row items-center self-start"
        >
          <Ionicons name="chevron-back" size={22} color="#2563eb" />
          <Text className="ml-1 text-body font-semibold text-primary">Back</Text>
        </TouchableOpacity>

        <Text className="text-display font-semibold text-ink">
          Join your coach
        </Text>
        <Text className="mt-2 text-body text-ink-secondary">
          Enter a code to join your coach or school.
        </Text>

        <View className="mt-6">
          <View className="flex-row flex-wrap items-center">
            <Text className="mb-1.5 text-body font-medium text-ink">
              Join or referral code
            </Text>
            <InfoTip about="join and referral codes" text="Use a school code such as SWIM-1234 or a friend’s referral code such as REF-ABCDE. Spaces and capitalisation don’t matter." />
          </View>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="SWIM-1234 or REF-ABCDE"
            placeholderTextColor="#6b6b6b"
            autoCapitalize="characters"
            autoCorrect={false}
            className="min-h-11 rounded-control border border-border-strong bg-surface px-3 text-headline tracking-widest text-ink"
          />
        </View>

        <View className="mt-6">
          <Button
            label={loading ? "Joining…" : "Join"}
            onPress={handleJoin}
            disabled={loading}
          />
        </View>

        <Surface className="mt-8">
          <Text className="text-body font-semibold text-ink">
            Don&rsquo;t have a code?
          </Text>
          <Text className="mt-1 text-body text-ink-secondary">
            Ask your coach or school for a code. Joining alone doesn’t enrol your child. After you add your child, the school or coach assigns a class.
          </Text>
        </Surface>
      </ScrollView>
    </SafeAreaView>
  );
}
