/**
 * Cross-platform seed helper (supports local SQLite and deployed PostgreSQL).
 * Schema selection priority:
 * 1) PRISMA_SCHEMA=sqlite|postgres (explicit override)
 * 2) DATABASE_URL protocol
 * 3) fallback sqlite
 *
 * Runs prisma generate for the selected schema before seeding to avoid client/schema mismatch.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function loadDatabaseUrlFromEnvFile() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return "";
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^DATABASE_URL\s*=\s*(.*)$/);
    if (m) {
      return m[1].trim().replace(/^"|"$/g, "").replace(/^'|'$/g, "");
    }
  }
  return "";
}

function resolveSchema() {
  const override = (process.env.PRISMA_SCHEMA || "").trim().toLowerCase();
  if (override === "postgres" || override === "postgresql") return "prisma/schema.postgres.prisma";
  if (override === "sqlite") return "prisma/schema.prisma";
  const dbUrl = loadDatabaseUrlFromEnvFile();
  return /^postgres(ql)?:\/\//i.test(dbUrl) ? "prisma/schema.postgres.prisma" : "prisma/schema.prisma";
}

const schema = resolveSchema();
console.log(`[db:seed] Using schema: ${schema}`);
console.log(`[db:seed] Generating Prisma Client for selected schema...`);
execSync(`npx prisma generate --schema ${schema}`, {
  stdio: "inherit",
  shell: true,
});

execSync(`npx prisma db seed --schema ${schema}`, {
  stdio: "inherit",
  shell: true,
});