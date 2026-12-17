import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const STORE_CONFIG = {
  id: 1,
  name: "富地食堂 Foodie",
  address: "雲林縣北港鎮好收里 31 號",
  phone: "0978-721-623 / 0960-015-868",
  businessHours: "每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）",
  deliveryFee: 60,
};

const CATEGORIES: Array<{
  name: string;
  sortOrder: number;
  items: Array<{ name: string; price: number }>;
}> = [
  {
    name: "丼飯",
    sortOrder: 1,
    items: [
      { name: "里肌丼飯", price: 110 },
      { name: "培根豬丼飯", price: 110 },
      { name: "鹽烤豬丼飯", price: 110 },
      { name: "沙茶豬丼飯", price: 120 },
      { name: "燒肉丼飯", price: 120 },
      { name: "雞腿肉丼飯", price: 150 },
    ],
  },
  {
    name: "咖哩飯",
    sortOrder: 2,
    items: [
      { name: "里肌咖哩飯", price: 110 },
      { name: "培根豬咖哩飯", price: 110 },
      { name: "鹽烤豬咖哩飯", price: 110 },
      { name: "沙茶豬咖哩飯", price: 120 },
      { name: "燒肉咖哩飯", price: 120 },
      { name: "雞腿肉咖哩飯", price: 150 },
    ],
  },
  {
    name: "蛋包飯",
    sortOrder: 3,
    items: [
      { name: "蛋包飯(素食)", price: 60 },
      { name: "里肌蛋包飯", price: 110 },
      { name: "培根豬蛋包飯", price: 110 },
      { name: "鹽烤豬蛋包飯", price: 110 },
      { name: "沙茶豬蛋包飯", price: 120 },
      { name: "燒肉蛋包飯", price: 120 },
      { name: "雞腿肉蛋包飯", price: 150 },
    ],
  },
  {
    name: "咖哩蛋包飯",
    sortOrder: 4,
    items: [
      { name: "咖哩蛋包飯(素食)", price: 80 },
      { name: "里肌咖哩蛋包飯", price: 130 },
      { name: "培根豬咖哩蛋包飯", price: 130 },
      { name: "鹽烤豬咖哩蛋包飯", price: 130 },
      { name: "沙茶豬咖哩蛋包飯", price: 140 },
      { name: "燒肉咖哩蛋包飯", price: 140 },
      { name: "雞腿肉咖哩蛋包飯", price: 170 },
    ],
  },
  {
    name: "單點肉品 / 點心炸物",
    sortOrder: 5,
    items: [
      { name: "燒豬肉", price: 50 },
      { name: "鹽烤肉", price: 50 },
      { name: "沙茶肉", price: 50 },
      { name: "里肌肉", price: 60 },
      { name: "熱狗 (6)", price: 30 },
      { name: "小肉豆(5)", price: 40 },
      { name: "薯餅", price: 50 },
      { name: "柳葉魚(4)", price: 50 },
      { name: "三角薯餅 (6)", price: 50 },
      { name: "黃金花枝 (6)", price: 50 },
      { name: "起司米布丁球(6)", price: 50 },
      { name: "檸檬魚塊 (6)", price: 50 },
    ],
  },
  {
    name: "其它",
    sortOrder: 6,
    items: [
      { name: "豆皮壽司", price: 35 },
      { name: "胡麻涼麵", price: 50 },
      { name: "乾麵", price: 25 },
      { name: "滷肉飯", price: 25 },
      { name: "蘑菇鐵板麵(素食)", price: 50 },
      { name: "黑胡椒鐵板麵 (素食)", price: 50 },
      { name: "燒豬肉便當", price: 90 },
      { name: "鹽烤肉便當", price: 90 },
      { name: "鍋燒意麵", price: 90 },
      { name: "鍋燒雞絲麵", price: 90 },
    ],
  },
];

async function main() {
  // Idempotent seed: clear dependent data first, then rebuild menu/config.
  // This guarantees re-running does not create duplicates.
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();

  await prisma.storeConfig.upsert({
    where: { id: STORE_CONFIG.id },
    update: {
      name: STORE_CONFIG.name,
      address: STORE_CONFIG.address,
      phone: STORE_CONFIG.phone,
      businessHours: STORE_CONFIG.businessHours,
      deliveryFee: STORE_CONFIG.deliveryFee,
    },
    create: STORE_CONFIG,
  });

  for (const category of CATEGORIES) {
    await prisma.category.create({
      data: {
        name: category.name,
        sortOrder: category.sortOrder,
        items: {
          create: category.items.map((item) => ({
            name: item.name,
            price: item.price,
            isAvailable: true,
          })),
        },
      },
    });
  }

  const [store, categories] = await Promise.all([
    prisma.storeConfig.findUnique({ where: { id: 1 } }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { items: true } } },
    }),
  ]);

  const totalItems = categories.reduce((sum, c) => sum + c._count.items, 0);

  console.log("Seed completed (idempotent).");
  console.log(`StoreConfig: ${store?.name} | ${store?.address} | ${store?.phone} | ${store?.businessHours} | deliveryFee=${store?.deliveryFee}`);
  console.log(`Categories: ${categories.length}`);
  for (const c of categories) {
    console.log(`- [${c.sortOrder}] ${c.name}: ${c._count.items} items`);
  }
  console.log(`Menu items total: ${totalItems}`);
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });