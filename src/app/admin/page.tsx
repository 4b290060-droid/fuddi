import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { isAdminAuthenticatedFromCookies } from "@/lib/admin-auth";

async function AdminPageContent() {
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
        <div className="min-h-screen bg-paper px-4 py-12 text-center text-sm text-ink-muted">
          載入管理後台中...
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}