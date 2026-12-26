import { BillingRoutes } from "@/components/BillingRoutes";
import { Sidebar } from "@/components/Sidebar";
import { AuthGuard } from "@/components/AuthGuard";
import { RequiresTenant } from "@/components/RequiresTenant";
import { NavCountsProvider } from "@/components/NavCountsProvider";
import { PaymentTagFailures } from "@/components/PaymentTagFailures";
import { SettingsNav } from "@/components/settings/SettingsNav";
import { PermissionsProvider } from "@/components/PermissionsProvider";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <PermissionsProvider>
        <NavCountsProvider>
          <div className="flex h-screen flex-col overflow-hidden min-[800px]:flex-row">
            <Sidebar />
            <SettingsNav />
            <main className="flex-1 overflow-y-auto p-4 min-[800px]:p-8">
              <PaymentTagFailures>
                <RequiresTenant>
                  <BillingRoutes>{children}</BillingRoutes>
                </RequiresTenant>
              </PaymentTagFailures>
            </main>
          </div>
        </NavCountsProvider>
      </PermissionsProvider>
    </AuthGuard>
  );
}
