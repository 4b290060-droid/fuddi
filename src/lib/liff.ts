"use client";

export type LiffInitResult = {
  enabled: boolean;
  initialized: boolean;
  isInClient: boolean;
  isLoggedIn: boolean;
  lineUserId: string | null;
  displayName?: string;
  error?: string;
};

let initPromise: Promise<LiffInitResult> | null = null;

export function getLiffId(): string | undefined {
  const id = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
  return id || undefined;
}

export async function initLiff(options?: {
  loginIfInClient?: boolean;
  forceRetry?: boolean;
}): Promise<LiffInitResult> {
  if (typeof window === "undefined") {
    return {
      enabled: false,
      initialized: false,
      isInClient: false,
      isLoggedIn: false,
      lineUserId: null,
      error: "SSR environment",
    };
  }

  if (options?.forceRetry) {
    initPromise = null;
  }

  if (!initPromise) {
    initPromise = doInitLiff(options?.loginIfInClient ?? true).then((res) => {
      if (!res.initialized || res.error === "Redirecting to LINE login") {
        initPromise = null;
      }
      return res;
    });
  }
  return initPromise;
}

async function doInitLiff(loginIfInClient: boolean): Promise<LiffInitResult> {
  const liffId = getLiffId();
  if (!liffId) {
    return {
      enabled: false,
      initialized: false,
      isInClient: false,
      isLoggedIn: false,
      lineUserId: null,
      error: "NEXT_PUBLIC_LIFF_ID is missing",
    };
  }

  try {
    const mod = await import("@line/liff");
    const liff = mod.default;

    await liff.init({ liffId });

    const isInClient = liff.isInClient();
    const isLoggedIn = liff.isLoggedIn();

    if (!isLoggedIn && isInClient && loginIfInClient) {
      liff.login();
      return {
        enabled: true,
        initialized: true,
        isInClient,
        isLoggedIn: false,
        lineUserId: null,
        error: "Redirecting to LINE login",
      };
    }

    if (isLoggedIn) {
      const profile = await liff.getProfile();
      return {
        enabled: true,
        initialized: true,
        isInClient,
        isLoggedIn,
        lineUserId: profile.userId || null,
        displayName: profile.displayName,
      };
    }

    return {
      enabled: true,
      initialized: true,
      isInClient,
      isLoggedIn,
      lineUserId: null,
      error: "Not logged in",
    };
  } catch (error) {
    return {
      enabled: true,
      initialized: false,
      isInClient: false,
      isLoggedIn: false,
      lineUserId: null,
      error: error instanceof Error ? error.message : "LIFF init failed",
    };
  }
}
