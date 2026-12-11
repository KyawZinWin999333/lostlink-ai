// @vitest-environment node
import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const pg = new PGlite();
const ids = Object.fromEntries(
  ["owner", "finder", "member", "outsider"].map((label) => [
    label,
    crypto.randomUUID(),
  ]),
);
beforeAll(async () => {
  // Stand-ins for the Supabase-managed auth and storage catalogues. All application
  // tables, row policies, triggers and both public RPCs come from the release SQL.
  await pg.exec(`
   create role anon; create role authenticated; create role service_role;
   create schema auth; create schema storage;
   create table auth.users(id uuid primary key,raw_user_meta_data jsonb,deleted_at timestamptz);
   create function auth.uid() returns uuid language sql stable as
     $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
   create function storage.foldername(p text) returns text[] language sql immutable as
     $$ select (string_to_array(p,'/'))[1:array_length(string_to_array(p,'/'),1)-1] $$;
   grant usage on schema auth,storage to authenticated,anon;
   grant select,insert,delete on storage.objects to authenticated;
   alter table storage.objects enable row level security;
 `);
  const legacy = crypto.randomUUID();
  await pg.query("insert into auth.users (id,raw_user_meta_data) values ($1,$2)", [
    legacy, JSON.stringify({ name: "Early member", preferred_language: "ms-MY" }),
  ]);
  for (const file of readdirSync("supabase/migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    if (file.endsWith("_report_analysis_and_recovery_audit.sql")) {
      await pg.query(
        "insert into public.reports(reporter_id,report_type,title,description_original) values($1,'lost','Botol','Botol hijau')",
        [legacy],
      );
    }
    await pg.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  expect((await pg.query("select full_name, preferred_language, role from public.profiles where id=$1", [legacy])).rows)
    .toEqual([{full_name: "Early member", preferred_language: "ms-MY", role: "user"}]);
  expect((await pg.query("select a.detected_language, a.attributes from public.report_ai_analysis a join public.reports r on r.id=a.report_id where r.reporter_id=$1", [legacy])).rows)
    .toEqual([{detected_language:"ms-MY", attributes:{category:"bottle", inferred_category:"bottle", declared_language:"en", colours:["green"]}}]);
  for (const [name, id] of Object.entries(ids))
    await pg.query("insert into auth.users values ($1,$2)", [
      id,
      JSON.stringify({ full_name: name }),
    ]);
  await pg.exec("set role authenticated");
}, 30000);
afterAll(() => pg.close());
async function user(actor: string) {
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
    ids[actor],
  ]);
}
async function act(actor: string, action: Record<string, unknown>) {
  await user(actor);
  const rows = await pg.query<{ v: any }>(
    "select public.lostlink_apply($1::jsonb) v",
    [JSON.stringify({ requestId: crypto.randomUUID(), ...action })],
  );
  return rows.rows[0].v;
}
async function view(actor: string) {
  await user(actor);
  return (await pg.query<{ v: any }>("select public.lostlink_snapshot() v"))
    .rows[0].v;
}
const details = {
  title: "Black wallet",
  description: "Black leather wallet by library door",
  language: "en",
  date: "2026-12-06",
  state: "Selangor",
  area: "Shah Alam",
  location: "Library",
  category: "wallet",
};
it("creates a member-run channel, isolates private photos and completes a recovery across real database identities", async () => {
  const create = {
    type: "createChannel",
    name: "Library lost and found",
    description: "",
    category: "school",
    state: "Selangor",
    area: "Shah Alam",
    requestId: crypto.randomUUID(),
  };
  const { channel } = await act("member", create);
  expect((await act("member", create)).channel).toBe(channel);
  for (const actor of ["owner", "finder"]) {
    await act(actor, {
      type: "join",
      channel,
      invite: (await view("member")).invites[channel].token,
    });
    await expect(
      act("outsider", {
        type: "admit",
        channel,
        user: ids[actor],
        approve: true,
      }),
    ).rejects.toThrow();
    await act("member", {
      type: "admit",
      channel,
      user: ids[actor],
      approve: true,
    });
  }
  const found = crypto.randomUUID(),
    lost = crypto.randomUUID();
  await user("finder");
  const photo = [ids.finder, found, crypto.randomUUID() + ".jpg"].join("/");
  await pg.query(
    "insert into storage.objects(bucket_id,name) values ('report-images',$1)",
    [photo],
  );
  await act("finder", {
    ...details,
    id: found,
    kind: "found",
    scope: channel,
    type: "report",
    imagePath: photo,
    question: "Which card?",
    clue: "Star sticker",
  });
  await act("owner", {
    ...details,
    id: lost,
    kind: "lost",
    scope: channel,
    type: "report",
  });
  const publicFound = crypto.randomUUID();
  await act("finder", {
    ...details,
    id: publicFound,
    kind: "found",
    scope: "public",
    type: "report",
  });
  await act("outsider", {
    type: "join",
    channel,
    invite: (await view("member")).invites[channel].token,
  });
  const blocked = await view("outsider");
  expect(blocked.reports.map((r: any) => r.id)).not.toContain(found);
  expect(
    (await pg.query("select name from storage.objects where name=$1", [photo]))
      .rows,
  ).toHaveLength(0);
  const allowed = await view("owner");
  expect(allowed.reports.find((r: any) => r.id === found)).toMatchObject({
    question: "Which card?",
    clue: null,
    image: photo,
  });
  expect(
    (await pg.query("select name from storage.objects where name=$1", [photo]))
      .rows,
  ).toHaveLength(1);
  const input = {
    type: "claim",
    found,
    lost,
    proof: "Star on my bank card",
    score: 95,
    reasons: ["category", "area"],
  };
  await expect(
    act("owner", { ...input, found: publicFound }),
  ).rejects.toThrow();
  const { claim } = await act("owner", input);
  expect((await view("outsider")).claims).toHaveLength(0);
  expect((await view("member")).claims[0]).toMatchObject({
    canReview: true,
    clue: "Star sticker",
  });
  await expect(
    act("owner", { type: "review", id: claim, approve: true }),
  ).rejects.toThrow();
  await act("finder", { type: "review", id: claim, approve: true });
  await expect(act("owner", { type: "confirm", id: claim })).rejects.toThrow();
  await expect(act("owner", { type: "issue", id: claim })).rejects.toThrow();
  await act("finder", {
    type: "proposeMeeting",
    id: claim,
    place: "Library entrance",
    when: new Date(Date.now() + 86400000).toISOString(),
  });
  const meeting = (await view("owner")).meetings.find(
    (m: any) => m.claim === claim,
  );
  expect((await view("outsider")).meetings).toHaveLength(0);
  await expect(
    act("finder", {
      type: "acceptMeeting",
      id: claim,
      proposal: meeting.proposal,
    }),
  ).rejects.toThrow();
  await act("owner", {
    type: "acceptMeeting",
    id: claim,
    proposal: meeting.proposal,
  });
  const { code } = await act("owner", { type: "issue", id: claim });
  expect(code).toMatch(/^[A-F0-9]{12}$/);
  for (let i = 0; i < 5; i++)
    expect(
      (await act("finder", { type: "redeem", id: claim, code: "incorrect" }))
        .error,
    ).toBeTruthy();
  await expect(
    act("finder", { type: "redeem", id: claim, code }),
  ).rejects.toThrow();
  const next = await act("owner", { type: "issue", id: claim });
  await act("finder", { type: "redeem", id: claim, code: next.code });
  await expect(
    act("finder", { type: "redeem", id: claim, code: next.code }),
  ).rejects.toThrow();
  await act("owner", { type: "confirm", id: claim });
  for (const actor of ["finder", "owner"]) {
    const out = await view(actor);
    expect(out.claims[0].status).toBe("returned");
    expect(
      out.reports.filter((r: any) => r.status === "returned"),
    ).toHaveLength(2);
    expect(JSON.stringify(out)).not.toContain(next.code);
  }
});
it("keeps legacy reports, detects stale edits and refuses anonymous writes", async () => {
  await user("finder");
  const id = crypto.randomUUID();
  const input = {
    ...details,
    id,
    type: "report",
    kind: "lost",
    scope: "public",
  };
  await act("finder", input);
  const report = (await view("finder")).reports.find((r: any) => r.id === id);
  await act("finder", {
    ...input,
    type: "edit",
    title: "Updated wallet",
    expected: report.updated,
  });
  await expect(
    act("finder", { ...input, type: "edit", expected: report.updated }),
  ).rejects.toThrow();
  await pg.query(
    "insert into public.reports(reporter_id,report_type,title,description_original) values($1,'lost','Older report','Original details')",
    [ids.finder],
  );
  expect(
    (await view("finder")).reports.find((r: any) => r.title === "Older report"),
  ).toMatchObject({ state: "", scope: "public" });
  await pg.exec("set role anon");
  await expect(pg.query("select public.lostlink_snapshot()")).rejects.toThrow();
  await pg.exec("set role authenticated");
});

