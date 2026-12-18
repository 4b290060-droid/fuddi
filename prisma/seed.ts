import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
<<<<<<< HEAD

const STORE_CONFIG = {
  name: "富地食堂 Foodie",
  address: "雲林縣北港鎮好收里 31 號",
  phone: "0978-721-623 / 0960-015-868",
  hoursText: "每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）",
  deliveryFee: 60,
};

const MENU_CATEGORIES = [
  {
    name: "丼飯",
    sortOrder: 1,
    items: [
      { name: "里肌丼飯", price: 110 },
      { name: "炸豬排丼飯", price: 110 },
      { name: "炸雞排丼飯", price: 110 },
      { name: "唐揚雞丼飯", price: 120 },
      { name: "牛肉丼飯", price: 120 },
      { name: "雞腿排丼飯", price: 150 },
    ],
  },
  {
    name: "咖哩飯",
    sortOrder: 2,
    items: [
      { name: "里肌咖哩飯", price: 110 },
      { name: "炸豬排咖哩飯", price: 110 },
      { name: "炸雞排咖哩飯", price: 110 },
      { name: "唐揚雞咖哩飯", price: 120 },
      { name: "牛肉咖哩飯", price: 120 },
      { name: "雞腿排咖哩飯", price: 150 },
    ],
  },
  {
    name: "蛋包飯",
    sortOrder: 3,
    items: [
      { name: "蛋包飯 (無肉)", price: 60 },
      { name: "里肌蛋包飯", price: 110 },
      { name: "炸豬排蛋包飯", price: 110 },
      { name: "炸雞排蛋包飯", price: 110 },
      { name: "唐揚雞蛋包飯", price: 120 },
      { name: "牛肉蛋包飯", price: 120 },
      { name: "雞腿排蛋包飯", price: 150 },
    ],
  },
  {
    name: "咖哩蛋包飯",
    sortOrder: 4,
    items: [
      { name: "咖哩蛋包飯 (無肉)", price: 80 },
      { name: "里肌咖哩蛋包飯", price: 130 },
      { name: "炸豬排咖哩蛋包飯", price: 130 },
      { name: "炸雞排咖哩蛋包飯", price: 130 },
      { name: "唐揚雞咖哩蛋包飯", price: 140 },
      { name: "牛肉咖哩蛋包飯", price: 140 },
      { name: "雞腿排咖哩蛋包飯", price: 170 },
    ],
  },
  {
    name: "單點肉品 / 點心炸物",
    sortOrder: 5,
    items: [
      { name: "炸豬排", price: 50 },
      { name: "炸雞排", price: 50 },
      { name: "里肌肉", price: 50 },
      { name: "唐揚雞", price: 60 },
      { name: "熱狗 (6)", price: 30 },
      { name: "小雞塊 (5)", price: 40 },
      { name: "脆薯", price: 50 },
      { name: "雞柳條 (4)", price: 50 },
      { name: "三角薯餅 (6)", price: 50 },
      { name: "炸洋蔥圈 (6)", price: 50 },
      { name: "玉米布丁酥 (6)", price: 50 },
      { name: "星星魚塊 (6)", price: 50 },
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
      { name: "蘑菇鐵板麵 (含蛋)", price: 50 },
      { name: "黑胡椒鐵板麵 (含蛋)", price: 50 },
      { name: "炸豬排便當", price: 90 },
      { name: "炸雞排便當", price: 90 },
      { name: "鍋燒意麵", price: 90 },
      { name: "鍋燒雞絲麵", price: 90 },
    ],
  },
=======
const STORE_CONFIG = { name: '富地食堂 Foodie', address: '雲林縣北港鎮好收里 31 號', phone: '0978-721-623 / 0960-015-868', hoursText: '每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）', deliveryFee: 60 };
const MENU_CATEGORIES = [
  { name: '丼飯', sortOrder: 1, items: [{ name: '里肌丼飯', price: 110 }, { name: '炸豬排丼飯', price: 110 }, { name: '炸雞排丼飯', price: 110 }, { name: '唐揚雞丼飯', price: 120 }, { name: '牛肉丼飯', price: 120 }, { name: '雞腿排丼飯', price: 150 }] },
  { name: '咖哩飯', sortOrder: 2, items: [{ name: '里肌咖哩飯', price: 110 }, { name: '炸豬排咖哩飯', price: 110 }, { name: '炸雞排咖哩飯', price: 110 }, { name: '唐揚雞咖哩飯', price: 120 }, { name: '牛肉咖哩飯', price: 120 }, { name: '雞腿排咖哩飯', price: 150 }] },
  { name: '蛋包飯', sortOrder: 3, items: [{ name: '蛋包飯 (無肉)', price: 60 }, { name: '里肌蛋包飯', price: 110 }, { name: '炸豬排蛋包飯', price: 110 }, { name: '炸雞排蛋包飯', price: 110 }, { name: '唐揚雞蛋包飯', price: 120 }, { name: '牛肉蛋包飯', price: 120 }, { name: '雞腿排蛋包飯', price: 150 }] },
  { name: '咖哩蛋包飯', sortOrder: 4, items: [{ name: '咖哩蛋包飯 (無肉)', price: 80 }, { name: '里肌咖哩蛋包飯', price: 130 }, { name: '炸豬排咖哩蛋包飯', price: 130 }, { name: '炸雞排咖哩蛋包飯', price: 130 }, { name: '唐揚雞咖哩蛋包飯', price: 140 }, { name: '牛肉咖哩蛋包飯', price: 140 }, { name: '雞腿排咖哩蛋包飯', price: 170 }] },
  { name: '單點肉品 / 點心炸物', sortOrder: 5, items: [{ name: '炸豬排', price: 50 }, { name: '炸雞排', price: 50 }, { name: '里肌肉', price: 50 }, { name: '唐揚雞', price: 60 }, { name: '熱狗 (6)', price: 30 }, { name: '小雞塊 (5)', price: 40 }, { name: '脆薯', price: 50 }, { name: '雞柳條 (4)', price: 50 }, { name: '三角薯餅 (6)', price: 50 }, { name: '炸洋蔥圈 (6)', price: 50 }, { name: '玉米布丁酥 (6)', price: 50 }, { name: '星星魚塊 (6)', price: 50 }] },
  { name: '其它', sortOrder: 6, items: [{ name: '豆皮壽司', price: 35 }, { name: '胡麻涼麵', price: 50 }, { name: '乾麵', price: 25 }, { name: '滷肉飯', price: 25 }, { name: '蘑菇鐵板麵 (含蛋)', price: 50 }, { name: '黑胡椒鐵板麵 (含蛋)', price: 50 }, { name: '炸豬排便當', price: 90 }, { name: '炸雞排便當', price: 90 }, { name: '鍋燒意麵', price: 90 }, { name: '鍋燒雞絲麵', price: 90 }] }
>>>>>>> fad09fa (chore: replace seed menu with exact 48 items)
];
async function main() {
<<<<<<< HEAD
  // Idempotent seed: clear dependent data first, then rebuild menu/config.
=======
>>>>>>> fad09fa (chore: replace seed menu with exact 48 items)
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();
  await prisma.storeConfig.deleteMany();
<<<<<<< HEAD

  const config = await prisma.storeConfig.create({
    data: STORE_CONFIG,
  });

  let totalItems = 0;

  for (const cat of MENU_CATEGORIES) {
    const createdCategory = await prisma.category.create({
      data: {
        name: cat.name,
        sortOrder: cat.sortOrder,
        items: {
          create: cat.items.map((item, idx) => ({
            name: item.name,
            price: item.price,
            sortOrder: idx + 1,
            isAvailable: true,
          })),
        },
      },
      include: { items: true },
    });

    totalItems += createdCategory.items.length;
    console.log(`- [${createdCategory.sortOrder}] ${createdCategory.name}: ${createdCategory.items.length} items`);
  }

  console.log("Seed completed (idempotent).");
  console.log(
    `StoreConfig: ${config.name} | ${config.address} | ${config.phone} | ${config.hoursText} | deliveryFee=${config.deliveryFee}`
  );
  console.log(`Categories: ${MENU_CATEGORIES.length}`);
  console.log(`Menu items total: ${totalItems}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
=======
  const config = await prisma.storeConfig.create({ data: STORE_CONFIG });
  let totalItems = 0;
  for (const cat of MENU_CATEGORIES) {
    const created = await prisma.category.create({ data: { name: cat.name, sortOrder: cat.sortOrder, items: { create: cat.items.map((item, idx) => ({ name: item.name, price: item.price, sortOrder: idx + 1, isAvailable: true })) } }, include: { items: true } });
    totalItems += created.items.length;
    console.log('- [' + created.sortOrder + '] ' + created.name + ': ' + created.items.length + ' items');
  }
  console.log('Seed completed (idempotent).');
  console.log('Categories: ' + MENU_CATEGORIES.length);
  console.log('Menu items total: ' + totalItems);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
>>>>>>> fad09fa (chore: replace seed menu with exact 48 items)
