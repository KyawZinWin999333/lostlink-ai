import { apply, DeskError, people, seed, view, visible } from "./desk.js";
import { upgradeDesk } from "./channels.js";
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
const select = "SELECT version,data FROM desks WHERE space=?";
function unpackPhoto(photo) {
  if (!photo) return null;
  if (typeof photo !== "string" || photo.length > 600000)
    throw new DeskError(413, "Choose a smaller photo.");
  const m = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(
    photo,
  );
  if (!m) throw new DeskError(400, "Choose a JPEG, PNG or WebP photo.");
  let b;
  try {
    b = Uint8Array.from(atob(m[2]), (v) => v.charCodeAt(0));
  } catch {
    throw new DeskError(400, "Invalid image.");
  }
  const sig = String.fromCharCode(...b.slice(0, 12));
  if (
    !(
      (m[1] === "jpeg" && b[0] === 255 && b[1] === 216 && b[2] === 255) ||
      (m[1] === "png" && b[0] === 137 && sig.slice(1, 4) === "PNG") ||
      (m[1] === "webp" && sig.startsWith("RIFF") && sig.endsWith("WEBP"))
    )
  )
    throw new DeskError(400, "Unsupported photo contents.");
  return { data: b.buffer, type: "image/" + m[1] };
}
export async function api(req, db, space) {
  try {
    if (!space)
      return json({ error: "Sign in to open your private preview." }, 401);
    const url = new URL(req.url),
      path = url.pathname;
    if (
      req.method === "POST" &&
      req.headers.get("Origin") &&
      req.headers.get("Origin") !== url.origin
    )
      return json({ error: "Origin unavailable." }, 403);
    const u = people.find(
      (p) => p.id === (url.searchParams.get("as") || "maya"),
    );
    if (!u) throw new DeskError(400, "Unknown demo account.");
    let row = await db.prepare(select).bind(space).first();
    if (!row) {
      await db
        .prepare(
          "INSERT OR IGNORE INTO desks(space,version,data) VALUES(?,1,?)",
        )
        .bind(space, JSON.stringify(seed()))
        .run();
      row = await db.prepare(select).bind(space).first();
    }
    const s = upgradeDesk(JSON.parse(row.data));
    if (path === "/api/desk" && req.method === "GET")
      return json(view(s, u, row.version));
    if (path.startsWith("/api/photos/") && req.method === "GET") {
      const r = s.reports.find((x) => x.image === path && visible(s, x, u));
      if (!r) return json({ error: "Photo unavailable." }, 404);
      const photo = await db
        .prepare(
          "SELECT data,content_type FROM report_photos WHERE space=? AND id=?",
        )
        .bind(space, path)
        .first();
      if (!photo) return json({ error: "Photo unavailable." }, 404);
      return new Response(new Uint8Array(photo.data), {
        headers: {
          "Content-Type": photo.content_type,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path !== "/api/desk" || req.method !== "POST")
      return json({ error: "Unknown route." }, 404);
    if (!req.headers.get("Content-Type")?.startsWith("application/json"))
      return json({ error: "Use JSON." }, 415);
    const raw = await req.text();
    if (raw.length > 640000) throw new DeskError(413, "Upload is too large.");
    let a;
    try {
      a = JSON.parse(raw);
    } catch {
      throw new DeskError(400, "Invalid request.");
    }
    if (!a || typeof a !== "object" || a.revision !== row.version)
      throw new DeskError(409, "Your board changed. Refresh and try again.");
    const photo = unpackPhoto(a.photo);
    if (photo && !["report", "edit"].includes(a.type))
      throw new DeskError(400, "Photo unavailable.");
    const result = await apply(s, u, a);
    const serialized = JSON.stringify(s);
    if (serialized.length > 1450000)
      throw new DeskError(413, "This preview has reached its storage limit.");
    const writes = [];
    if (photo)
      writes.push(
        db
          .prepare(
            "INSERT INTO report_photos(space,id,content_type,data) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM desks WHERE space=? AND version=?)",
          )
          .bind(
            space,
            result.photo,
            photo.type,
            photo.data,
            space,
            row.version,
          ),
      );
    writes.push(
      db
        .prepare(
          "UPDATE desks SET data=?,version=version+1 WHERE space=? AND version=?",
        )
        .bind(serialized, space, row.version),
    );
    const changes = await db.batch(writes);
    if (changes.at(-1).meta.changes !== 1)
      throw new DeskError(409, "Your board changed. Refresh and try again.");
    return json({ desk: view(s, u, row.version + 1), result });
  } catch (e) {
    if (e instanceof DeskError) return json({ error: e.message }, e.status);
    console.error("LostLink database request failed", e.name);
    return json(
      { error: "Could not load the recovery desk. Please try again." },
      500,
    );
  }
}
