import { classify, compare } from "./matching.js";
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
  return {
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
  };
}
export function visible(s, r, u) {
  return (
    r.owner === u.id ||
    r.scope === "public" ||
    s.members.includes(u.id) ||
    u.admin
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
    .filter((c) => c.owner === u.id || c.finder === u.id || u.admin)
    .map(({ hash, attempts, ...c }) => {
      const r = s.reports.find((r) => r.id === c.found);
      return { ...c, clue: c.finder === u.id || u.admin ? r.clue : undefined };
    });
  return {
    revision,
    actor: u.id,
    admin: !!u.admin,
    members: s.members.includes(u.id),
    requested: s.requests.includes(u.id),
    people: roster.map(({ id, name, initials }) => ({ id, name, initials })),
    reports,
    matches: pairs,
    claims,
    requests: u.admin ? s.requests : [],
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
  const report = (id) => s.reports.find((r) => r.id === id);
  if (a.type === "join") {
    if (!s.members.includes(u.id) && !s.requests.includes(u.id))
      s.requests.push(u.id);
    return {};
  }
  if (a.type === "admit") {
    if (!u.admin || !s.requests.includes(a.user))
      fail(403, "Membership review is unavailable.");
    s.requests = s.requests.filter((x) => x !== a.user);
    if (a.approve === true) s.members.push(a.user);
    return {};
  }
  if (a.type === "report" || a.type === "edit") {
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
    const scope = allowed(a.scope, ["public", "campus"]);
    if (scope === "campus" && !s.members.includes(u.id))
      fail(403, "Active campus membership is required.");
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
    return { report: r.id, photo: r.image };
  }
  if (a.type === "claim") {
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
    return { claim: c.id };
  }
  const c = s.claims.find((x) => x.id === a.id);
  if (!c) fail(404, "Claim unavailable.");
  if (a.type === "review") {
    if ((c.finder !== u.id && !u.admin) || c.owner === u.id)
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
  if (a.type === "issue") {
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
    if (u.id !== c.finder || c.finderAt)
      fail(403, "Only the finder can verify a new collection.");
    if (!c.hash || Date.parse(c.expires) <= Date.now() || c.attempts >= 5)
      fail(409, "Ask the owner for a new code.");
    const code = string(a.code, 30, 1).replace(/[\s-]/g, "").toUpperCase();
    if ((await digest(code)) !== c.hash) {
      c.attempts++;
      return { error: "The code did not match." };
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
