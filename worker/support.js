const topics = new Set([
  "Payment status", "Wallet connection", "Liquidity or treasury", "Other question",
]);
const limits = new Map();
const json = (data, status) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const emailFrame = (eyebrow, title, content) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f5f5f8;font-family:Arial,Helvetica,sans-serif;color:#20212b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;background:#f5f5f8"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e3e3e9;border-radius:18px;overflow:hidden"><tr><td style="background:#4851ec;padding:25px 32px;color:#fff;font-size:22px;font-weight:800;letter-spacing:-.5px">Branchline</td></tr><tr><td style="padding:36px 32px 42px"><p style="margin:0 0 12px;color:#6366f1;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700">${eyebrow}</p><h1 style="margin:0 0 20px;font-size:28px;line-height:1.2;letter-spacing:-1px">${title}</h1>${content}</td></tr></table><p style="font-size:12px;line-height:1.6;color:#737584;max-width:520px;margin:20px 0">Branchline · Payments and liquidity on TON<br>Never share wallet recovery phrases or private keys by email.</p></td></tr></table></body></html>`;

export async function support(request, env, send = fetch, controls = {}) {
  if (request.method !== "POST") return json({}, 405);
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return json({}, 403);
  const { RESEND_API_KEY, SUPPORT_FROM_EMAIL, SUPPORT_TEAM_EMAIL, TURNSTILE_SECRET_KEY } = env;
  if (!RESEND_API_KEY || !SUPPORT_FROM_EMAIL || !SUPPORT_TEAM_EMAIL ||
      (controls.requireTurnstile && !TURNSTILE_SECRET_KEY))
    return json({}, 503);

  let data;
  try {
    const raw = await request.text();
    if (raw.length > 12000) return json({}, 413);
    data = JSON.parse(raw);
  } catch {
    return json({}, 400);
  }
  const { id, email, topic, message, turnstileToken } = data || {};
  if (
    typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    typeof email !== "string" || email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
    !topics.has(topic) || typeof message !== "string" || !message.trim() || message.length > 1800
  ) return json({}, 400);

  if (controls.allow) {
    try {
      if (!(await controls.allow())) return json({}, 429);
    } catch {
      return json({}, 503);
    }
  }

  if (TURNSTILE_SECRET_KEY) {
    if (typeof turnstileToken !== "string" || !turnstileToken || turnstileToken.length > 2048)
      return json({}, 403);
    try {
      const form = new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: turnstileToken, idempotency_key: id });
      const ip = request.headers.get("cf-connecting-ip");
      if (ip) form.set("remoteip", ip);
      const check = await send("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST", body: form, signal: AbortSignal.timeout(8000),
      });
      const result = check.ok && await check.json();
      if (!result?.success || (controls.requireTurnstile &&
          result.hostname !== new URL(request.url).hostname)) return json({}, 403);
    } catch {
      return json({}, 502);
    }
  }

  if (!controls.allow) {
    const now = Date.now();
    for (const [key, limit] of limits) if (limit.until <= now) limits.delete(key);
    const key = request.headers.get("cf-connecting-ip") || "shared";
    const limit = limits.get(key) || { count: 0, until: now + 600000 };
    if (limit.count >= 5) return json({}, 429);
    limit.count++;
    limits.set(key, limit);
  }

  const reference = "BL-" + id.split("-")[0].toUpperCase();
  const deliver = async (stage, mail) => {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": "branchline-support/" + id + "/" + stage,
      },
      body: JSON.stringify({ from: SUPPORT_FROM_EMAIL, ...mail }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Mail provider rejected the message.");
  };

  try {
    await deliver("acknowledge", {
      to: [email],
      reply_to: SUPPORT_TEAM_EMAIL,
      subject: "We received your request · " + reference,
      text: `Hi,\n\nThanks for contacting Branchline. We received your request about ${topic.toLowerCase()}. Your reference is ${reference}. A member of our team will reply to this email.\n\nIf you have more details to share, reply here. Never send wallet recovery phrases or private keys.\n\nBranchline Support`,
      html: emailFrame("Support request received", "We’re on it.", `<p style="font-size:16px;line-height:1.7;color:#555665">Thanks for contacting us. We received your request about <strong>${escapeHtml(topic.toLowerCase())}</strong>. Our team will reply to this email.</p><div style="margin:28px 0;padding:18px 20px;background:#f5f5fa;border-radius:12px"><span style="color:#777989;font-size:13px">Your reference</span><br><strong style="font-size:18px;letter-spacing:.3px">${reference}</strong></div><p style="font-size:14px;line-height:1.7;color:#666875">Need to add details? Reply to this email and include your reference.</p>`),
    });
    await deliver("team", {
      to: [SUPPORT_TEAM_EMAIL],
      reply_to: email,
      subject: reference + " — " + topic,
      text: `Reference: ${reference}\nTopic: ${topic}\nReply email: ${email}\n\n${message.trim()}`,
      html: emailFrame("New support request", escapeHtml(topic), `<p style="color:#666875">Reference: <strong>${reference}</strong><br>Reply email: <strong>${escapeHtml(email)}</strong></p><div style="padding:20px;background:#f5f5fa;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6">${escapeHtml(message.trim())}</div>`),
    });
    return json({ sent: true }, 200);
  } catch {
    return json({}, 502);
  }
}
