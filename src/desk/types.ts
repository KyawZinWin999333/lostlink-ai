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
  scope: "public" | "campus";
  category: string;
  image: string | null;
  status: "open" | "reserved" | "returned";
  question?: string;
  clue?: string;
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
export type Desk = {
  revision: number;
  actor: string;
  admin: boolean;
  members: boolean;
  requested: boolean;
  people: { id: string; name: string; initials: string }[];
  reports: Item[];
  matches: Match[];
  claims: Claim[];
  requests: string[];
};
export type Action = { type: string; [key: string]: unknown };
export type Result = {
  error?: string;
  code?: string;
  report?: string;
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
    campus: t("Campus only", "Warga kampus", "仅限校园"),
    public: t("Public network", "Rangkaian awam", "公开网络"),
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
