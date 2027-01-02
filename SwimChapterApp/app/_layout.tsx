import "../global.css";
import { useEffect } from "react";
import { Platform } from "react-native";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { landingFor, isInsideLanding } from "@/lib/landing";
import { allowsNoSession, isPublicPage } from "@/lib/publicRoutes";
import { useAppStore } from "@/store/useAppStore";
import Toast from "@/components/Toast";
import { MoveAfterPaymentPage } from "@/components/MovedAddress";
import GeistFonts from "@/components/GeistFonts";

function parseAuthTokens(
  url: string | null
): { access_token: string; refresh_token: string; type: "recovery" | "invite" } | null {
  if (!url) return null;
  const fragment = url.split("#")[1];
  if (!fragment) return null;

  const params: Record<string, string> = {};
  for (const pair of fragment.split("&")) {
    const [k, v] = pair.split("=");
    if (k) params[k] = decodeURIComponent(v ?? "");
  }

  if (
    (params.type === "recovery" || params.type === "invite") &&
    params.access_token &&
    params.refresh_token
  ) {
    return {
      access_token: params.access_token,
      refresh_token: params.refresh_token,
      type: params.type,
    };
  }
  return null;
}

function currentPath(): string | null {
  return Platform.OS === "web" && typeof window !== "undefined"
    ? window.location.pathname
    : null;
}
function allowedWithoutSession(): boolean {
  const path = currentPath();
  return path !== null && allowsNoSession(path);
}
function onPublicRoute(): boolean {
  const path = currentPath();
  return path !== null && isPublicPage(path);
}
function showAuthScreen(href: "/(auth)/reset-password" | "/(auth)/accept-invite") {
  const path = currentPath();
  if (path !== null && path.replace(/\/+$/, "") === href.replace("/(auth)", "")) return;
  router.replace(href);
}

const launchAuthType: "recovery" | "invite" | null = (() => {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const url = window.location.hash + window.location.search;
  if (url.includes("type=recovery")) return "recovery";
  if (url.includes("type=invite")) return "invite";
  return null;
})();

export default function RootLayout() {
  const setSession = useAppStore((s) => s.setSession);
  const clearSession = useAppStore((s) => s.clearSession);

  useEffect(() => {
    const recovery = { current: launchAuthType === "recovery" };
    const invite = { current: launchAuthType === "invite" };

    async function routeForSession(session: Awaited<
      ReturnType<typeof supabase.auth.getSession>
    >["data"]["session"]) {
      if (!session) {
        clearSession();
        if (!allowedWithoutSession()) router.replace("/(auth)/login");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role, full_name")
        .eq("id", session.user.id)
        .single();

      if (!profile) {
        clearSession();
        router.replace("/(auth)/login");
        return;
      }

      setSession({
        id: session.user.id,
        email: session.user.email!,
        role: profile.role,
        fullName: profile.full_name,
      });

      if (recovery.current) {
        showAuthScreen("/(auth)/reset-password");
        return;
      }

      if (invite.current) {
        showAuthScreen("/(auth)/accept-invite");
        return;
      }

      const { data: coachRow } = await supabase
        .from("coaches")
        .select("id")
        .eq("profile_id", session.user.id)
        .maybeSingle();

      if (onPublicRoute()) return;

      const landing = landingFor(profile.role, !!coachRow);
      if (!landing.route) return;
      const onOwnScreen =
        Platform.OS === "web" &&
        typeof window !== "undefined" &&
        isInsideLanding(window.location.pathname, landing.route);
      if (!onOwnScreen) router.replace(landing.route);
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      routeForSession(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === "PASSWORD_RECOVERY") {
          recovery.current = true;
          showAuthScreen("/(auth)/reset-password");
          return;
        }
        if (event === "SIGNED_OUT" || !session) {
          clearSession();
          if (!allowedWithoutSession()) router.replace("/(auth)/login");
        }
      }
    );

    async function handleDeepLink(url: string | null) {
      const tokens = parseAuthTokens(url);
      if (!tokens) return;
      const isInvite = tokens.type === "invite";
      if (isInvite) invite.current = true;
      else recovery.current = true;
      const { error } = await supabase.auth.setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
      if (!error) {
        router.replace(
          isInvite ? "/(auth)/accept-invite" : "/(auth)/reset-password"
        );
      }
    }

    let linkingSub: { remove: () => void } | undefined;
    if (Platform.OS !== "web") {
      Linking.getInitialURL().then(handleDeepLink);
      linkingSub = Linking.addEventListener("url", ({ url }) =>
        handleDeepLink(url)
      );
    }

    return () => {
      subscription.unsubscribe();
      linkingSub?.remove();
    };
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <GeistFonts />
      <MoveAfterPaymentPage />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="invoice/[token]" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(parent)" />
        <Stack.Screen name="(coach)" />
      </Stack>
      <Toast />
    </>
  );
}
