// The isolated practice workspace has one fictional staffed counter.
const point = {
  id: "campus-counter",
  scope: "campus",
  staffId: "desk",
  name: "Test Campus Security Counter",
  address: "Student Services Building, ground floor, counter 1",
  hours: "Mon–Fri 09:00–17:00 MYT (demo)",
  state: "Selangor",
  town: "Shah Alam",
  enabled: true,
};
export function pickupView(s, u) {
  const access = s.channels
    .find((ch) => ch.id === point.scope)
    ?.members.includes(u.id);
  const { staffId, ...directory } = point;
  const drops = (s.pickups || []).flatMap((d) => {
    const r = s.reports.find((r) => r.id === d.found);
    const c = s.claims.find(
      (c) => c.found === d.found && ["approved", "returned"].includes(c.status),
    );
    if (
      !access ||
      !r ||
      (u.id !== staffId && u.id !== r.owner && u.id !== c?.owner)
    )
      return [];
    return [
      {
        found: d.found,
        point: d.point,
        received: d.received,
        released: d.released,
        releaseClaim:
          u.id === staffId &&
          d.received &&
          !d.released &&
          c?.status === "approved"
            ? c.id
            : undefined,
      },
    ];
  });
  return {
    points: access ? [{ ...directory, staff: u.id === staffId }] : [],
    pickups: drops,
    meetings: (s.meetings || []).filter((m) =>
      s.claims.some(
        (c) => c.id === m.claim && (c.owner === u.id || c.finder === u.id),
      ),
    ),
  };
}
export function dropAction(s, u, a, fail) {
  const r = s.reports.find((r) => r.id === a.found);
  if (
    !r ||
    r.kind !== "found" ||
    r.status === "returned" ||
    r.scope !== point.scope ||
    !s.channels.find((c) => c.id === r.scope)?.members.includes(u.id)
  )
    fail(403, "Item unavailable.");
  s.pickups ||= [];
  const d = s.pickups.find((d) => d.found === r.id);
  if (a.type === "receiveDropoff") {
    if (!d || d.point !== a.point || u.id !== point.staffId || d.received)
      fail(403, "Only assigned staff can receive this item.");
    d.received = new Date().toISOString();
    d.receivedBy = u.id;
    return {};
  }
  if (u.id !== r.owner || d?.received)
    fail(403, "Only the finder can change an unreceived drop-off.");
  if (
    s.claims.some(
      (c) =>
        c.found === r.id &&
        c.status === "approved" &&
        (c.expires || s.meetings?.some((m) => m.claim === c.id)),
    )
  )
    fail(409, "A handover is already arranged.");
  if (
    a.type === "chooseCounter" &&
    (a.point !== point.id ||
      r.state !== point.state ||
      u.id === point.staffId ||
      s.claims.some(
        (c) =>
          c.found === r.id &&
          ["pending", "approved"].includes(c.status) &&
          c.owner === point.staffId,
      ))
  )
    fail(409, "Choose an available counter with independent staff.");
  s.pickups = s.pickups.filter((d) => d.found !== r.id);
  if (a.type === "chooseCounter")
    s.pickups.push({ found: r.id, point: point.id });
  return {};
}
export function isCounterStaff(u) {
  return u.id === point.staffId;
}
export function directMeeting(s, u, c, a, fail) {
  if (
    ![c.finder, c.owner].includes(u.id) ||
    c.finderAt ||
    s.pickups?.some((d) => d.found === c.found)
  )
    fail(403, "Direct handover is unavailable.");
  s.meetings ||= [];
  const m = s.meetings.find((m) => m.claim === c.id);
  if (a.type === "acceptMeeting") {
    if (
      !m ||
      m.proposer === u.id ||
      m.proposal !== a.proposal ||
      m.agreed ||
      Date.parse(m.when) <= Date.now()
    )
      fail(409, "Meeting unavailable.");
    m.agreed = new Date().toISOString();
  } else {
    const place = typeof a.place === "string" ? a.place.trim() : "",
      time = Date.parse(a.when);
    if (
      place.length < 3 ||
      place.length > 200 ||
      !Number.isFinite(time) ||
      time <= Date.now() ||
      time > Date.now() + 366 * 86400000
    )
      fail(400, "Choose a meeting place and a future time within one year.");
    s.meetings = s.meetings.filter((x) => x.claim !== c.id);
    s.meetings.push({
      claim: c.id,
      proposal: crypto.randomUUID(),
      proposer: u.id,
      place,
      when: new Date(time).toISOString(),
    });
    if (c.expires) c.expires = new Date().toISOString();
  }
  return {};
}
