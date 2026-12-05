export const channelTypes = [
  "university",
  "school",
  "company",
  "hospital",
  "other",
];
export function campusChannel(members, requests) {
  return {
    id: "campus",
    name: "Campus lost & found",
    category: "university",
    description: "Lost and found for members of the demo campus.",
    state: "Selangor",
    area: "Shah Alam",
    owner: "desk",
    members: [...new Set(["desk", ...members])],
    requests: requests.filter((id) => id !== "desk"),
  };
}
const demoPlaces = {
  w1: ["Perpustakaan Pusat", "Selangor", "Shah Alam"],
  w2: ["Central Library", "Selangor", "Shah Alam"],
  b1: ["Campus café", "Selangor", "Shah Alam"],
  t1: ["Sports hall", "Selangor", "Shah Alam"],
  k1: ["Pasar Seni station", "Kuala Lumpur", "Pasar Seni"],
  e1: ["KL Sentral", "Kuala Lumpur", "Brickfields"],
};
export function upgradeDesk(s) {
  if (s.channels) return s;
  s.channels = [campusChannel(s.members ?? [], s.requests ?? [])];
  for (const r of s.reports) {
    const demo = demoPlaces[r.id];
    const known = demo && r.location === demo[0];
    r.state = known ? demo[1] : "";
    r.area = known ? demo[2] : "";
  }
  delete s.members;
  delete s.requests;
  return s;
}
export function channelView(channel, actor) {
  const { members, requests, ...directory } = channel;
  return {
    ...directory,
    joined: members.includes(actor),
    pending: requests.includes(actor),
    requests: channel.owner === actor ? requests : [],
  };
}
