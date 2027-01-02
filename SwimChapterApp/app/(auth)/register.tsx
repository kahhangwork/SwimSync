import React from "react";
import { ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { router } from "expo-router";
import { useRegister } from "@/features/register/domain/useRegister";
import { BackLink } from "@/features/register/ui/BackLink";
import { Heading } from "@/features/register/ui/Heading";
import { FormCard } from "@/features/register/ui/FormCard";
import { AcceptPolicy } from "@/components/AcceptPolicy";
import { SignInLink } from "@/features/register/ui/SignInLink";

export default function RegisterScreen() {
  const {
    accepted,
    accept,
    name,
    setName,
    email,
    setEmail,
    phone,
    setPhone,
    address,
    setAddress,
    postal,
    setPostal,
    joinCode,
    setJoinCode,
    password,
    setPassword,
    confirm,
    setConfirm,
    loading,
    error,
    emailSent,
    accountCreated,
    handleRegister,
  } = useRegister();

  if (!accepted) {
    return (
      <AcceptPolicy
        title="Before you sign up"
        onAccept={accept}
        leave={{ label: "Back to Sign In", onPress: () => router.replace("/(auth)/login") }}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-ground"
    >
      <ScrollView
        contentContainerClassName="flex-grow px-5 py-12 max-w-xl w-full mx-auto"
        keyboardShouldPersistTaps="handled"
      >
        <BackLink />

        <Heading />

        <FormCard accountCreated={accountCreated} emailSent={emailSent} email={email} setEmail={setEmail} name={name} setName={setName} phone={phone} setPhone={setPhone} address={address} setAddress={setAddress} postal={postal} setPostal={setPostal} joinCode={joinCode} setJoinCode={setJoinCode} password={password} setPassword={setPassword} confirm={confirm} setConfirm={setConfirm} error={error} loading={loading} handleRegister={handleRegister} />

        <SignInLink />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
