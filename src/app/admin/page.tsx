import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { isAdminAuthenticatedFromCookies } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

async function AdminGate() {
  const isAuthenticated = await isAdminAuthenticatedFromCookies();
  if (!isAuthenticated) {
    redirect("/admin/login");
  }
  return <AdminDashboard />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper px-4 py-10 text-center text-sm text-ink-muted">
          驗證後台權限中...
        </div>
      }
    >
      <AdminGate />
    </Suspense>
  );
}