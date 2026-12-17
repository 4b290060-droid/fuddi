import { prisma } from "@/lib/prisma";
import { MenuPage } from "@/components/menu-page";
import { DEFAULT_DELIVERY_FEE } from "@/lib/pricing";

// cacheComponents is enabled; this route reads runtime data (cookies/db) so opt into blocking render.
export const instant = false;


export default async function Home() {
  const [store, categories] = await Promise.all([
    prisma.storeConfig.findUnique({ where: { id: 1 } }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        items: {
          orderBy: [{ isAvailable: "desc" }, { id: "asc" }],
        },
      },
    }),
  ]);

  return (
    <MenuPage
      store={
        store
          ? {
              name: store.name,
              address: store.address,
              phone: store.phone,
              businessHours: store.businessHours,
              deliveryFee: store.deliveryFee ?? DEFAULT_DELIVERY_FEE,
            }
          : {
              name: "富地食堂 Foodie",
              address: "雲林縣北港鎮好收里 31 號",
              phone: "0978-721-623 / 0960-015-868",
              businessHours: "每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）",
              deliveryFee: DEFAULT_DELIVERY_FEE,
            }
      }
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items.map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl,
          isAvailable: item.isAvailable,
        })),
      }))}
    />
  );
}