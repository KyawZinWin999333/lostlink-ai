export type Lang = "en" | "ms" | "zh";
export type T = (en: string, ms: string, zh: string) => string;
export type Item = {
  id: string;
  kind: "lost" | "found";
  owner: string;
  title: string;
  description: string;
  location: string;
  language: string;
  date: string;
  scope: string;
  state: string;
  area: string;
  category: string;
  image: string | null;
  status: "open" | "reserved" | "returned";
  question?: string;
  clue?: string;
  updated?: string;
  created: string;
};
export type Match = {
  lost: string;
  found: string;
  score: number;
  reasons: string[];
  question: string;
};
export type Claim = {
  canReview: boolean;
  id: string;
  lost: string;
  found: string;
  owner: string;
  finder: string;
  status: "pending" | "approved" | "returned" | "rejected";
  question: string;
  proof: string;
  clue?: string;
  created: string;
  reviewed?: string;
  expires?: string;
  finderAt?: string;
  ownerAt?: string;
};
export type Channel = {
  id: string;
  name: string;
  category: string;
  description: string;
  state: string;
  area: string;
  owner: string;
  joined: boolean;
  pending: boolean;
  requests: string[];
};
export type Point = {
  id: string;
  scope: string;
  name: string;
  address: string;
  hours: string;
  state: string;
  town: string;
  staff: boolean;
  enabled: boolean;
};
export type Pickup = {
  found: string;
  point: string;
  received?: string;
  released?: string;
  releaseClaim?: string;
};
export type Meeting = {
  claim: string;
  place: string;
  when: string;
  proposer: string;
  proposal: string;
  agreed?: string;
};
export type Desk = {
  openedMatches?: string[];
  invites?: Record<string, { token: string | null; expires: string }>;
  messages?: {
    id: string;
    claim: string;
    sender: string;
    body: string;
    sent: string;
  }[];
  finderMatches?: Omit<Match, "question">[];
  points?: Point[];
  pickups?: Pickup[];
  meetings?: Meeting[];
  revision: number;
  actor: string;
  channels: Channel[];
  people: { id: string; name: string; initials: string }[];
  reports: Item[];
  matches: Match[];
  claims: Claim[];
};
export function claimableMatches(desk: Desk) {
  return desk.matches.filter(m => !desk.claims.some(c =>
    c.lost === m.lost && c.found === m.found && c.status !== "rejected"));
}

export const matchKey = (m: Pick<Match, "lost" | "found">) => m.lost + "/" + m.found;

export type Action = { type: string; [key: string]: unknown };
export type Result = {
  error?: string;
  code?: string;
  report?: string;
  channel?: string;
  claim?: string;
};
export type Mutate = (action: Action) => Promise<Result>;
export const label = (t: T, status: string) =>
  ({
    lost: t("Lost", "Hilang", "遗失"),
    found: t("Found", "Dijumpai", "拾获"),
    open: t("Open", "Aktif", "进行中"),
    reserved: t("Handover pending", "Menunggu serahan", "等待交接"),
    returned: t("Returned", "Dipulangkan", "已归还"),
    pending: t("Awaiting review", "Menunggu semakan", "等待审核"),
    approved: t("Approved", "Diluluskan", "已批准"),
    rejected: t("Declined", "Ditolak", "已拒绝"),
    public: t("Malaysia board", "Papan Malaysia", "马来西亚公告板"),
    university: t("University / college", "Universiti / kolej", "大学 / 学院"),
    school: t("School", "Sekolah", "学校"),
    company: t(
      "Company / workplace",
      "Syarikat / tempat kerja",
      "公司 / 工作单位",
    ),
    hospital: t("Hospital / clinic", "Hospital / klinik", "医院 / 诊所"),
    communityOther: t("Other community", "Komuniti lain", "其他社区"),
    state: t(
      "State or federal territory",
      "Negeri atau wilayah persekutuan",
      "州或联邦直辖区",
    ),
    area: t("Town or area", "Bandar atau kawasan", "城镇或地区"),
    wallet: t("Wallet", "Dompet", "钱包"),
    keys: t("Keys", "Kunci", "钥匙"),
    bag: t("Bag", "Beg", "包袋"),
    bottle: t("Bottle", "Botol", "水瓶"),
    earbuds: t("Earbuds", "Fon telinga", "耳机"),
    phone: t("Phone", "Telefon", "手机"),
    laptop: t("Laptop", "Komputer riba", "笔记本电脑"),
    umbrella: t("Umbrella", "Payung", "雨伞"),
    other: t("Other item", "Barangan lain", "其他物品"),
    category: t("Item type", "Jenis barang", "物品类别"),
    itemName: t("Item name", "Nama barang", "物品名称"),
    colour: t("Colour", "Warna", "颜色"),
    location: t("Location", "Lokasi", "地点"),
    date: t("Date", "Tarikh", "日期"),
    description: t("Description", "Keterangan", "描述"),
  })[status] || status;
export function dateText(value: string, lang: Lang) {
  return new Intl.DateTimeFormat(
    lang === "ms" ? "ms-MY" : lang === "zh" ? "zh-CN" : "en-GB",
    { day: "numeric", month: "short" },
  ).format(new Date(value.length === 10 ? value + "T12:00:00" : value));
}
export function imageUrl(item: Item, actor: string) {
  return item.image?.startsWith("/api/")
    ? item.image + "?as=" + encodeURIComponent(actor)
    : item.image || undefined;
}
