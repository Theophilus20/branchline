import { rm } from "node:fs/promises";

await rm(new URL("../dist/tonconnect-manifest.json", import.meta.url), { force: true });
