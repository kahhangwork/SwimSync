import { PhoneInput } from "@/components/PhoneInput";
import React from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { Surface } from "@/components/ui/Surface";
import Logo from "@/components/Logo";
import { AcceptPolicy } from "@/components/AcceptPolicy";
import { useAcceptInvite } from "@/features/accept-invite/domain/useAcceptInvite";

export default function AcceptInviteScreen() {
  const {
    accepted,
    accept,
    leave,
    fullName,
    setFullName,
    phone,
    setPhone,
    password,
    setPassword,
    passwordSaved,
    confirm,
    setConfirm,
    loading,
    checking,
    childName,
    error,
    handleSetPassword,
  } = useAcceptInvite();

  if (checking) {
    return (
      <View className="flex-1 bg-ground items-center justify-center">
        <Text className="text-body text-ink-secondary">Checking your invite…</Text>
      </View>
    );
  }

  if (!accepted) return <AcceptPolicy title="Before you set up your account" onAccept={accept} />;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-ground"
    >
      <ScrollView
        contentContainerClassName="flex-grow justify-center px-5 py-12 max-w-xl w-full mx-auto"
        keyboardShouldPersistTaps="handled"
      >
        <View className="items-center mb-8">
          <Logo size="md" className="mb-3" />
          <Text className="text-display font-semibold text-ink">
            Welcome to SwimChapter
          </Text>
          <Text className="text-body text-ink-secondary mt-1 text-center">
            {childName
              ? `${childName} is already set up. Choose a password to see their attendance and invoices.`
              : "Choose a password to finish setting up your account."}
          </Text>
        </View>

        <Surface className="gap-4">
          <View>
            <Text className="text-body font-medium text-ink mb-1.5">
              Your name <Text className="text-ink-muted">*</Text>
            </Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Sarah Lim"
              autoCapitalize="words"
              className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
              placeholderTextColor="#6b6b6b"
            />
          </View>

          <View>
            <Text className="text-body font-medium text-ink mb-1.5">
              Phone number
            </Text>
            <PhoneInput value={phone} onChange={setPhone} placeholder="9123 4567" />
          </View>

          <View>
            <Text className="text-body font-medium text-ink mb-1.5">
              Password
            </Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              editable={!passwordSaved}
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
              editable={!passwordSaved}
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

          <Button
            label={loading ? "Setting up..." : passwordSaved ? "Try again" : "Set Password"}
            onPress={handleSetPassword}
            className="mt-1"
          />
          {passwordSaved && !loading ? <Button variant="link" label="Go to Sign In" className="items-center" onPress={leave} /> : null}
        </Surface>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
