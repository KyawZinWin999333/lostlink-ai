// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { api } from "../server/api.js";
import { localDb } from "../server/local-db.mjs";
import { classify } from "../server/matching.js";

describe("isolated recovery desks", () => {
  let db: ReturnType<typeof localDb>;
  beforeEach(() => {
    db = localDb(":memory:");
  });
  afterEach(() => db.close());
  async function get(as = "maya", space = "test", path = "/api/desk") {
    return api(
      new Request("https://lostlink.test" + path + "?as=" + as),
      db,
      space,
    );
  }
  async function read(as = "maya", space = "test") {
    return (await get(as, space)).json();
  }
  async function post(
    as: string,
    data: Record<string, unknown>,
    rev?: number,
    space = "test",
  ) {
    const revision = rev ?? (await read(as, space)).revision;
    return api(
      new Request("https://lostlink.test/api/desk?as=" + as, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...data, revision }),
      }),
      db,
      space,
    );
  }
  const sample = {
    type: "report",
    kind: "found",
    title: "钥匙圈",
    description: "一把挂在蓝色钥匙圈上的钥匙。",
    location: "图书馆",
    scope: "campus",
    language: "zh",
    date: "2026-12-05",
    clue: "only a reviewer sees this",
  };
  it("classifies multilingual reports and explains a real cross-language pair", async () => {
    expect(classify("Dompet kulit hitam")).toBe("wallet");
    expect(classify("黑色钱包")).toBe("wallet");
    const d = await read();
    expect(d.matches[0]).toMatchObject({
      lost: "w1",
      found: "w2",
      reasons: ["category", "colour", "location", "date"],
    });
    expect(JSON.stringify(d)).not.toContain("star sticker");
    expect((await get("maya", "")).status).toBe(401);
  });
  it("protects community reports, photos, proof and membership review", async () => {
    const jpg = "data:image/jpeg;base64,/9j/2Q==";
    const out = await (await post("amir", { ...sample, photo: jpg })).json();
    const r = out.desk.reports[0];
    expect(r.title).toBe(sample.title);
    expect((await get("maya", "test", r.image)).status).toBe(200);
    expect((await get("priya", "test", r.image)).status).toBe(404);
    expect((await read("priya")).reports.some((x: any) => x.id === r.id)).toBe(
      false,
    );
    expect((await post("priya", sample)).status).toBe(403);
    await post("priya", { type: "join" });
    expect(
      (await post("maya", { type: "admit", user: "priya", approve: true }))
        .status,
    ).toBe(403);
    await post("desk", { type: "admit", user: "priya", approve: true });
    expect((await get("priya", "test", r.image)).status).toBe(200);
    expect((await get("priya", "other", r.image)).status).toBe(404);
    expect(
      (await post("priya", { ...sample, type: "edit", id: r.id })).status,
    ).toBe(409);
  });
  it("lets two different participants recover a wallet and prevents replay", async () => {
    const output = await (
      await post("maya", {
        type: "claim",
        lost: "w1",
        found: "w2",
        proof: "A blue library card with a star sticker",
      })
    ).json();
    const id = output.result.claim;
    expect(id).toBeTruthy();
    expect((await read("priya")).claims).toHaveLength(0);
    expect(
      (await post("maya", { type: "review", id, approve: true })).status,
    ).toBe(403);
    expect(
      (await post("amir", { type: "review", id, approve: true })).status,
    ).toBe(200);
    expect((await post("maya", { type: "confirm", id })).status).toBe(403);
    const { result } = await (await post("maya", { type: "issue", id })).json();
    expect(result.code).toMatch(/^[0-9A-F]{10}$/);
    expect(JSON.stringify(await read("amir"))).not.toContain(result.code);
    expect(
      (
        await (
          await post("amir", { type: "redeem", id, code: "incorrect" })
        ).json()
      ).result.error,
    ).toBeTruthy();
    expect(
      (await post("amir", { type: "redeem", id, code: result.code })).status,
    ).toBe(200);
    expect(
      (await post("amir", { type: "redeem", id, code: result.code })).status,
    ).toBe(403);
    await post("maya", { type: "confirm", id });
    const end = await read();
    expect(end.claims[0].status).toBe("returned");
    expect(
      end.reports.filter((x: any) => x.status === "returned"),
    ).toHaveLength(2);
    expect((await read("maya", "another-preview")).claims).toHaveLength(0);
  });
  it("keeps cross-scope items apart and protects against stale saves", async () => {
    const initial = await read("amir");
    const item = {
      ...sample,
      title: "Black wallet",
      description: "Black leather wallet",
      location: "Central Library",
    };
    const { result } = await (
      await post("amir", item, initial.revision)
    ).json();
    expect((await post("amir", item, initial.revision)).status).toBe(409);
    expect(
      (await read()).matches.some((m: any) => m.found === result.report),
    ).toBe(false);
    expect(
      (
        await post("maya", {
          type: "claim",
          lost: "w1",
          found: result.report,
          proof: "proof details",
        })
      ).status,
    ).toBe(409);
  });
  it("allows a reviewed rejection and enforces one-time code retry and expiry", async () => {
    const claim = async () =>
      (
        await (
          await post("maya", {
            type: "claim",
            lost: "w1",
            found: "w2",
            proof: "Private identifying feature",
          })
        ).json()
      ).result.claim;
    const rejected = await claim();
    await post("amir", { type: "review", id: rejected, approve: false });
    expect((await read()).claims[0].status).toBe("rejected");
    const id = await claim();
    await post("amir", { type: "review", id, approve: true });
    const first = (await (await post("maya", { type: "issue", id })).json())
      .result.code;
    for (let i = 0; i < 5; i++)
      await post("amir", { type: "redeem", id, code: "bad" });
    expect(
      (await post("amir", { type: "redeem", id, code: first })).status,
    ).toBe(409);
    const newCode = (await (await post("maya", { type: "issue", id })).json())
      .result.code;
    expect(newCode).not.toBe(first);
    const row = db
      .prepare("SELECT data FROM desks WHERE space=?")
      .bind("test")
      .first();
    const s = JSON.parse(row.data);
    s.claims[0].expires = new Date(0).toISOString();
    db.prepare("UPDATE desks SET data=? WHERE space=?")
      .bind(JSON.stringify(s), "test")
      .run();
    expect(
      (await post("amir", { type: "redeem", id, code: newCode })).status,
    ).toBe(409);
  });
});
