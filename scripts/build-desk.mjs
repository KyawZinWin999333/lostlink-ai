import { build } from "vite";
import { rolldown } from "rolldown";
import fs from "node:fs/promises";
import path from "node:path";
const dir = "dist/client";
await build({
  mode: process.argv.includes("--live") ? "hosted" : "desk",
  build: { outDir: dir, emptyOutDir: true },
});
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const assets = {};
for (const name of await fs.readdir(dir, { recursive: true })) {
  const file = path.join(dir, name);
  if (!(await fs.stat(file)).isFile()) continue;
  assets["/" + name.split(path.sep).join("/")] = {
    mime: mime[path.extname(file)] || "application/octet-stream",
    data: (await fs.readFile(file)).toString("base64"),
  };
}
const bundle = await rolldown({
  input: "server/worker.js",
  plugins: [
    {
      name: "private-preview-assets",
      resolveId(id) {
        if (id === "virtual:lostlink-assets") return "\0lostlink-assets";
      },
      load(id) {
        if (id === "\0lostlink-assets")
          return "export default " + JSON.stringify(assets);
      },
    },
  ],
});
await bundle.write({ file: "dist/server/index.js", format: "esm" });
await bundle.close();
