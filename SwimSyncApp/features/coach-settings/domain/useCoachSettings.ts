import { useState, useCallback, useRef } from "react";
import { Platform, Linking } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction, showNotice } from "@/lib/confirm";
import { COACH_GUIDES_URL } from "@/lib/guides";
import { ADMIN_PANEL_URL } from "../constants";
import {
  fetchCoach,
  fetchTenantPaynow,
  fetchProfileRole,
  fetchCanEditBilling,
  updateTenantQrUrl,
} from "../dao/coachSettings.repo";
import { readImageBytes, uploadQrImage, qrPublicUrl } from "../dao/coachSettings.storage";
import { signOut } from "../dao/coachSettings.auth";

export function useCoachSettings() {
  const session = useAppStore((s) => s.session);
  const clearSession = useAppStore((s) => s.clearSession);
  const showToast = useAppStore((s) => s.showToast);

  const [coachId, setCoachId] = useState<string | null>(null);
  const [paynowUrl, setPaynowUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canEditQr, setCanEditQr] = useState(false);
  const [hasPaynowId, setHasPaynowId] = useState(false);
  const [showQrUpload, setShowQrUpload] = useState(false);
  const [qrReady, setQrReady] = useState(false);
  const [schoolFailed, setSchoolFailed] = useState(false);

  const loadToken = useRef(0);

  const loadCoach = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    try {
      const { data } = await fetchCoach(session);
      if (!current() || !data) return;

      setCoachId(data.id);
      setTenantId(data.tenant_id);

      const [{ data: tenant, error: tenantError }, { data: profile }, { data: mayBill }] = await Promise.all([
        fetchTenantPaynow(data.tenant_id),
        fetchProfileRole(session),
        fetchCanEditBilling(data.tenant_id),
      ]);
      if (!current()) return;

      setSchoolFailed(Boolean(tenantError));
      setPaynowUrl(tenant?.paynow_qr_url ?? null);
      setSchoolName(tenant?.display_name ?? null);
      setHasPaynowId(
        Boolean(tenant?.paynow_uen?.trim() || tenant?.paynow_mobile?.trim())
      );
      setIsAdmin(profile?.role === "tenant_admin");
      setCanEditQr(mayBill === true);
    } finally {
      if (current()) setQrReady(true);
    }
  }, [session]);

  function openAdminPanel() {
    if (Platform.OS === "web") {
      window.open(ADMIN_PANEL_URL, "_blank", "noopener,noreferrer");
      return;
    }
    Linking.openURL(ADMIN_PANEL_URL);
  }

  async function openGuides() {
    try {
      await Linking.openURL(COACH_GUIDES_URL);
    } catch {
      showToast("The guides could not be opened.", "error");
    }
  }

  async function handleUploadQR() {
    if (uploading || !qrReady) return;
    if (!tenantId) {
      showToast("Could not find your business account.", "error");
      return;
    }
    if (!canEditQr) {
      showToast(
        "Your school manages the payment QR code. Ask your admin to update it.",
        "error"
      );
      return;
    }

    if (Platform.OS !== "web") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotice(
          "Permission needed",
          "Please allow photo access to upload your QR code."
        );
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];

    try {
      setUploading(true);

      const bytes = await readImageBytes(asset.uri);
      const contentType = asset.mimeType ?? "image/png";

      const path = `${tenantId}/paynow-qr`;

      const { error: upErr } = await uploadQrImage(path, bytes, contentType);
      if (upErr) throw upErr;

      const { data: pub } = qrPublicUrl(path);
      const publicUrl = `${pub.publicUrl}?t=${Date.now()}`;

      const { error: updErr } = await updateTenantQrUrl(tenantId, publicUrl);
      if (updErr) throw updErr;

      setPaynowUrl(publicUrl);
      showToast("Your PayNow QR code has been updated.", "success");
    } catch (e: any) { // db-any-ok: catch
      showToast(e?.message ?? "Upload failed. Please try again.", "error");
    } finally {
      setUploading(false);
    }
  }

  async function handleLogout() {
    await signOut();
    clearSession();
    router.replace("/(auth)/login");
  }

  function confirmLogout() {
    confirmAction(
      "Sign Out",
      "Are you sure you want to sign out?",
      handleLogout,
      "Sign Out"
    );
  }

  return {
    session,
    paynowUrl,
    uploading,
    qrReady,
    canEditQr,
    isAdmin,
    schoolName,
    schoolFailed,
    runsSchool: isAdmin || canEditQr,
    hasPaynowId,
    showQrUpload,
    setShowQrUpload,
    loadCoach,
    openAdminPanel,
    openGuides,
    handleUploadQR,
    confirmLogout,
  };
}
