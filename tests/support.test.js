import { test } from "node:test";
import assert from "node:assert/strict";
import { support } from "../worker/support.js";

const env = {
  RESEND_API_KEY: "test",
  SUPPORT_FROM_EMAIL: "support@example.com",
  SUPPORT_TEAM_EMAIL: "team@example.com",
};
const origin = "https://branchline.example";
const payload = {
  id: "034be35b-6e50-406d-867f-28fec3b01e51",
  email: "customer@example.com",
  topic: "Payment status",
  message: "My payment is pending.",
};
function request({ host = origin, data = payload, ip = "test" } = {}) {
  return new Request(origin + "/api/support", {
    method: "POST",
    headers: { origin: host, "cf-connecting-ip": ip },
    body: JSON.stringify(data),
  });
}

test("support acknowledges the visitor before notifying the team", async () => {
  const sent = [];
  const response = await support(request(), env, async (_url, options) => {
    sent.push(JSON.parse(options.body));
    return new Response(null, { status: 200 });
  });
  assert.deepEqual(await response.json(), { sent: true });
  assert.deepEqual(sent.map((mail) => mail.to[0]), [
    payload.email,
    env.SUPPORT_TEAM_EMAIL,
  ]);
  assert.doesNotMatch(sent[0].text, /My payment/);
  assert.match(sent[0].html, /We’re on it/);
  assert.match(sent[1].html, /My payment is pending/);
  assert.equal(sent[1].reply_to, payload.email);
  assert.match(sent[1].text, /My payment is pending\./);
});

test("support verifies Cloudflare challenge before sending email", async () => {
  const calls = [];
  const guarded = { ...env, TURNSTILE_SECRET_KEY: "secret" };
  const send = async (url, options) => {
    calls.push(url);
    if (url.includes("siteverify")) {
      assert.equal(new URLSearchParams(options.body).get("response"), "proof");
      return Response.json({ success: true });
    }
    return new Response(null, { status: 200 });
  };
  assert.equal((await support(request(), guarded, send)).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await support(request({ data: { ...payload, turnstileToken: "proof" } }), guarded, send)).status, 200);
  assert.equal(calls.length, 3);
});

test("support reuses distinct delivery keys when team delivery needs retry", async () => {
  const keys = [];
  const send = async (_url, options) => {
    keys.push(options.headers["Idempotency-Key"]);
    return new Response(null, { status: keys.length === 2 ? 500 : 200 });
  };
  assert.equal((await support(request(), env, send)).status, 502);
  assert.equal((await support(request(), env, send)).status, 200);
  assert.notEqual(keys[0], keys[1]);
  assert.deepEqual(keys.slice(0, 2), keys.slice(2));
});

test("support rejects invalid requests and reports unavailable configuration", async () => {
  const send = () => assert.fail("No email should be sent");
  assert.equal((await support(request(), {}, send)).status, 503);
  assert.equal((await support(request({ host: "https://other.example" }), env, send)).status, 403);
  const data = { ...payload, email: "one@example.com,two@example.com" };
  assert.equal((await support(request({ data }), env, send)).status, 400);
});

test("public support fails closed before sending mail", async () => {
  const send = () => assert.fail("No email should be sent");
  const controls = { requireTurnstile: true, allow: async () => true };
  const guarded = { ...env, TURNSTILE_SECRET_KEY: "secret" };
  assert.equal((await support(request(), env, send, controls)).status, 503);
  assert.equal((await support(request(), guarded, send, {
    ...controls, allow: async () => false,
  })).status, 429);
  assert.equal((await support(request(), guarded, send, {
    ...controls, allow: async () => { throw Error("Unavailable"); },
  })).status, 503);
  const proof = request({ data: { ...payload, turnstileToken: "proof" } });
  const wrongHost = async (url) => {
    assert.match(url, /siteverify/);
    return Response.json({ success: true, hostname: "other.example" });
  };
  assert.equal((await support(proof, guarded, wrongHost, controls)).status, 403);
});
