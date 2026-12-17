"use client";

/**
 * Optional LIFF bootstrap helper.
 * - Reads NEXT_PUBLIC_LIFF_ID
 * - If missing or init fails, gracefully falls back to normal web mode
 * - If running in LIFF and profile is available, returns lineUserId
 */

export type LiffInitResult = {
  enabled: boolean;
  isInClient: boolean;
  lineUserId: string | null;
  error?: string;
};

let initPromise: Promise<LiffInitResult> | null = null;

export function getLiffId(): string | undefined {
  const id = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
  return id || undefined;
}

export async function initLiff(): Promise<LiffInitResult> {
  if (initPromise) return initPromise;
  initPromise = doInitLiff();
  return initPromise;
}

async function doInitLiff(): Promise<LiffInitResult> {
  const liffId = getLiffId();
  if (!liffId) {
    return { enabled: false, isInClient: false, lineUserId: null };
  }

  try {
    const mod = await import("@line/liff");
    const liff = mod.default;

    await liff.init({ liffId });

    let lineUserId: string | null = null;
    try {
      if (liff.isLoggedIn()) {
        const profile = await liff.getProfile();
        lineUserId = profile.userId || null;
      } else if (liff.isInClient()) {
        // In LINE client, login can establish context; avoid forcing redirect in normal web.
        // lineUserId may remain null until user logs in, which is acceptable fallback.
      }
    } catch {
      // Profile may be unavailable depending on LIFF scopes/login state; keep fallback.
    }

    return {
      enabled: true,
      isInClient: liff.isInClient(),
      lineUserId,
    };
  } catch (error) {
    // Graceful fallback: normal web mode still works.
    return {
      enabled: false,
      isInClient: false,
      lineUserId: null,
      error: error instanceof Error ? error.message : "LIFF init failed",
    };
  }
}