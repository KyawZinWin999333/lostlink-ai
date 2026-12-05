import { api } from "./api.js";
import assets from "virtual:lostlink-assets";
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/"))
      return api(
        request,
        env.DB,
        request.headers.get("oai-authenticated-user-id"),
      );
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    const asset = assets[path === "/" ? "/index.html" : path];
    if (!asset) return new Response("Page unavailable", { status: 404 });
    return new Response(
      request.method === "HEAD"
        ? null
        : Uint8Array.from(atob(asset.data), (s) => s.charCodeAt(0)),
      {
        headers: {
          "Content-Type": asset.mime,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": path.startsWith("/assets/")
            ? "private,max-age=31536000,immutable"
            : "private,no-cache",
        },
      },
    );
  },
};
