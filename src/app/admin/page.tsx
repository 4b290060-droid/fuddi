import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AdminDashboard } from "@/components/admin-dashboard";
import { isAdminAuthenticatedFromCookies, isUsingDefaultAdminPasscode } from "@/lib/admin-auth";

// cacheComponents is enabled; this route reads runtime data (cookies/db) so opt into blocking render.
export const instant = false;


export default async function AdminPage() {
  const authed = await isAdminAuthenticatedFromCookies();
  if (!authed) {
    redirect("/admin/login");
  }

  const [orders, categories] = await Promise.all([
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: { items: { orderBy: { id: "asc" } } },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: { items: { orderBy: { id: "asc" } } },
    }),
  ]);

  return (
    <AdminDashboard
      initialOrders={orders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
      }))}
      initialCategories={categories}
      usingDefaultPasscode={isUsingDefaultAdminPasscode()}
    />
  );
}