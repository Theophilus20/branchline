// Package the Vite output in the module so wallet manifests and deep links
// stay public alongside the server-only model credential.
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
const assets = {};
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".json": "application/json",
  ".zip": "application/zip",
};
for (const file of await readdir("dist", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!file.isFile()) continue;
  const full = path.join(file.parentPath, file.name),
    key = "/" + path.relative("dist", full);
  if (key.startsWith("/server/") || key.startsWith("/.openai/")) continue;
  assets[key] = [
    mime[path.extname(key)] || "application/octet-stream",
    gzipSync(await readFile(full)).toString("base64"),
  ];
}
const entry = `import {assistant} from './worker/index.js';
import {support} from './worker/support.js';
const assets=${JSON.stringify(assets)};
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/support')return support(request,env);
 if(url.pathname==='/api/assistant')return assistant(request,env);
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 let key=url.pathname;
 if(['/docs','/support','/research','/privacy','/terms'].includes(key))return Response.redirect(url.origin+key+'/'+url.search,308);
 if(['/','/docs/','/support/','/research/','/privacy/','/terms/'].includes(key))key='/index.html';
 if(!Object.hasOwn(assets,key))return new Response('Page not found',{status:404});
 const [type,bytes]=assets[key];const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':key.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache'};
 if(request.method==='HEAD')return new Response(null,{headers});
 const binary=Uint8Array.from(atob(bytes),ch=>ch.charCodeAt(0));return new Response(new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip')),{headers});
}};`;
await mkdir("dist/server", { recursive: true });
await build({
  stdin: { contents: entry, resolveDir: process.cwd() },
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile: "dist/server/index.js",
  target: "es2022",
});
await mkdir("dist/.openai", { recursive: true });
await writeFile(
  "dist/.openai/hosting.json",
  await readFile(".openai/hosting.json"),
);
