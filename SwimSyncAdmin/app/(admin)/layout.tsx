import { Sidebar } from "@/components/Sidebar";
import { AuthGuard } from "@/components/AuthGuard";
import { RequiresTenant } from "@/components/RequiresTenant";
import { PermissionsProvider } from "@/components/PermissionsProvider";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <PermissionsProvider>
      <div className="flex h-screen flex-col overflow-hidden min-[800px]:flex-row">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-4 min-[800px]:p-8">
          <RequiresTenant>{children}</RequiresTenant>
        </main>
      </div>
      </PermissionsProvider>
    </AuthGuard>
  );
}
