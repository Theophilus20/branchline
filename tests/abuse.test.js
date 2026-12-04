import { test } from "node:test";
import assert from "node:assert/strict";
import { deploymentOrigin } from "../server/vercel.mjs";
import { productionControls } from "../server/abuse.mjs";

test("production wallet metadata matches the canonical www host", () => {
  for (const host of ["branchline.online", "www.branchline.online"])
    assert.equal(deploymentOrigin({ headers: { host } }), "https://www.branchline.online");
});

test("shared abuse control requires configuration and respects the counter result", async (t) => {
  const req = { headers: { "x-vercel-forwarded-for": "192.0.2.1" } };
  await assert.rejects(productionControls("assistant", req, {}).allow(), /protection/);
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const [command, script, keyCount, identity, shared, ttl, localLimit, sharedLimit] =
      JSON.parse(options.body);
    assert.equal(command, "EVAL");
    assert.match(script, /INCR/);
    assert.equal(keyCount, 2);
    assert.match(identity, /:[a-f0-9]{64}$/);
    assert.match(shared, /:total$/);
    assert.deepEqual([ttl, localLimit, sharedLimit], [120, 6, 120]);
    assert.equal(options.redirect, "error");
    return Response.json({ result: 0 });
  });
  const env = { ABUSE_REDIS_URL: "https://redis.example", ABUSE_REDIS_TOKEN: "test" };
  assert.equal(await productionControls("assistant", req, env).allow(), false);
});
