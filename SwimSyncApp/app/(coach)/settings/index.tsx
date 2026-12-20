import { ReleaseVersion } from "@/components/ReleaseVersion";
import React, { useEffect } from "react";
import { ScrollView, SafeAreaView } from "react-native";
import { useCoachSettings } from "@/features/coach-settings/domain/useCoachSettings";
import { Avatar } from "@/features/coach-settings/ui/Avatar";
import { PayNowQrCard } from "@/features/coach-settings/ui/PayNowQrCard";
import { AdminPanelCard } from "@/features/coach-settings/ui/AdminPanelCard";
import { AccountCard } from "@/features/coach-settings/ui/AccountCard";
import { MenuCard } from "@/features/coach-settings/ui/MenuCard";
import { SignOutButton } from "@/features/coach-settings/ui/SignOutButton";

export default function CoachSettingsScreen() {
  const {
    session,
    paynowUrl,
    uploading,
    qrReady,
    canEditQr,
    isAdmin,
    hasPaynowId,
    showQrUpload,
    setShowQrUpload,
    loadCoach,
    openAdminPanel,
    handleUploadQR,
    confirmLogout,
  } = useCoachSettings();

  useEffect(() => {
    loadCoach();
  }, [loadCoach]);

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView
        contentContainerClassName="px-5 py-6 pb-10"
        showsVerticalScrollIndicator={false}
      >
        <Avatar session={session} />

        <PayNowQrCard hasPaynowId={hasPaynowId} showQrUpload={showQrUpload} setShowQrUpload={setShowQrUpload} paynowUrl={paynowUrl} uploading={uploading} qrReady={qrReady} handleUploadQR={handleUploadQR} />

        <AdminPanelCard isAdmin={isAdmin} openAdminPanel={openAdminPanel} />

        <AccountCard session={session} />

        <MenuCard />

        <SignOutButton confirmLogout={confirmLogout} />
        <ReleaseVersion />
      </ScrollView>
    </SafeAreaView>
  );
}
