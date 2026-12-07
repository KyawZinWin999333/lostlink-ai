// Small multilingual text classifier. Each category has labelled examples in three languages.
const examples = {
  wallet: [
    "leather wallet coin purse card holder",
    "dompet kulit bekas kad beg duit",
    "皮夹 钱包 钱夹 卡包",
  ],
  keys: [
    "house keys key ring fob car key",
    "kunci rumah kereta rantai kunci",
    "钥匙 门钥匙 钥匙扣 车钥匙",
  ],
  bag: [
    "canvas tote bag backpack handbag",
    "beg sandang beg kain beg galas",
    "帆布袋 手提袋 背包 书包",
  ],
  bottle: [
    "water bottle flask thermos tumbler",
    "botol air termos cawan",
    "水瓶 保温杯 水壶",
  ],
  earbuds: [
    "wireless earbuds earphones headphones charging case",
    "fon telinga tanpa wayar bekas pengecas",
    "无线耳机 耳机盒 耳塞",
  ],
  phone: [
    "mobile phone smartphone iphone android",
    "telefon bimbit telefon pintar",
    "手机 智能手机",
  ],
  laptop: [
    "laptop notebook computer macbook",
    "komputer riba komputer notebook",
    "笔记本电脑 手提电脑",
  ],
  umbrella: [
    "folding rain umbrella parasol",
    "payung hujan lipat",
    "雨伞 折叠伞",
  ],
};
const colours = {
  black: ["black", "hitam", "黑色", "黑"],
  white: ["white", "putih", "白色", "白"],
  green: ["green", "hijau", "绿色", "绿"],
  blue: ["blue", "biru", "蓝色", "蓝"],
  cream: ["cream", "ivory", "krim", "米色"],
  red: ["red", "merah", "红色", "红"],
  grey: ["grey", "gray", "kelabu", "灰色"],
  silver: ["silver", "perak", "银色"],
  brown: ["brown", "coklat", "棕色"],
  pink: ["pink", "merah jambu", "粉色"],
  yellow: ["yellow", "kuning", "黄色"],
};
const places = {
  library: ["library", "perpustakaan", "图书馆"],
  station: ["station", "stesen", "车站", "地铁站"],
  cafe: ["cafe", "kafe", "咖啡"],
  hall: ["hall", "dewan", "礼堂"],
  desk: ["desk", "kaunter", "柜台"],
  campus: ["campus", "kampus", "校园"],
};
const norm = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").trim();
const materials = /\b(?:leather|canvas|metal|plastic|wooden|kulit|kanvas|logam|plastik)\b/gu;
const titleModifiers = new Set([
  ...Object.values(colours).flatMap(terms => terms.flatMap(term => term.split(" "))),
  "a", "an", "the", "my", "lost", "found", "missing", "item", "thing", "test",
  "small", "large", "big", "new", "old", "barang", "hilang", "dijumpai", "saya",
]);
function itemName(title) {
  const words = norm(title).replace(materials, "").match(/[\p{L}\p{N}]+/gu) || [];
  const name = words.filter(word => !titleModifiers.has(word)).join(" ");
  return /\p{L}{3}|[\u3400-\u9fff]{2}/u.test(name) ? name : "";
}
function features(text) {
  const words = norm(text).match(/[a-z0-9]+|[\u3400-\u9fff]/gu) || [];
  const grams = new Set(words);
  for (const word of words)
    if (word.length > 3)
      for (let i = 0; i < word.length - 2; i++)
        grams.add("~" + word.slice(i, i + 3));
  const han = norm(text).match(/[\u3400-\u9fff]{2,}/gu) || [];
  for (const group of han)
    for (let i = 0; i < group.length - 1; i++) grams.add(group.slice(i, i + 2));
  return grams;
}
const training = Object.entries(examples).flatMap(([category, samples]) =>
  samples.map((t) => ({ category, vec: features(t) })),
);
const df = new Map();
for (const { vec } of training)
  for (const f of vec) df.set(f, (df.get(f) || 0) + 1);
const weight = (f) =>
  1 + Math.log((training.length + 1) / ((df.get(f) || 0) + 1));
function cosine(a, b) {
  let dot = 0,
    x = 0,
    y = 0;
  for (const f of a) {
    const w = weight(f) ** 2;
    x += w;
    if (b.has(f)) dot += w;
  }
  for (const f of b) y += weight(f) ** 2;
  return x && y ? dot / Math.sqrt(x * y) : 0;
}
function tagged(text, map) {
  const t = norm(text);
  return Object.entries(map)
    .filter(([, terms]) =>
      terms.some((v) =>
        /[\u3400-\u9fff]/u.test(v)
          ? t.includes(v)
          : (" " + t.replace(/[^a-z0-9]+/g, " ") + " ").includes(" " + v + " "),
      ),
    )
    .map(([k]) => k);
}
export function classify(text) {
  const vec = features(norm(text).replace(materials, ""));
  let best = 0,
    category = "other";
  for (const ex of training) {
    const score = cosine(vec, ex.vec);
    if (score > best) {
      best = score;
      category = ex.category;
    }
  }
  return best >= 0.1 ? category : "other";
}
export function compare(a, b) {
  if (
    a.kind === b.kind ||
    a.owner === b.owner ||
    a.scope !== b.scope ||
    a.status !== "open" ||
    b.status !== "open"
  )
    return null;
  const at = a.title + " " + a.description,
    bt = b.title + " " + b.description;
  const ca = a.category || classify(at),
    cb = b.category || classify(bt);
  if (ca !== "other" && cb !== "other" && ca !== cb) return null;
  const reasons = [];
  let score = 0;
  if (ca === cb && ca !== "other") {
    score += 46;
    reasons.push("category");
  }
  const common = (x, y) => x.some((v) => y.includes(v));
  if (common(tagged(at, colours), tagged(bt, colours))) {
    score += 16;
    reasons.push("colour");
  }
  const locA = norm(a.location),
    locB = norm(b.location);
  const samePlace = !!locA && (locA === locB || common(tagged(locA, places), tagged(locB, places)));
  if (samePlace) {
    score += 20;
    reasons.push("location");
  }
  if (a.state && a.state === b.state) {
    if (a.area && b.area && norm(a.area) === norm(b.area)) {
      score += 8;
      reasons.push("area");
    } else {
      score += 3;
      reasons.push("state");
    }
  }
  const days = Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 86400000;
  if (days <= 3) {
    score += 8;
    reasons.push("date");
    // Two nearby reports can name the same item even when a category is "other".
    if ((ca === "other" || cb === "other") && (samePlace || reasons.includes("area"))) {
      const name = itemName(a.title);
      if (name && name === itemName(b.title)) {
        score += 46;
        reasons.push("itemName");
      }
    }
  }
  if (cosine(features(at), features(bt)) > 0.22) {
    score += 10;
    reasons.push("description");
  }
  if (score < 62) return null;
  return {
    lost: a.kind === "lost" ? a.id : b.id,
    found: a.kind === "found" ? a.id : b.id,
    score: Math.min(100, score),
    reasons,
  };
}

export function finderMatches(reports, actor) {
  const lost = reports.filter((r) => r.kind === "lost" && r.status === "open");
  return reports
    .filter(
      (r) => r.kind === "found" && r.owner === actor && r.status === "open",
    )
    .flatMap((found) =>
      lost.map((item) => compare(item, found)).filter(Boolean),
    )
    .sort((a, b) => b.score - a.score);
}
