type PushResult = {
  attempted: boolean;
  delivered: boolean;
  reason?: string;
};

const LINE_PUSH_ENDPOINT = "https://api.line.biz/v2/bot/message/push";

export async function pushLineTextMessage(
  to: string | null | undefined,
  text: string,
): Promise<PushResult> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  const targetId = to?.trim();

  if (!token) {
    return { attempted: false, delivered: false, reason: "MISSING_TOKEN" };
  }
  if (!targetId) {
    return { attempted: false, delivered: false, reason: "MISSING_TARGET_ID" };
  }

  try {
    const res = await fetch(LINE_PUSH_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: targetId,
        messages: [{ type: "text", text }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[LINE Push failed]", res.status, errText);
      return { attempted: true, delivered: false, reason: `HTTP_${res.status}` };
    }

    return { attempted: true, delivered: true };
  } catch (err) {
    console.error("[LINE Push error]", err);
    return { attempted: true, delivered: false, reason: "NETWORK_ERROR" };
  }
}

export async function notifyOrderViaLine(params: {
  customerLineUserId?: string | null;
  text: string;
}) {
  const adminLineUserId = process.env.LINE_ADMIN_USER_ID?.trim();
  const tasks: Array<Promise<PushResult>> = [];

  if (params.customerLineUserId?.trim()) {
    tasks.push(pushLineTextMessage(params.customerLineUserId, params.text));
  }
  if (adminLineUserId) {
    tasks.push(pushLineTextMessage(adminLineUserId, params.text));
  }

  if (tasks.length === 0) return;
  await Promise.allSettled(tasks);
}