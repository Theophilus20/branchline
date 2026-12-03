const topics = new Set([
  "Payment status", "Wallet connection", "Liquidity or treasury", "Other question",
]);
const limits = new Map();
const json = (data, status) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function support(request, env, send = fetch) {
  if (request.method !== "POST") return json({}, 405);
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return json({}, 403);
  const { RESEND_API_KEY, SUPPORT_FROM_EMAIL, SUPPORT_TEAM_EMAIL } = env;
  if (!RESEND_API_KEY || !SUPPORT_FROM_EMAIL || !SUPPORT_TEAM_EMAIL)
    return json({}, 503);

  let data;
  try {
    const raw = await request.text();
    if (raw.length > 12000) return json({}, 413);
    data = JSON.parse(raw);
  } catch {
    return json({}, 400);
  }
  const { id, email, topic, message } = data || {};
  if (
    typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    typeof email !== "string" || email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
    !topics.has(topic) || typeof message !== "string" || !message.trim() || message.length > 1800
  ) return json({}, 400);

  const now = Date.now();
  for (const [key, limit] of limits) if (limit.until <= now) limits.delete(key);
  const key = request.headers.get("cf-connecting-ip") || "shared";
  const limit = limits.get(key) || { count: 0, until: now + 600000 };
  if (limit.count >= 5) return json({}, 429);
  limit.count++;
  limits.set(key, limit);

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
      subject: "We received your Branchline support request",
      text: "Thanks for contacting Branchline. Our support team can follow up by email. Your reference is " + reference + ".",
    });
    await deliver("team", {
      to: [SUPPORT_TEAM_EMAIL],
      reply_to: email,
      subject: reference + " — " + topic,
      text: message.trim(),
    });
    return json({ sent: true }, 200);
  } catch {
    return json({}, 502);
  }
}
