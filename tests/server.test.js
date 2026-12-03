import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { defaults, sourceFor } from "../src/engine.js";
const data = await mkdtemp(join(tmpdir(), "branchline-test-"));
async function start() {
  const child = spawn(process.execPath, ["server/index.mjs"], {
    env: { ...process.env, PORT: "0", BRANCHLINE_DATA: data },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [msg] = await once(child.stdout, "data");
  const port = msg.toString().match(/port (\d+)/)[1];
  return {
    url: "http://127.0.0.1:" + port,
    stop: async () => {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    },
  };
}
test("runtime compiles independently, enforces ownership and retains checkpoints after restart", async () => {
  let app = await start();
  try {
    const req = await fetch(app.url + "/v1/programs/compile", {
      method: "POST",
      headers: { "content-type": "application/json", origin: app.url },
      body: JSON.stringify({ source: sourceFor(defaults) }),
    });
    assert.equal(req.status, 200);
    assert.equal((await req.json()).nodes.length, 6);
    const cookie = req.headers.get("set-cookie").split(";")[0];
    const blocked = await fetch(app.url + "/v1/programs/compile", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://other.invalid",
      },
      body: "{}",
    });
    assert.equal(blocked.status, 403);
    const id = crypto.randomUUID(),
      sha = (await import("node:crypto"))
        .createHash("sha256")
        .update(cookie.split("=")[1])
        .digest("hex");
    const db = new DatabaseSync(join(data, "workflows.sqlite"));
    db.prepare(
      "INSERT INTO runs(id,owner,created,phase,source,quote) VALUES(?,?,?,?,?,?)",
    ).run(id, sha, Date.now(), "Simulated", sourceFor(defaults), "{}");
    db.close();
    await app.stop();
    app = await start();
    assert.equal((await fetch(app.url + "/v1/executions/" + id)).status, 404);
    const own = await fetch(app.url + "/v1/executions/" + id, {
      headers: { cookie },
    });
    assert.equal((await own.json()).id, id);
  } finally {
    await app.stop();
    await rm(data, { recursive: true, force: true });
  }
});
