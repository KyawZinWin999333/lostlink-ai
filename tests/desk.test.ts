// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { api } from "../server/api.js";
import { localDb } from "../server/local-db.mjs";
import { classify, compare, finderMatches } from "../server/matching.js";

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
    state: "Selangor",
    area: "Shah Alam",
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
      reasons: ["category", "colour", "location", "area", "date"],
    });
    expect(JSON.stringify(d)).not.toContain("star sticker");
    expect((await get("maya", "")).status).toBe(401);
  });
  it("matches an uncategorised item to its older misclassified counterpart on both desks", () => {
    const lost = {
      id: "lost-belt", owner: "owner", kind: "lost", title: "Black belt",
      description: "Blackk", category: "other", status: "open", scope: "public",
      state: "Kedah", area: "Alor setar", location: "University library", date: "2026-12-07",
    };
    const found = {
      ...lost, id: "found-belt", owner: "finder", kind: "found", title: "Black Leather Belt",
      description: "Black belt found in the hostel", category: "wallet",
      area: "Alor Setar", location: "AIU", date: "2026-12-08",
    };
    expect(classify(found.title + " " + found.description)).toBe("other");
    expect(classify("Black leather wallet")).toBe("wallet");
    const pair = compare(lost, found);
    expect(pair).toMatchObject({ lost: lost.id, found: found.id });
    expect(pair.reasons).toContain("itemName");
    expect(finderMatches([lost, found], found.owner)).toEqual([pair]);
    expect(compare(lost, { ...found, title: "Black leather wallet" })).toBeNull();
    expect(compare({ ...lost, title: "Black item" }, { ...found, title: "Black leather item" })).toBeNull();
    expect(compare(lost, { ...found, area: "Langkawi" })).toBeNull();
    expect(compare(lost, { ...found, date: "2026-11-01" })).toBeNull();
    expect(compare(lost, { ...found, scope: "private-campus" })).toBeNull();
    expect(compare(lost, { ...found, owner: lost.owner })).toBeNull();
    expect(compare(lost, { ...found, status: "returned" })).toBeNull();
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
    await post("priya", {
      type: "join",
      invite: (await read("desk")).invites.campus.token,
    });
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
    await post("amir", {
      type: "proposeMeeting",
      id,
      place: "Test reception",
      when: new Date(Date.now() + 86400000).toISOString(),
    });
    const proposal = (await read("maya")).meetings.find(
      (m: { claim: string }) => m.claim === id,
    ).proposal;
    await post("maya", { type: "acceptMeeting", id, proposal });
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
    await post("amir", {
      type: "proposeMeeting",
      id,
      place: "Test reception",
      when: new Date(Date.now() + 86400000).toISOString(),
    });
    const proposal = (await read("maya")).meetings.find(
      (m: { claim: string }) => m.claim === id,
    ).proposal;
    await post("maya", { type: "acceptMeeting", id, proposal });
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

  it("isolates created channels, membership review, photos and matching", async () => {
    const channelData = {
      type: "createChannel",
      name: "Lakeside Hospital",
      category: "hospital",
      state: "Johor",
      area: "Kulai",
    };
    const created = await (await post("priya", channelData)).json();
    const channel = created.result.channel;
    expect(
      created.desk.channels.find((c: any) => c.id === channel),
    ).toMatchObject({ joined: true, owner: "priya" });
    expect(
      (await post("desk", { ...channelData, name: "lakeside HOSPITAL" }))
        .status,
    ).toBe(409);
    const different = await (
      await post("desk", { ...channelData, state: "Selangor", area: "Klang" })
    ).json();
    expect(different.result.channel).not.toBe(channel);
    const item = {
      ...sample,
      scope: channel,
      state: "Johor",
      area: "Kulai",
      title: "Black wallet",
      description: "Black leather wallet",
      location: "Central Library",
    };
    const out = await (
      await post("priya", { ...item, photo: "data:image/jpeg;base64,/9j/2Q==" })
    ).json();
    const found = out.desk.reports[0];
    expect((await post("maya", item)).status).toBe(403);
    await post("maya", {
      type: "join",
      channel,
      invite: (await read("priya")).invites[channel].token,
    });
    expect(
      (await read("maya")).channels.find((c: any) => c.id === channel),
    ).toMatchObject({ pending: true, joined: false, requests: [] });
    expect(
      (await read("priya")).channels.find((c: any) => c.id === channel)
        .requests,
    ).toEqual(["maya"]);
    expect(
      (
        await post("desk", {
          type: "admit",
          channel,
          user: "maya",
          approve: true,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await post("priya", {
          type: "admit",
          channel,
          user: "maya",
          approve: false,
        })
      ).status,
    ).toBe(200);
    expect((await get("maya", "test", found.image)).status).toBe(404);
    await post("maya", {
      type: "join",
      channel,
      invite: (await read("priya")).invites[channel].token,
    });
    await post("priya", {
      type: "admit",
      channel,
      user: "maya",
      approve: true,
    });
    expect((await get("maya", "test", found.image)).status).toBe(200);
    const lost = (
      await (await post("maya", { ...item, kind: "lost", clue: "" })).json()
    ).result.report;
    const d = await read("maya");
    expect(
      d.matches.filter((m: any) => m.lost === lost).map((m: any) => m.found),
    ).toEqual([found.id]);
    expect(
      d.matches
        .filter((m: any) => m.lost === "w1")
        .every((m: any) => m.found !== found.id),
    ).toBe(true);
    const c = (
      await (
        await post("maya", {
          type: "claim",
          found: found.id,
          lost,
          proof: "The stitching is crimson",
        })
      ).json()
    ).result.claim;
    expect(JSON.stringify(await read("desk"))).not.toContain(
      "The stitching is crimson",
    );
    expect(
      (await post("desk", { type: "review", id: c, approve: true })).status,
    ).toBe(403);
    expect((await read("priya")).claims[0]).toMatchObject({
      canReview: true,
      clue: sample.clue,
    });
    expect((await read("maya")).claims[0].clue).toBeUndefined();
    expect(
      (await post("priya", { type: "review", id: c, approve: false })).status,
    ).toBe(200);
    expect(
      (
        await post("priya", {
          ...item,
          type: "edit",
          id: found.id,
          scope: "public",
        })
      ).status,
    ).toBe(409);
  });
  it("preserves existing campus reports, pending requests and unknown locations", async () => {
    await read();
    const getData = () =>
      JSON.parse(
        db.prepare("SELECT data FROM desks WHERE space=?").bind("test").first()
          .data,
      );
    const old = getData();
    delete old.channels;
    old.members = ["maya", "amir", "desk"];
    old.requests = ["priya"];
    for (const r of old.reports) {
      delete r.state;
      delete r.area;
    }
    old.reports.find((r: any) => r.id === "b1").location =
      "A different building";
    old.reports.find((r: any) => r.id === "w1").status = "returned";
    db.prepare("UPDATE desks SET data=? WHERE space=?")
      .bind(JSON.stringify(old), "test")
      .run();
    const before = await read("priya");
    expect(before.reports.some((r: any) => r.id === "b1")).toBe(false);
    expect(before.channels[0]).toMatchObject({ pending: true, joined: false });
    await post("desk", {
      type: "admit",
      channel: "campus",
      user: "priya",
      approve: true,
    });
    const updated = await read("priya");
    expect(updated.reports.find((r: any) => r.id === "b1")).toMatchObject({
      scope: "campus",
      state: "",
      area: "",
    });
    expect(updated.reports.find((r: any) => r.id === "w1")).toMatchObject({
      status: "returned",
      state: "Selangor",
    });
    expect(getData().channels[0].members).toContain("priya");
  });
  it("validates Malaysian location fields and ranks local matches without hiding cross-state ones", async () => {
    expect((await post("amir", { ...sample, state: "Invalid" })).status).toBe(
      400,
    );
    expect((await post("amir", { ...sample, area: " " })).status).toBe(400);
    expect(
      (await post("amir", { ...sample, state: "Labuan", area: "Victoria" }))
        .status,
    ).toBe(200);
    const a = {
      ...sample,
      id: "lost",
      kind: "lost",
      owner: "maya",
      category: "keys",
      status: "open",
    };
    const b = {
      ...a,
      id: "found",
      kind: "found",
      owner: "amir",
      title: "Keys",
      description: "House keys",
      location: "Library",
    };
    const local = compare(a, b),
      within = compare(a, { ...b, area: "Klang" }),
      across = compare(a, { ...b, state: "Johor" });
    expect(local.score).toBeGreaterThan(within.score);
    expect(within.score).toBeGreaterThan(across.score);
    expect(across.reasons).not.toContain("area");
  });
});