it("requires physical counter receipt, the assigned staff member, an approved claim and owner confirmation", async () => {
  const { channel } = await act("member", {
    type: "createChannel",
    name: "Pickup campus",
    category: "university",
    description: "",
    state: "Selangor",
    area: "Shah Alam",
  });
  const point = crypto.randomUUID();
  await pg.exec("reset role");
  await pg.query(
    "insert into private.collection_points(id,community_id,staff_id,name,address,hours,state,town) values($1,$2,$3,'Practice counter','Ground floor','Weekdays 9–5','Selangor','Shah Alam')",
    [point, channel, ids.member],
  );
  await pg.exec("set role authenticated");
  for (const actor of ["owner", "finder"]) {
    await act(actor, {
      type: "join",
      channel,
      invite: (await view("member")).invites[channel].token,
    });
    await act("member", {
      type: "admit",
      channel,
      user: ids[actor],
      approve: true,
    });
  }
  const found = crypto.randomUUID(),
    lost = crypto.randomUUID();
  await expect(
    act("finder", {
      ...details,
      type: "report",
      kind: "found",
      id: found,
      scope: "public",
      point,
    }),
  ).rejects.toThrow();
  await act("finder", {
    ...details,
    type: "report",
    kind: "found",
    id: found,
    scope: channel,
    point,
  });
  await act("owner", {
    ...details,
    type: "report",
    kind: "lost",
    id: lost,
    scope: channel,
  });
  expect((await view("outsider")).points).toHaveLength(0);
  expect((await view("owner")).pickups).toHaveLength(0);
  const { claim } = await act("owner", {
    type: "claim",
    lost,
    found,
    proof: "Marked blue card",
    score: 98,
    reasons: ["category"],
  });
  await act("finder", { type: "review", id: claim, approve: true });
  await expect(act("owner", { type: "issue", id: claim })).rejects.toThrow();
  await expect(
    act("finder", { type: "receiveDropoff", found, point }),
  ).rejects.toThrow();
  await act("member", { type: "receiveDropoff", found, point });
  await expect(
    act("finder", { type: "cancelDropoff", found }),
  ).rejects.toThrow();
  await expect(
    act("finder", {
      type: "proposeMeeting",
      id: claim,
      place: "Exit gate",
      when: new Date(Date.now() + 86400000).toISOString(),
    }),
  ).rejects.toThrow();
  expect(
    (await view("member")).pickups.find((d: any) => d.found === found)
      .releaseClaim,
  ).toBe(claim);
  expect(
    (await view("owner")).pickups.find((d: any) => d.found === found)
      .releaseClaim,
  ).toBeNull();
  const { code } = await act("owner", { type: "issue", id: claim });
  await expect(
    act("finder", { type: "redeem", id: claim, code }),
  ).rejects.toThrow();
  await expect(
    act("outsider", { type: "redeem", id: claim, code }),
  ).rejects.toThrow();
  expect(
    (await act("member", { type: "redeem", id: claim, code: "wrong" })).error,
  ).toBeTruthy();
  await act("member", { type: "redeem", id: claim, code });
  await expect(
    act("member", { type: "redeem", id: claim, code }),
  ).rejects.toThrow();
  await act("owner", { type: "confirm", id: claim });
  expect(
    (await view("owner")).claims.find((c: any) => c.id === claim).status,
  ).toBe("returned");
  await pg.exec("reset role");
  expect(
    (
      await pg.query(
        "select received_by,released_by from private.collection_custody where found_id=$1",
        [found],
      )
    ).rows[0],
  ).toEqual({ received_by: ids.member, released_by: ids.member });
  await pg.exec("set role authenticated");
});

