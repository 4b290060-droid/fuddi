import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const ITEM_IMAGE_MAP: Record<string, string> = {
  "牛肉丼飯": "/images/donburi/beef.jpg",
  "炸雞排丼飯": "/images/donburi/chicken-cutlet-don.jpg",
  "雞腿排丼飯": "/images/donburi/chicken-leg-don.jpg",
  "里肌丼飯": "/images/donburi/pork-loin-don.jpg",
  "雞腿排咖哩飯": "/images/curry/chicken-leg-curry.jpg",
  "唐揚雞咖哩飯": "/images/curry/karaage-curry.jpg",
  "炸豬排蛋包飯": "/images/omelet-rice/pork-katsu-omurice.jpg",
  "里肌蛋包飯": "/images/omelet-rice/pork-loin-omurice.jpg",
  "炸雞排便當": "/images/other/chicken-cutlet-bento.jpg",
  "炸豬排便當": "/images/other/pork-katsu-bento.jpg",
  "鍋燒意麵": "/images/other/pot-yi-noodles.jpg",
  "胡麻涼麵": "/images/other/sesame-cold-noodles.jpg",
};

async function main() {
  let updatedItems = 0;

  for (const [name, imageUrl] of Object.entries(ITEM_IMAGE_MAP)) {
    const res = await prisma.menuItem.updateMany({
      where: { name },
      data: { imageUrl },
    });

    if (res.count === 0) {
      console.warn(`[MISS] 找不到品名：${name}`);
      continue;
    }

    updatedItems += res.count;
    console.log(`[OK] ${name} -> ${imageUrl}（更新 ${res.count} 筆）`);
  }

  console.log(`Done. MenuItems updated: ${updatedItems}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });