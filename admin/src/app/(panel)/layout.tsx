import { AdminAuthProvider } from "@/components/providers/admin-auth-provider";
import { AdminStatsProvider } from "@/components/providers/admin-stats-provider";
import { AdminShell } from "@/components/admin-shell";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminAuthProvider>
      <AdminStatsProvider>
        <AdminShell>{children}</AdminShell>
      </AdminStatsProvider>
    </AdminAuthProvider>
  );
}
