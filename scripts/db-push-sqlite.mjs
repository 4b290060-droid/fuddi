/**
 * Local SQLite schema push helper (keeps existing local workflow explicit).
 * For PostgreSQL deployments, prefer: prisma migrate deploy (or db push with schema.postgres.prisma).
 */
import { execSync } from "node:child_process";

execSync("npx prisma generate --schema prisma/schema.prisma", {
  stdio: "inherit",
  shell: true,
});
execSync("npx prisma db push --schema prisma/schema.prisma", {
  stdio: "inherit",
  shell: true,
});