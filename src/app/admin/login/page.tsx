import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin-login-form";
import { isAdminAuthenticatedFromCookies, isUsingDefaultAdminPasscode } from "@/lib/admin-auth";

// cacheComponents is enabled; this route reads runtime data (cookies/db) so opt into blocking render.
export const instant = false;


export default async function AdminLoginPage() {
  const authed = await isAdminAuthenticatedFromCookies();
  if (authed) {
    redirect("/admin");
  }

  return <AdminLoginForm usingDefaultPasscode={isUsingDefaultAdminPasscode()} />;
}