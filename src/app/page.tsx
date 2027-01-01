import { isMenuItemCurrentlyAvailable } from "@/lib/menu-availability";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { normalizeDeliveryFee } from "@/lib/pricing";
import { MenuPage } from "@/components/menu-page";
export const dynamic = "force-dynamic";

const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  丼飯: "/images/donburi/chicken-leg-don.jpg",
  咖哩飯: "/images/curry/chicken-leg-curry.jpg",
  蛋包飯: "/images/omelet-rice/pork-loin-omurice.jpg",
  咖哩蛋包飯: "/images/curry/karaage-curry.jpg",
  單點肉品: "/images/donburi/beef.jpg",
  點心炸物: "/images/other/pork-katsu-bento.jpg",
  "單點肉品 / 點心炸物": "/images/other/chicken-cutlet-bento.jpg",
};

async function MenuContent() {
  const [store, categories, menuItems, closedDateRows] = await Promise.all([
    prisma.storeConfig.findUnique({ where: { id: 1 } }),
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.menuItem.findMany({
      orderBy: { id: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        imageUrl: true,
        isAvailable: true,
        unavailableUntil: true,
        categoryId: true,
      },
    }),
    prisma.storeClosedDate.findMany({ orderBy: { date: "asc" } }),
  ]);

  const itemsByCategory = new Map<number, typeof menuItems>();
  for (const item of menuItems) {
    const list = itemsByCategory.get(item.categoryId) ?? [];
    list.push(item);
    itemsByCategory.set(item.categoryId, list);
  }

  const storeRow = store as
    | (typeof store & { orderingMode?: string; statusNote?: string | null })
    | null;

  const storeDTO = {
    name: store?.name ?? "富地食堂",
    address: store?.address ?? "雲林縣北港鎮",
    phone: store?.phone ?? "",
    businessHours: store?.businessHours ?? "11:00–14:00, 17:00–20:30",
    deliveryFee: normalizeDeliveryFee(store?.deliveryFee),
    orderingMode: storeRow?.orderingMode ?? "OPEN",
    statusNote: storeRow?.statusNote ?? null,
  };

  const categoryDTOs = categories.map((category) => {
    const normalizedName = category.name.trim();
    const fallbackImage =
      CATEGORY_FALLBACK_IMAGES[category.name] ??
      CATEGORY_FALLBACK_IMAGES[normalizedName] ??
      "/logo.png";
    const categoryItems = itemsByCategory.get(category.id) ?? [];

    return {
      id: category.id,
      name: category.name,
      items: categoryItems.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        imageUrl: item.imageUrl?.trim() || "/logo.png",
        isAvailable: isMenuItemCurrentlyAvailable(item),
        categoryId: item.categoryId,
      })),
    };
  });

  const closedDates: Array<{ date: string; reason: string | null; period: "FULL" | "AM" | "PM" }> = (
    closedDateRows as Array<{ date: string; reason: string | null; period?: string | null }>
  ).map((r) => ({
    date: r.date,
    reason: r.reason ?? null,
    period: r.period === "AM" || r.period === "PM" ? r.period : "FULL",
  }));
  return <MenuPage store={storeDTO} categories={categoryDTOs} closedDates={closedDates} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper px-4 py-10 text-center text-sm text-ink-muted">
          載入富地食堂菜單中...
        </div>
      }
    >
      <MenuContent />
    </Suspense>
  );
}