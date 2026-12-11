import {
  pickupView,
  dropAction,
  isCounterStaff,
  directMeeting,
} from "./pickup.js";
import { classify, compare, finderMatches } from "./matching.js";
import geography from "../shared/malaysia.json" with { type: "json" };
import { upgradeDesk, channelTypes, channelView } from "./channels.js";
const states = [...geography.states, ...geography.territories];
export const people = [
  { id: "maya", name: "Maya Tan", initials: "MT", member: true },
  { id: "amir", name: "Amir Hakim", initials: "AH", member: true },
  { id: "priya", name: "Priya Nair", initials: "PN", member: false },
  {
    id: "desk",
    name: "Aina · Campus desk",
    initials: "AD",
    member: true,
    admin: true,
  },
];
export class DeskError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, text) => {
  throw new DeskError(status, text);
};
const dateOffset = (d) =>
  new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
function invitation() {
  return {
    token: crypto.randomUUID(),
    expires: new Date(Date.now() + 7 * 86400000).toISOString(),
  };
}
export function seed() {
  const data = [
    [
      "w1",
      "lost",
      "maya",
      "Dompet kulit hitam",
      "Dompet kulit hitam tertinggal dekat perpustakaan pusat.",
      "Perpustakaan Pusat",
      "ms",
      1,
      "public",
      "wallet",
      1,
    ],
    [
      "k1",
      "found",
      "priya",
      "Keys with a teal fob",
      "One silver house key with a teal fabric loop.",
      "Pasar Seni station",
      "en",
      1,
      "public",
      "keys",
      3,
    ],
    [
      "b1",
      "lost",
      "amir",
      "Canvas tote bag",
      "An ivory cotton tote with short handles.",
      "Campus café",
      "en",
      2,
      "campus",
      "bag",
      4,
    ],
    [
      "w2",
      "found",
      "amir",
      "Black leather wallet",
      "A small black leather wallet collected at the central library entrance.",
      "Central Library",
      "en",
      2,
      "public",
      "wallet",
      2,
    ],
    [
      "t1",
      "found",
      "maya",
      "绿色水瓶",
      "在体育馆旁边找到一个绿色保温水瓶。",
      "Sports hall",
      "zh",
      3,
      "campus",
      "bottle",
      5,
    ],
    [
      "e1",
      "lost",
      "priya",
      "Wireless earbuds",
      "White earbuds in a small charging case.",
      "KL Sentral",
      "en",
      4,
      "public",
      "earbuds",
      6,
    ],
  ];
  return upgradeDesk({
    invites: { campus: invitation() },
    messages: [],
    reports: data.map(
      ([
        id,
        kind,
        owner,
        title,
        description,
        location,
        language,
        days,
        scope,
        category,
        img,
      ]) => ({
        id,
        kind,
        owner,
        title,
        description,
        location,
        language,
        date: dateOffset(days),
        scope,
        category,
        image: "/items/" + img + ".webp",
        status: "open",
        question:
          id === "w2" ? "What is tucked inside the left card slot?" : "",
        clue: id === "w2" ? "A blue library card with a star sticker." : "",
        created: new Date(Date.now() - days * 86400000).toISOString(),
      }),
    ),
    claims: [],
    members: people.filter((p) => p.member).map((p) => p.id),
    requests: [],
  });
}
export function visible(s, r, u) {
  return (
    r.scope === "public" ||
    s.channels.some((ch) => ch.id === r.scope && ch.members.includes(u.id))
  );
}
function canReview(s, c, u) {
  if (c.owner === u.id) return false;
  if (c.finder === u.id) return true;
  return s.channels.some(
    (ch) =>
      ch.id === s.reports.find((r) => r.id === c.found)?.scope &&
      ch.owner === u.id,
  );
}
function matches(s, u) {
  const accessible = s.reports.filter(
    (r) => visible(s, r, u) && r.status === "open",
  );
  return accessible
    .filter((r) => r.owner === u.id && r.kind === "lost")
    .flatMap((l) =>
      accessible
        .filter((r) => r.kind === "found")
        .map((f) => compare(l, f))
        .filter(Boolean),
    )
    .sort((a, b) => b.score - a.score);
}
export function view(s, u, revision, roster = people) {
  const reports = s.reports
    .filter((r) => visible(s, r, u))
    .map(({ question, clue, ...r }) => ({
      ...r,
      ...(r.owner === u.id ? { question, clue } : {}),
    }));
  const pairs = matches(s, u).map((m) => ({
    ...m,
    question: s.reports.find((r) => r.id === m.found).question,
  }));
  const claims = s.claims
    .filter((c) => c.owner === u.id || c.finder === u.id || canReview(s, c, u))
    .map(({ hash, attempts, ...c }) => {
      const r = s.reports.find((r) => r.id === c.found);
      return {
        ...c,
        canReview: canReview(s, c, u),
        clue: canReview(s, c, u) ? r.clue : undefined,
      };
    });
  return {
    ...pickupView(s, u),
    revision,
    actor: u.id,
    channels: s.channels.map((ch) => channelView(ch, u.id)),
    people: roster.map(({ id, name, initials }) => ({ id, name, initials })),
    reports,
    invites: Object.fromEntries(
      s.channels
        .filter((ch) => ch.owner === u.id && s.invites?.[ch.id])
        .map((ch) => [ch.id, s.invites[ch.id]]),
    ),
    messages: (s.messages || []).filter((m) =>
      claims.some(
        (c) =>
          c.id === m.claim &&
          [c.finder, c.owner].includes(u.id) &&
          reports.some((r) => r.id === c.found),
      ),
    ),
    finderMatches: finderMatches(reports, u.id),
    openedMatches: pairs.map(m => m.lost + "/" + m.found)
      .filter(key => s.openedMatches?.[u.id]?.includes(key)),
    matches: pairs,
    claims,
  };
}
function string(x, max, min = 0) {
  if (typeof x !== "string" || x.trim().length < min || x.trim().length > max)
    fail(400, "Check the required fields and their length.");
  return x.trim();
}
const allowed = (v, values) =>
  values.includes(v) ? v : fail(400, "Invalid field value.");
