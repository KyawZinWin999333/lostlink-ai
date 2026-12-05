// Quantize a centre crop into a small colour grid. It stays on the device.
async function grid(url: string): Promise<number[]> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("Canvas unavailable");
  const size = Math.min(image.width, image.height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 8, 8);
  ctx.drawImage(
    image,
    (image.width - size) / 2,
    (image.height - size) / 2,
    size,
    size,
    0,
    0,
    8,
    8,
  );
  return Array.from(ctx.getImageData(0, 0, 8, 8).data).filter(
    (_, i) => i % 4 !== 3,
  );
}
const samples = ["wallet", "wallet", "keys", "bag", "bottle", "earbuds"];
let references: Promise<{ category: string; grid: number[] }[]> | undefined;
export function distance(a: number[], b: number[]) {
  if (a.length !== 192 || b.length !== 192) return Infinity;
  return (
    Math.sqrt(a.reduce((total, p, i) => total + (p - b[i]) ** 2, 0) / 192) / 255
  );
}
export async function suggestFromPhoto(url: string) {
  const pixels = await grid(url);
  references ??= Promise.all(
    samples.map(async (category, i) => ({
      category,
      grid: await grid("/items/" + (i + 1) + ".webp"),
    })),
  ).catch((error) => {
    references = undefined;
    throw error;
  });
  const ranked = (await references)
    .map((r) => ({ category: r.category, d: distance(pixels, r.grid) }))
    .sort((a, b) => a.d - b.d);
  const next = ranked.find((x) => x.category !== ranked[0].category)!;
  return ranked[0].d < 0.13 && next.d - ranked[0].d > 0.025
    ? ranked[0].category
    : null;
}