it("requires a current invite plus approval and keeps private conversations between claim participants", async () => {
  const created = await act("member", {
    type: "createChannel",
    name: "Invitation test desk",
    category: "company",
    description: "",
    area: "Kulai",
    state: "Johor",
  });
  const channel = created.channel;
  const first = (await view("member")).invites[channel].token;
  expect((await view("outsider")).invites[channel]).toBeUndefined();
  await expect(
    act("outsider", { type: "renewInvite", channel }),
  ).rejects.toThrow();
  await expect(act("outsider", { type: "join", channel })).rejects.toThrow();
  await expect(
    pg.query(
      "insert into public.community_members(community_id,user_id) values($1,$2)",
      [channel, ids.outsider],
    ),
  ).rejects.toThrow();
  await act("member", { type: "renewInvite", channel });
  const next = (await view("member")).invites[channel].token;
  expect(next).not.toEqual(first);
  await expect(
    act("outsider", { type: "join", channel, invite: first }),
  ).rejects.toThrow();
  for (const role of ["owner", "finder", "outsider"])
    await act(role, { type: "join", channel, invite: next });
  for (const role of ["owner", "finder"])
    await act("member", {
      type: "admit",
      channel,
      user: ids[role],
      approve: true,
    });
  const found = crypto.randomUUID(),
    lost = crypto.randomUUID();
  await act("finder", {
    ...details,
    type: "report",
    kind: "found",
    scope: channel,
    id: found,
  });
  await act("owner", {
    ...details,
    type: "report",
    kind: "lost",
    scope: channel,
    id: lost,
  });
  expect(
    (await view("outsider")).reports.some((r: any) => r.id === found),
  ).toBe(false);
  const initial = {
    type: "claim",
    lost,
    found,
    proof: "Personal mark underneath",
    message: "Hello, can we arrange pickup?",
    score: 98,
    reasons: ["category"],
  };
  const { claim } = await act("owner", initial);
  const reply = {
    type: "message",
    id: claim,
    body: "Yes, I have your item.",
    requestId: crypto.randomUUID(),
  };
  await act("finder", reply);
  await act("finder", reply);
  const expected = [initial.message, reply.body];
  for (const actor of ["owner", "finder"])
    expect(
      (await view(actor)).messages
        .filter((m: any) => m.claim === claim)
        .map((m: any) => m.body),
    ).toEqual(expected);
  for (const actor of ["member", "outsider"]) {
    expect(
      (await view(actor)).messages.some((m: any) => m.claim === claim),
    ).toBe(false);
    await expect(
      act(actor, { type: "message", id: claim, body: "hello" }),
    ).rejects.toThrow();
  }
  await act("finder", { type: "review", id: claim, approve: false });
  await expect(
    act("owner", { type: "message", id: claim, body: "after close" }),
  ).rejects.toThrow();
  await act("member", { type: "revokeInvite", channel });
  await expect(
    act("finder", { type: "join", channel, invite: next }),
  ).rejects.toThrow();
  expect((await view("finder")).reports.some((r: any) => r.id === found)).toBe(
    true,
  );
  await act("member", { type: "renewInvite", channel });
  const expired = (await view("member")).invites[channel].token;
  await pg.exec("reset role");
  await pg.query(
    "update private.channel_invites set expires_at=now()-interval '1 hour' where channel_id=$1",
    [channel],
  );
  await pg.exec("set role authenticated");
  await expect(
    act("outsider", { type: "join", channel, invite: expired }),
  ).rejects.toThrow();
});