const digest = async (text) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
export async function apply(s, u, a) {
  const now = new Date().toISOString();
  if (a.type === "openMatch") {
    if (!matches(s, u).some(m => m.lost === a.lost && m.found === a.found))
      fail(404, "This match is unavailable.");
    const key = a.lost + "/" + a.found;
    s.openedMatches ??= {};
    const seen = s.openedMatches[u.id] ??= [];
    if (!seen.includes(key)) seen.push(key);
    return {};
  }
  const report = (id) => s.reports.find((r) => r.id === id);
  if (["chooseCounter", "receiveDropoff", "cancelDropoff"].includes(a.type))
    return dropAction(s, u, a, fail);
  if (a.type === "createChannel") {
    const name = string(a.name, 90, 3).replace(/\s+/g, " ");
    const state = allowed(a.state, states),
      area = string(a.area, 80, 2);
    if (
      s.channels.some(
        (c) =>
          c.name.normalize("NFKC").toLowerCase() ===
            name.normalize("NFKC").toLowerCase() && c.state === state,
      )
    )
      fail(409, "A channel with that name already exists in this state.");
    const ch = {
      id: crypto.randomUUID(),
      name,
      category: allowed(a.category, channelTypes),
      description: string(a.description ?? "", 360),
      state,
      area,
      owner: u.id,
      members: [u.id],
      requests: [],
    };
    s.channels.push(ch);
    (s.invites ||= {})[ch.id] = invitation();
    return { channel: ch.id };
  }
  if (a.type === "renewInvite" || a.type === "revokeInvite") {
    const ch = s.channels.find((c) => c.id === a.channel);
    if (!ch || ch.owner !== u.id)
      fail(403, "Only the channel owner can manage invitations.");
    (s.invites ||= {})[ch.id] =
      a.type === "renewInvite" ? invitation() : { token: null, expires: now };
    return {};
  }
  if (a.type === "join" || a.type === "admit") {
    const ch = s.channels.find((c) => c.id === (a.channel ?? "campus"));
    if (!ch) fail(404, "Channel unavailable.");
    if (a.type === "join") {
      const link = s.invites?.[ch.id];
      if (
        ch.owner &&
        (!link?.token ||
          link.token !== a.invite ||
          Date.parse(link.expires) <= Date.now())
      )
        fail(
          403,
          "This invitation is unavailable. Ask the channel owner for a new link.",
        );
      if (!ch.members.includes(u.id) && !ch.requests.includes(u.id))
        ch.requests.push(u.id);
    } else {
      if (ch.owner !== u.id || !ch.requests.includes(a.user))
        fail(403, "Only this channel’s owner can review its requests.");
      if (typeof a.approve !== "boolean") fail(400, "Choose a decision.");
      ch.requests = ch.requests.filter((id) => id !== a.user);
      if (a.approve) ch.members.push(a.user);
    }
    return {};
  }
  if (a.type === "report" || a.type === "edit") {
    if (a.type === "edit" && s.pickups?.some((d) => d.found === a.id))
      fail(409, "Cancel the counter drop-off before editing.");
    const old = a.type === "edit" ? report(a.id) : null;
    if (
      a.type === "edit" &&
      (!old ||
        old.owner !== u.id ||
        old.status !== "open" ||
        s.claims.some(
          (c) =>
            [c.lost, c.found].includes(old.id) &&
            ["pending", "approved"].includes(c.status),
        ))
    )
      fail(409, "This report cannot be edited during a claim.");
    const scope = a.scope;
    if (
      scope !== "public" &&
      !s.channels.some((ch) => ch.id === scope && ch.members.includes(u.id))
    )
      fail(403, "Active membership of this channel is required.");
    if (
      old &&
      old.scope !== scope &&
      s.claims.some((c) => c.lost === old.id || c.found === old.id)
    )
      fail(409, "A report with claim history must stay on its original board.");
    const state = allowed(a.state, states),
      area = string(a.area, 80, 2);
    const date = string(a.date, 10, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      fail(400, "Choose a valid date.");
    const kind = old?.kind || allowed(a.kind, ["lost", "found"]),
      title = string(a.title, 120, 2),
      description = string(a.description, 3000, 3);
    const r = {
      id: old?.id || crypto.randomUUID(),
      owner: u.id,
      kind,
      title,
      description,
      location: string(a.location, 250, 2),
      state,
      area,
      date,
      scope,
      language: allowed(a.language, ["en", "ms", "zh", "other"]),
      question: string(a.question || "", 220),
      clue: string(a.clue || "", 400),
      category:
        !a.category || a.category === "auto"
          ? classify(title + " " + description)
          : allowed(a.category, [
              "wallet",
              "keys",
              "bag",
              "bottle",
              "earbuds",
              "phone",
              "laptop",
              "umbrella",
              "other",
            ]),
      status: "open",
      created: old?.created || now,
      image: old?.image || null,
    };
    if (a.photo) r.image = "/api/photos/" + crypto.randomUUID();
    if (old) s.reports[s.reports.indexOf(old)] = r;
    else s.reports.unshift(r);
    if (a.type === "report" && a.point)
      dropAction(
        s,
        u,
        { type: "chooseCounter", found: r.id, point: a.point },
        fail,
      );
    return { report: r.id, photo: r.image };
  }
  if (a.type === "claim") {
    if (isCounterStaff(u) && s.pickups?.some((d) => d.found === a.found))
      fail(403, "Assigned staff cannot claim this item.");
    const m = matches(s, u).find(
      (p) => p.lost === a.lost && p.found === a.found,
    );
    if (!m) fail(409, "This match is no longer available.");
    if (
      s.claims.some(
        (c) =>
          c.lost === a.lost && c.found === a.found && c.status !== "rejected",
      )
    )
      fail(409, "A claim already exists.");
    const f = report(a.found);
    const c = {
      id: crypto.randomUUID(),
      lost: a.lost,
      found: a.found,
      owner: u.id,
      finder: f.owner,
      proof: string(a.proof, 1000, 5),
      question: f.question || "",
      status: "pending",
      created: now,
      attempts: 0,
    };
    s.claims.unshift(c);
    if (a.message?.trim())
      (s.messages ||= []).push({
        id: crypto.randomUUID(),
        claim: c.id,
        sender: u.id,
        body: string(a.message, 1000, 1),
        sent: now,
      });
    return { claim: c.id };
  }
  const c = s.claims.find((x) => x.id === a.id);
  if (!c) fail(404, "Claim unavailable.");
  if (a.type === "message") {
    const f = report(c.found);
    if (
      !f ||
      !visible(s, f, u) ||
      ![c.owner, c.finder].includes(u.id) ||
      !["pending", "approved"].includes(c.status)
    )
      fail(403, "This conversation is unavailable.");
    (s.messages ||= []).push({
      id: crypto.randomUUID(),
      claim: c.id,
      sender: u.id,
      body: string(a.body, 1000, 1),
      sent: now,
    });
    return {};
  }
  if (a.type === "review") {
    if (!canReview(s, c, u))
      fail(403, "Only the finder or a reviewer can decide.");
    if (c.status !== "pending")
      fail(409, "This claim has already been reviewed.");
    if (typeof a.approve !== "boolean") fail(400, "Choose a review decision.");
    if (!a.approve) {
      c.status = "rejected";
      c.reviewed = now;
      return {};
    }
    const related = [report(c.lost), report(c.found)];
    if (related.some((r) => r.status !== "open"))
      fail(409, "One of these items is already reserved.");
    c.status = "approved";
    c.reviewed = now;
    related.forEach((r) => (r.status = "reserved"));
    s.claims
      .filter(
        (other) =>
          other.id !== c.id &&
          other.status === "pending" &&
          (other.lost === c.lost || other.found === c.found),
      )
      .forEach((other) => {
        other.status = "rejected";
        other.reviewed = now;
      });
    return {};
  }
  if (c.status !== "approved") fail(409, "An approved claim is required.");
  const drop = s.pickups?.find((d) => d.found === c.found);
  if (["acceptMeeting", "proposeMeeting"].includes(a.type))
    return directMeeting(s, u, c, a, fail);
  if (a.type === "issue") {
    const meeting = s.meetings?.find((m) => m.claim === c.id);
    if (drop ? !drop.received : meeting ? !meeting.agreed : !c.expires)
      fail(409, "Wait for counter receipt or agree on a meeting.");
    if (u.id !== c.owner || c.finderAt)
      fail(
        403,
        "Only the owner can request a collection code before collection.",
      );
    const code = crypto
      .randomUUID()
      .replaceAll("-", "")
      .slice(0, 10)
      .toUpperCase();
    c.hash = await digest(code);
    c.expires = new Date(Date.now() + 86400000).toISOString();
    c.attempts = 0;
    return { code };
  }
  if (a.type === "redeem") {
    if (
      (drop ? !isCounterStaff(u) || !drop.received : u.id !== c.finder) ||
      u.id === c.owner ||
      c.finderAt
    )
      fail(403, "Only the finder can verify a new collection.");
    if (!c.hash || Date.parse(c.expires) <= Date.now() || c.attempts >= 5)
      fail(409, "Ask the owner for a new code.");
    const code = string(a.code, 30, 1).replace(/[\s-]/g, "").toUpperCase();
    if ((await digest(code)) !== c.hash) {
      c.attempts++;
      return { error: "The code did not match." };
    }
    if (drop) {
      drop.released = now;
      drop.releasedBy = u.id;
    }
    c.finderAt = now;
    delete c.hash;
    return {};
  }
  if (a.type === "confirm") {
    if (u.id !== c.owner || !c.finderAt)
      fail(403, "The finder must verify the code before the owner confirms.");
    c.status = "returned";
    c.ownerAt = now;
    [report(c.lost), report(c.found)].forEach((r) => (r.status = "returned"));
    return {};
  }
  fail(400, "Unsupported action.");
}
