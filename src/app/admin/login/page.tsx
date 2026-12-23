import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin-login-form";
import { isAdminAuthenticatedFromCookies, isUsingDefaultAdminPasscode } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";


export default async function AdminLoginPage() {
  const authed = await isAdminAuthenticatedFromCookies();
  if (authed) {
    redirect("/admin");
  }

  return <AdminLoginForm usingDefaultPasscode={isUsingDefaultAdminPasscode()} />;
}