it("verifies the production table workflow using temporary accounts and both collection routes", async () => {
  await pg.exec("reset role");
  try {
    await pg.exec(readFileSync("supabase/tests/verify_tables.sql", "utf8"));
  } finally {
    await pg.exec("rollback; set role authenticated");
  }
}, 30000);

it("keeps a single owner read receipt for a visible private match across desk sessions", async () => {
  const { channel } = await act("owner", {
    type: "createChannel", name: "Paing and Kaung Thiha notification test", category: "school",
    description: "", state: "Selangor", area: "Shah Alam",
  });
  await act("finder", { type: "join", channel, invite: (await view("owner")).invites[channel].token });
  await act("owner", { type: "admit", channel, user: ids.finder, approve: true });
  const lost = crypto.randomUUID(), found = crypto.randomUUID();
  await act("owner", { ...details, type: "report", id: lost, kind: "lost", scope: channel });
  // The finder submits after the owner has left the desk.
  await act("finder", { ...details, type: "report", id: found, kind: "found", scope: channel });
  const key = lost + "/" + found;
  const open = () => pg.query("select public.lostlink_open_match($1,$2)", [lost, found]);
  expect((await view("owner")).openedMatches).not.toContain(key);
  await user("finder");
  await expect(open()).rejects.toThrow("unavailable");
  await user("owner");
  await open();
  await open();
  expect((await view("outsider")).openedMatches).not.toContain(key);
  expect((await view("owner")).openedMatches.filter((k: string) => k === key)).toHaveLength(1);
  await pg.exec("reset role");
  await pg.query("update public.community_members set status='suspended' where community_id=$1 and user_id=$2", [channel,ids.owner]);
  await pg.exec("set role authenticated");
  expect((await view("owner")).openedMatches).not.toContain(key);
  await expect(open()).rejects.toThrow("unavailable");
});
