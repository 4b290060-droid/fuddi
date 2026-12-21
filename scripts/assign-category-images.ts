import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  "丼飯": "/images/categories/donburi.jpg",
  "咖哩飯": "/images/categories/curry.jpg",
  "蛋包飯": "/images/categories/omelet-rice.jpg",
  "咖哩蛋包飯": "/images/categories/curry-omelet.jpg",
  "單點肉品 / 點心炸物": "/images/categories/sides.jpg",
  "其它": "/images/categories/others.jpg",
};

async function main() {
  const categories = await prisma.category.findMany({
    select: { id: true, name: true },
  });

  if (categories.length === 0) {
    console.log("No categories found. Skip.");
    return;
  }

  let updatedCategories = 0;
  let updatedItems = 0;

  for (const cat of categories) {
    const imageUrl = CATEGORY_IMAGE_MAP[cat.name.trim()];
    if (!imageUrl) {
      console.warn(`[SKIP] 未設定分類圖片對應：${cat.name} (id=${cat.id})`);
      continue;
    }

    const res = await prisma.menuItem.updateMany({
      where: { categoryId: cat.id },
      data: { imageUrl },
    });

    updatedCategories += 1;
    updatedItems += res.count;
    console.log(`[OK] ${cat.name} -> ${imageUrl}（更新 ${res.count} 項）`);
  }

  console.log(
    `Done. Categories updated: ${updatedCategories}, MenuItems updated: ${updatedItems}`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });