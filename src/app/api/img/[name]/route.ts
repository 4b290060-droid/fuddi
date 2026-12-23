import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";

const FILE_TO_SUBDIR: Record<string, string> = {
  "chicken-leg-curry.jpg": "curry",
  "karaage-curry.jpg": "curry",
  "beef.jpg": "donburi",
  "chicken-cutlet-don.jpg": "donburi",
  "chicken-leg-don.jpg": "donburi",
  "pork-loin-don.jpg": "donburi",
  "hicken-leg-omurice.jpg": "omelet-rice",
  "pork-katsu-omurice.jpg": "omelet-rice",
  "pork-loin-omurice.jpg": "omelet-rice",
  "chicken-cutlet-bento.jpg": "other",
  "pork-katsu-bento.jpg": "other",
  "pot-yi-noodles.jpg": "other",
  "sesame-cold-noodles.jpg": "other",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  const safeName = path.basename(decodeURIComponent(name));
  const subdir = FILE_TO_SUBDIR[safeName];

  if (!subdir) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const filePath = path.join(process.cwd(), "public", "images", subdir, safeName);

  try {
    const data = await fs.readFile(filePath);
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
