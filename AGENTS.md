<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# AGENTS.md — 單一門市線上點餐系統（自取 / 外送）

## 專案目標
建立一套單一門市使用的線上點餐系統 MVP，支援「自取（PICKUP）」與「外送（DELIVERY）」兩種模式，並提供簡易店家後台管理餐點與訂單。

## 技術棧
- Framework: Next.js (App Router) + TypeScript
- Styling / UI: Tailwind CSS + shadcn/ui
- Database & ORM: SQLite + Prisma ORM
- State Management: Zustand（購物車與取餐模式狀態）

## 目錄結構慣例
- `src/app/`：App Router 頁面與 Route Handlers（`src/app/api/...`）
- `src/components/`：UI 元件（菜單卡片、購物車、結帳表單、後台看板）
- `src/lib/`：Prisma client、金額與運費計算邏輯、共用型別
- `prisma/`：`schema.prisma` 與 `seed.ts`

## 核心業務規則
1. 訂單支援 `PICKUP`（自取）與 `DELIVERY`（外送）。
2. 外送訂單需填寫聯絡人、電話、外送地址；自取訂單需填寫聯絡人、電話與預計取餐時間。
3. 結帳總金額必須在 Server 端重新計算（餐點小計 + 依取餐模式計算的運費），不可信任前端傳入的 totalAmount。
4. 訂單狀態流轉：
   - 自取：`PENDING`（待接單）-> `PREPARING`（製作中）-> `READY`（可取餐）-> `COMPLETED`（已完成） / `CANCELLED`（已取消）
   - 外送：`PENDING`（待接單）-> `PREPARING`（製作中）-> `OUT_FOR_DELIVERY`（外送中）-> `COMPLETED`（已完成） / `CANCELLED`（已取消）

## 開發與驗證指令
- 啟動開發伺服器：`npm run dev`
- 推送資料庫 Schema：`npx prisma db push`
- 執行種子資料：`npx prisma db seed`
- 型別檢查：`npx tsc --noEmit`
