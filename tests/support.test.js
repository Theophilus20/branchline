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
  assert.equal(sent[1].reply_to, payload.email);
  assert.equal(sent[1].text, payload.message);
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
