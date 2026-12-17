"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function AdminLoginForm({ usingDefaultPasscode }: { usingDefaultPasscode: boolean }) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "登入失敗。");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("網路錯誤，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="paper-texture min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4 py-10">
        <Card className="w-full">
          <CardHeader>
            <p className="text-xs tracking-[0.25em] text-seal">FOODIE ADMIN</p>
            <h1 className="font-serif-title mt-2 text-3xl font-bold tracking-[0.06em]">後台登入</h1>
            <p className="mt-2 text-sm text-ink-muted">請輸入後台通關碼以管理訂單與餐點。</p>
          </CardHeader>
          <CardContent>
            {usingDefaultPasscode && (
              <div className="mb-4 rounded-sm border border-line bg-paper-deep/60 px-3 py-2 text-xs leading-5 text-ink-muted">
                開發模式提示：目前未設定 <code>ADMIN_PASSCODE</code>，預設通關碼為 <code>admin</code>。正式環境請務必設定環境變數。
              </div>
            )}
            <form onSubmit={onSubmit} className="space-y-4">
              <Input
                label="後台通關碼"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="請輸入通關碼"
                required
              />
              {error && <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">{error}</p>}
              <Button type="submit" variant="seal" className="w-full" disabled={loading}>
                {loading ? "登入中..." : "登入後台"}
              </Button>
            </form>
            <p className="mt-4 text-xs text-ink-muted">
              <a href="/" className="underline underline-offset-2 hover:text-seal">回到前台點餐頁</a>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}