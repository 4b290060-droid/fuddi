import { prisma } from "@/lib/prisma";
import { normalizeDeliveryFee } from "@/lib/pricing";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";

const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  丼飯: "/images/donburi.jpg",
  咖哩飯: "/images/curry.jpg",
  蛋包飯: "/images/omurice.jpg",
  咖哩蛋包飯: "/images/curry-omurice.jpg",
  單點肉品: "/images/sides.jpg",
  點心炸物: "/images/sides.jpg",
  "單點肉品 / 點心炸物": "/images/sides.jpg",
};

export default async function HomePage() {
  const [store, categories, menuItems] = await Promise.all([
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
        categoryId: true,
      },
    }),
  ]);

  const itemsByCategory = new Map<number, typeof menuItems>();
  for (const item of menuItems) {
    const list = itemsByCategory.get(item.categoryId) ?? [];
    list.push(item);
    itemsByCategory.set(item.categoryId, list);
  }

  const storeDTO = {
    name: store?.name ?? "富地食堂",
    address: store?.address ?? "雲林縣北港鎮",
    phone: store?.phone ?? "",
    businessHours: store?.businessHours ?? "11:00–14:00, 17:00–20:30",
    deliveryFee: normalizeDeliveryFee(store?.deliveryFee),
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
        imageUrl: item.imageUrl?.trim() || fallbackImage,
        isAvailable: item.isAvailable,
        categoryId: item.categoryId,
      })),
    };
  });

  return <MenuPage store={storeDTO} categories={categoryDTOs} />;
}