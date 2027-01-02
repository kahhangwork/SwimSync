import { InfoTip } from "@/components/ui/InfoTip";
import { PhoneInput } from "@/components/PhoneInput";
import React from "react";
import { View, Text, TextInput } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Surface } from "@/components/ui/Surface";
import type { useRegister } from "../domain/useRegister";

type Register = ReturnType<typeof useRegister>;

export function FormCard(p: Pick<Register, "accountCreated" | "emailSent" | "email" | "setEmail" | "name" | "setName" | "phone" | "setPhone" | "address" | "setAddress" | "postal" | "setPostal" | "joinCode" | "setJoinCode" | "password" | "setPassword" | "confirm" | "setConfirm" | "error" | "loading" | "handleRegister">) {
  const { emailSent, email, setEmail, name, setName, phone, setPhone, address, setAddress, postal, setPostal, joinCode, setJoinCode, password, setPassword, confirm, setConfirm, error, loading, handleRegister } = p;
  return (
    <>
      <Surface className="gap-4">
        {emailSent ? (
          <View>
            <Text className="text-headline font-semibold text-ink mb-2">
              Check your email
            </Text>
            <Text className="text-body text-ink-secondary mb-5">
              We've sent a confirmation link to {email.trim()}. Please verify
              your email, then sign in and save your phone and address under Contact Details.
            </Text>
            <Button
              label="Back to Sign In"
              onPress={() => router.replace("/(auth)/login")}
            />
          </View>
        ) : (
        <>
        <View>
          <Text className="text-body font-medium text-ink mb-1.5">Full Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Sarah Tan"
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">Email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">
            Phone Number
          </Text>
          <PhoneInput value={phone} onChange={setPhone} placeholder="e.g. 9123 4567" />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">
            Address <Text className="text-ink-muted">(optional)</Text>
          </Text>
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="e.g. Blk 123 Clementi Ave 3, #04-56"
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">
            Postal Code <Text className="text-ink-muted">(optional)</Text>
          </Text>
          <TextInput
            value={postal}
            onChangeText={setPostal}
            placeholder="120123"
            keyboardType="number-pad"
            maxLength={6}
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <View className="flex-row flex-wrap items-center">
            <Text className="text-body font-medium text-ink mb-1.5">
              Join or referral code <Text className="text-ink-muted">(optional)</Text>
            </Text>
            <InfoTip about="join and referral codes" text="Enter a code from your coach or friend to connect when you sign in." />
          </View>
          <TextInput
            value={joinCode}
            onChangeText={setJoinCode}
            placeholder="SWIM-1234 or REF-ABCDE"
            autoCapitalize="characters"
            autoCorrect={false}
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface tracking-widest"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        <View>
          <Text className="text-body font-medium text-ink mb-1.5">
            Confirm Password
          </Text>
          <TextInput
            value={confirm}
            onChangeText={setConfirm}
            placeholder="••••••••"
            secureTextEntry
            className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
            placeholderTextColor="#6b6b6b"
          />
        </View>

        {error && (
          <Text className="text-body text-status-danger-text">
            {error}
          </Text>
        )}

        {p.accountCreated ? (
          <Button label="Back to Sign In" onPress={() => router.replace("/(auth)/login")} />
        ) : (
          <Button
            label={loading ? "Creating account..." : "Create Account"}
            onPress={handleRegister}
            className="mt-1"
          />
        )}
        </>
        )}
      </Surface>
    </>
  );
}
