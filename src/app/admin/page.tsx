import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { isAdminAuthenticatedFromCookies } from "@/lib/admin-auth";

export default async function AdminPage() {
  const isAuthenticated = await isAdminAuthenticatedFromCookies();

  if (!isAuthenticated) {
    redirect("/admin/login");
  }

  return <AdminDashboard />;
}