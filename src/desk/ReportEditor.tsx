import { availablePoints } from "./Pickup";
import { useState, type FormEvent } from "react";
import { ImagePlus, Search, Tag } from "lucide-react";
import type { Desk, Item, Lang, Mutate, T } from "./types";
import { PlaceFields } from "./Geography";
import { suggestFromPhoto } from "./photo";
import { imageUrl, label } from "./types";
async function preparePhoto(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("type");
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const scale = Math.min(1, 850 / Math.max(im.width, im.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(im.width * scale));
    canvas.height = Math.max(1, Math.round(im.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("image");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL("image/jpeg", 0.72);
    if (out.length > 600000) throw Error("size");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export default function ReportEditor({
  desk,
  item,
  channelId,
  initialKind,
  lang,
  t,
  mutate,
  done,
}: {
  desk: Desk;
  item?: Item;
  channelId?: string;
  initialKind?: "lost" | "found";
  lang: Lang;
  t: T;
  mutate: Mutate;
  done: () => void;
}) {
  const channel = desk.channels.find((ch) => ch.id === channelId);
  const [category, setCategory] = useState(item?.category || "auto"),
    [suggestion, setSuggestion] = useState<string | null>(null);
  const [kind, setKind] = useState<"lost" | "found">(
      item?.kind || initialKind || "lost",
    ),
    [photo, setPhoto] = useState(""),
    [busy, setBusy] = useState(false),
    [reading, setReading] = useState(false),
    [error, setError] = useState("");
  const [region, setRegion] = useState({
    scope: channelId || "public",
    state: channel?.state || "",
    area: channel?.area || "",
  });
  const counters = availablePoints(
    desk,
    region.scope,
    region.state,
    region.area,
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || reading) return;
    setBusy(true);
    setError("");
    const f = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await mutate({
        ...f,
        type: item ? "edit" : "report",
        id: item?.id,
        expected: item?.updated,
        kind,
        photo,
        category,
      });
      done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="ll-form"
      onSubmit={save}
      onChange={(e) => {
        const el: EventTarget = e.target;
        if (
          !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)
        )
          return;
        if (["scope", "state", "area"].includes(el.name))
          setRegion((v) => ({ ...v, [el.name]: el.value }));
      }}
    >
      {!item && (
        <div className="ll-switch">
          <button
            type="button"
            aria-pressed={kind === "lost"}
            onClick={() => setKind("lost")}
          >
            <Search size={17} />
            {t("I lost an item", "Saya kehilangan barang", "我丢了东西")}
          </button>
          <button
            type="button"
            aria-pressed={kind === "found"}
            onClick={() => setKind("found")}
          >
            <Tag size={17} />
            {t("I found an item", "Saya menjumpai barang", "我捡到东西")}
          </button>
        </div>
      )}
      <label>
        {t("Item name", "Nama barang", "物品名称")}
        <input
          name="title"
          defaultValue={item?.title}
          required
          minLength={2}
          maxLength={120}
          placeholder={t(
            "e.g. Black leather wallet",
            "cth. Dompet kulit hitam",
            "例如 黑色皮钱包",
          )}
        />
      </label>
      <label>
        {t("Description", "Keterangan", "描述")}
        <textarea
          name="description"
          defaultValue={item?.description}
          rows={3}
          required
          minLength={3}
          maxLength={3000}
          placeholder={t(
            "Add visible details. Keep ownership clues private.",
            "Nyatakan ciri yang boleh dilihat. Rahsiakan bukti pemilikan.",
            "描述外观。请保留私密的认领线索。",
          )}
        />
      </label>
      <PlaceFields
        t={t}
        state={item?.state ?? channel?.state}
        area={item?.area ?? channel?.area}
      />
      <div className="ll-fields">
        <label>
          {t("Landmark or place", "Mercu tanda atau tempat", "地标或地点")}
          <input
            name="location"
            defaultValue={item?.location}
            required
            minLength={2}
            maxLength={250}
            placeholder={t(
              "e.g. Central Library",
              "cth. Perpustakaan Pusat",
              "例如 中央图书馆",
            )}
          />
        </label>
        <label>
          {t("Date", "Tarikh", "日期")}
          <input
            type="date"
            name="date"
            defaultValue={
              item?.date ||
              new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 10)
            }
            required
          />
        </label>
      </div>
      <div className="ll-fields">
        <label>
          {t("Report language", "Bahasa laporan", "报告语言")}
          <select name="language" defaultValue={item?.language || lang}>
            <option value="en">English</option>
            <option value="ms">Bahasa Melayu</option>
            <option value="zh">简体中文</option>
            <option value="other">{t("Other", "Lain-lain", "其他")}</option>
          </select>
        </label>
        <label>
          {t("Post to", "Hantar ke", "发布位置")}
          {channel ? (
            <>
              <input type="hidden" name="scope" value={channel.id} />
              <span className="ll-fixedboard">
                {channel.name} · {t("Members only", "Ahli sahaja", "仅限成员")}
              </span>
            </>
          ) : (
            <select name="scope" defaultValue={item?.scope || "public"}>
              <option value="public">{label(t, "public")}</option>
              {desk.channels
                .filter((ch) => ch.joined)
                .map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} · {t("Members only", "Ahli sahaja", "仅限成员")}
                  </option>
                ))}
            </select>
          )}
        </label>
      </div>
      {!item && kind === "found" && desk.points && (
        <label>
          {t("Collection method", "Cara pengambilan", "领取方式")}
          <select
            key={region.scope + region.state}
            name="point"
            defaultValue=""
          >
            <option value="">
              {t(
                "Keep for direct handover",
                "Simpan untuk serahan terus",
                "保管并当面交还",
              )}
            </option>
            {counters.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.town}
              </option>
            ))}
          </select>
          {!counters.length && region.state && (
            <small>
              {t(
                "No participating counter for this board and state.",
                "Tiada kaunter bagi papan dan negeri ini.",
                "此公告板和州暂无合作柜台。",
              )}
            </small>
          )}
        </label>
      )}
      <label className="ll-photo">
        <ImagePlus size={20} />
        {t(
          "Item photo (optional)",
          "Foto barang (pilihan)",
          "物品照片（可选）",
        )}
        <small>JPG, PNG, WebP · 5 MB</small>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={reading || busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setReading(true);
            setError("");
            try {
              const data = await preparePhoto(f);
              setPhoto(data);
              setSuggestion(await suggestFromPhoto(data).catch(() => null));
            } catch {
              setError(
                t(
                  "Choose a JPEG, PNG or WebP photo under 5 MB.",
                  "Pilih foto JPEG, PNG atau WebP di bawah 5 MB.",
                  "请选择小于 5 MB 的 JPEG、PNG 或 WebP 照片。",
                ),
              );
            } finally {
              setReading(false);
            }
          }}
        />
      </label>
      {(photo || item?.image) && (
        <img
          className="ll-thumb"
          src={photo || (item && imageUrl(item, desk.actor))}
          alt={t("Attached photo", "Foto dilampirkan", "已附照片")}
        />
      )}
      {suggestion && (
        <button
          className="ll-secondary"
          type="button"
          onClick={() => {
            setCategory(suggestion);
            setSuggestion(null);
          }}
        >
          {t("Use photo suggestion", "Gunakan cadangan foto", "使用照片建议")} ·{" "}
          {label(t, suggestion)}
        </button>
      )}
      <label>
        {t("Item type", "Jenis barang", "物品类别")}
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="auto">
            {t(
              "Detect from description",
              "Kesan daripada keterangan",
              "根据描述识别",
            )}
          </option>
          {[
            "wallet",
            "keys",
            "bag",
            "bottle",
            "earbuds",
            "phone",
            "laptop",
            "umbrella",
            "other",
          ].map((k) => (
            <option key={k} value={k}>
              {label(t, k)}
            </option>
          ))}
        </select>
      </label>
      {kind === "found" && (
        <details open={!!item?.question}>
          <summary>
            {t("Ownership verification", "Pengesahan pemilikan", "认领核验")}
          </summary>
          <label>
            {t(
              "Question for a possible owner",
              "Soalan untuk pemilik",
              "向失主提问",
            )}
            <input
              name="question"
              defaultValue={item?.question}
              maxLength={220}
              placeholder={t(
                "What is inside the left pocket?",
                "Apakah yang ada dalam poket kiri?",
                "左侧口袋里有什么？",
              )}
            />
          </label>
          <label>
            {t(
              "Private clue for the reviewer",
              "Petunjuk peribadi untuk penyemak",
              "仅供审核者查看的线索",
            )}
            <textarea name="clue" defaultValue={item?.clue} maxLength={400} />
          </label>
        </details>
      )}
      {error && (
        <p className="ll-error" role="alert">
          {error}
        </p>
      )}
      <button className="ll-primary" disabled={busy || reading}>
        {busy
          ? t("Saving…", "Menyimpan…", "保存中…")
          : t("Save report", "Simpan laporan", "保存报告")}
      </button>
    </form>
  );
}
