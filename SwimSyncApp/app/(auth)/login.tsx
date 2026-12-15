import React from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Surface } from "@/components/ui/Surface";
import Logo from "@/components/Logo";
import { useLogin } from "@/features/login/domain/useLogin";


export default function LoginScreen() {
  const {
    email,
    setEmail,
    password,
    setPassword,
    loading,
    handleLogin,
  } = useLogin();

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
          <Logo size="lg" className="mb-3" />
          <Text className="text-display font-semibold text-ink">SwimSync</Text>
          <Text className="text-body text-ink-secondary mt-1">Swim Coach Attendance & Billing</Text>
        </View>

        <Surface className="gap-4">
          <Text className="text-headline font-semibold text-ink">Sign In</Text>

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
            <Text className="text-body font-medium text-ink mb-1.5">Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry
              className="min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface"
              placeholderTextColor="#6b6b6b"
            />
            <TouchableOpacity
              className="min-h-11 justify-center self-end"
              onPress={() => router.push("/(auth)/forgot-password")}
            >
              <Text className="text-body font-medium text-primary">Forgot password?</Text>
            </TouchableOpacity>
          </View>

          <Button
            label={loading ? "Signing in..." : "Sign In"}
            onPress={handleLogin}
          />
        </Surface>

        <View className="flex-row justify-center items-center mt-4">
          <Text className="text-body text-ink-secondary">Don't have an account? </Text>
          <TouchableOpacity onPress={() => router.push("/(auth)/register")}>
            <Text className="py-3 text-body font-semibold text-primary">Register</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
