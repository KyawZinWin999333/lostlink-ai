import ClaimConversation from "./ClaimConversation";
import { ClaimPickup, StaffQueue } from "./Pickup";
import { useState } from "react";
import {
  Sparkles,
  CheckCheck,
  KeyRound,
  ShieldCheck,
  MapPin,
  Handshake,
} from "lucide-react";
import {
  dateText,
  imageUrl,
  label,
  type Claim,
  type Desk,
  type Item,
  type Lang,
  type Match,
  type Mutate,
  type T,
} from "./types";

function MatchPhoto({ matched, own, actor, t }: {
  matched: Item;
  own: Item;
  actor: string;
  t: T;
}) {
  const [failed, setFailed] = useState<Partial<Record<Item["kind"], string>>>({});
  const photos = [matched, own].map(item => ({ item, url: imageUrl(item, actor) }));
  const photo = photos.find(({ url }) => url && !Object.values(failed).includes(url));
  return (
    <figure className="ll-match-photo">
      {photo ? (
        <>
          <img
            key={photo.url}
            src={photo.url}
            alt={photo.item.title}
            loading="lazy"
            onError={() => setFailed(previous => ({
              ...previous,
              [photo.item.kind]: photo.url,
            }))}
          />
          <figcaption>
            {photo.item.kind === "lost"
              ? t("Lost item", "Barang hilang", "遗失物品")
              : t("Found item", "Barang dijumpai", "拾获物品")}
          </figcaption>
        </>
      ) : (
        <span>
          {photos.some(({ url }) => url)
            ? t("Photo unavailable", "Foto tidak tersedia", "照片暂时无法显示")
            : t("No photo", "Tiada foto", "无照片")}
        </span>
      )}
    </figure>
  );
}

export function MatchForm({
  m,
  desk,
  t,
  mutate,
  done,
}: {
  m: Match;
  desk: Desk;
  t: T;
  mutate: Mutate;
  done: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const item = desk.reports.find((r) => r.id === m.found)!;
  return (
    <form
      className="ll-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const proof = fields.get("proof");
        setBusy(true);
        try {
          await mutate({
            type: "claim",
            found: m.found,
            lost: m.lost,
            proof,
            message: fields.get("message"),
          });
          done();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="ll-muted">
        {item.title} · {item.location}
      </p>
      <label>
        {m.question ||
          t(
            "What detail proves this item belongs to you?",
            "Apakah ciri yang membuktikan barang ini milik anda?",
            "什么细节能证明这是你的物品？",
          )}
        <textarea
          name="proof"
          minLength={5}
          maxLength={1000}
          required
          rows={4}
        />
      </label>
      <small>
        {item.scope === "public"
          ? t(
              "The finder can read your answer.",
              "Penemu boleh membaca jawapan anda.",
              "拾获者可以查看你的回答。",
            )
          : t(
              "The finder and channel owner can read your answer.",
              "Penemu dan pemilik saluran boleh membaca jawapan anda.",
              "拾获者和频道创建者可以查看你的回答。",
            )}
      </small>
      {desk.messages && (
        <label>
          {t(
            "Message to finder (optional)",
            "Mesej kepada penemu (pilihan)",
            "给拾获者留言（可选）",
          )}
          <textarea name="message" maxLength={1000} rows={2} />
        </label>
      )}
      {error && (
        <p role="alert" className="ll-error">
          {error}
        </p>
      )}
      <button className="ll-primary" disabled={busy}>
        {t(
          "Send private claim",
          "Hantar tuntutan peribadi",
          "发送私密认领申请",
        )}
      </button>
    </form>
  );
}
function ClaimCard({
  c,
  desk,
  t,
  lang,
  mutate,
}: {
  c: Claim;
  desk: Desk;
  t: T;
  lang: Lang;
  mutate: Mutate;
}) {
  const [key, setKey] = useState(""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [code, setCode] = useState("");
  const item = desk.reports.find((r) => r.id === c.found),
    owner = desk.actor === c.owner,
    finder = desk.actor === c.finder;
  const drop = desk.pickups?.find((d) => d.found === c.found);
  const meeting = desk.meetings?.find((m) => m.claim === c.id);
  const ready = drop
    ? !!drop.received
    : meeting
      ? !!meeting.agreed
      : !!c.expires || !desk.points;
  async function act(type: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setErr("");
    try {
      const res = await mutate({ type, id: c.id, ...extra });
      if (res.code) setKey(res.code);
      if (res.error) setErr(res.error);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="ll-case">
      <div className="ll-case-head">
        <span className="ll-symbol">
          <Handshake size={22} />
        </span>
        <div>
          <small>{dateText(c.created, lang)}</small>
          <h3>
            {item?.title || t("Item claim", "Tuntutan barang", "物品认领")}
          </h3>
        </div>
        <span className="ll-tag">{label(t, c.status)}</span>
      </div>
      <div
        className="ll-steps"
        aria-label={t("Recovery progress", "Kemajuan pemulangan", "归还进度")}
      >
        {[
          t("Claim", "Tuntutan", "申请"),
          t("Review", "Semakan", "审核"),
          t("Handover", "Serahan", "交接"),
          t("Returned", "Dipulangkan", "归还"),
        ].map((x, i) => (
          <span
            key={x}
            className={
              i <=
              (c.status === "returned"
                ? 3
                : c.finderAt
                  ? 2
                  : c.status === "approved"
                    ? 1
                    : 0)
                ? "done"
                : ""
            }
          >
            {x}
          </span>
        ))}
      </div>
      <details>
        <summary>
          {t(
            "Private ownership proof",
            "Bukti pemilikan peribadi",
            "私密认领证明",
          )}
        </summary>
        {c.question && <p>{c.question}</p>}
        <p>{c.proof}</p>
        {c.clue && (
          <p>
            <b>{t("Finder’s clue", "Petunjuk penemu", "拾获者线索")}</b> ·{" "}
            {c.clue}
          </p>
        )}
      </details>
      {c.status === "pending" && c.canReview && !owner && (
        <div className="ll-buttons">
          <button
            disabled={busy}
            className="ll-primary"
            onClick={() => act("review", { approve: true })}
          >
            {t("Approve claim", "Luluskan tuntutan", "批准认领")}
          </button>
          <button
            disabled={busy}
            className="ll-secondary"
            onClick={() => act("review", { approve: false })}
          >
            {t("Decline", "Tolak", "拒绝")}
          </button>
        </div>
      )}
      {c.status === "pending" && owner && (
        <p className="ll-hint">
          {t(
            "Waiting for the finder or channel owner to review your proof.",
            "Menunggu penemu atau pemilik saluran menyemak bukti anda.",
            "等待拾获者或频道创建者审核。",
          )}
        </p>
      )}
      <ClaimConversation desk={desk} c={c} mutate={mutate} t={t} />
      <ClaimPickup desk={desk} claim={c} t={t} mutate={mutate} />
      {c.status === "approved" && ready && !c.finderAt && owner && (
        <div className="ll-codebox">
          <p>
            {drop
              ? t(
                  "Show this code to the staff at the collection point.",
                  "Tunjukkan kod ini kepada petugas kaunter.",
                  "请向领取点工作人员出示此码。",
                )
              : t(
                  "Meet the finder and show your one-time collection code.",
                  "Temui penemu dan tunjukkan kod serahan sekali guna.",
                  "与拾获者见面并出示一次性交接码。",
                )}
          </p>
          {key && <strong className="ll-code">{key}</strong>}
          <button
            disabled={busy}
            className="ll-secondary"
            onClick={() => act("issue")}
          >
            <KeyRound size={16} />
            {key || c.expires
              ? t("Generate a new code", "Jana kod baharu", "生成新码")
              : t("Get handover code", "Dapatkan kod serahan", "获取交接码")}
          </button>
          {c.expires && (
            <small>
              {t("Valid until", "Sah sehingga", "有效期至")}{" "}
              {new Date(c.expires).toLocaleString(
                lang === "zh" ? "zh-CN" : lang === "ms" ? "ms-MY" : "en-GB",
              )}
            </small>
          )}
        </div>
      )}
      {c.status === "approved" && ready && !drop && finder && !c.finderAt && (
        <form
          className="ll-form"
          onSubmit={(e) => {
            e.preventDefault();
            void act("redeem", { code });
          }}
        >
          <label>
            {t("Owner’s handover code", "Kod serahan pemilik", "失主的交接码")}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              maxLength={30}
              autoComplete="off"
            />
          </label>
          <button className="ll-primary" disabled={busy}>
            {t("Verify collection", "Sahkan serahan", "核验交接")}
          </button>
        </form>
      )}
      {c.status === "approved" &&
        c.finderAt &&
        (owner ? (
          <button
            className="ll-primary"
            disabled={busy}
            onClick={() => act("confirm")}
          >
            <CheckCheck size={17} />
            {t(
              "Confirm I received my item",
              "Sahkan saya menerima barang",
              "确认我已收到物品",
            )}
          </button>
        ) : (
          <p className="ll-hint">
            {t(
              "Collection verified. Waiting for the owner to confirm.",
              "Serahan disahkan. Menunggu pengesahan pemilik.",
              "已核验交接，等待失主确认。",
            )}
          </p>
        ))}
      {c.status === "returned" && (
        <p className="ll-hint">
          <ShieldCheck size={17} />
          {t(
            "Both parties confirmed the return.",
            "Kedua-dua pihak mengesahkan pemulangan.",
            "双方已确认归还。",
          )}
        </p>
      )}
      {err && (
        <p role="alert" className="ll-error">
          {err}
        </p>
      )}
    </article>
  );
}
export default function Recovery({
  desk,
  t,
  lang,
  mutate,
  claim,
  report,
}: {
  desk: Desk;
  t: T;
  lang: Lang;
  mutate: Mutate;
  claim: (m: Match) => void;
  report: (r: Item) => void;
}) {
  const matches = desk.matches.filter(
    (m) =>
      !desk.claims.some(
        (c) =>
          c.found === m.found && c.lost === m.lost && c.status !== "rejected",
      ),
  );
  return (
    <>
      <div className="ll-pagehead">
        <div>
          <p className="ll-kicker">
            <Handshake size={15} />
            {t("ITEM RECOVERY", "PEMULANGAN BARANG", "物品寻回")}
          </p>
          <h1>{t("Recovery desk", "Meja pemulangan", "寻回服务台")}</h1>
          <p>
            {t(
              "Review possible matches, verify ownership and complete a return.",
              "Semak padanan, sahkan pemilikan dan selesaikan pemulangan.",
              "查看潜在匹配、核验所有权并完成归还。",
            )}
          </p>
        </div>
      </div>
      {!!desk.finderMatches?.length && (
        <section className="ll-section">
          <h2>
            {t(
              "Matches for items you found",
              "Padanan untuk barang yang anda jumpa",
              "您拾获物品的匹配",
            )}
          </h2>
          {desk.finderMatches
            .filter(
              (m) =>
                !desk.claims.some(
                  (c) =>
                    c.lost === m.lost &&
                    c.found === m.found &&
                    c.status !== "rejected",
                ),
            )
            .map((m) => {
              const lost = desk.reports.find((r) => r.id === m.lost),
                found = desk.reports.find((r) => r.id === m.found);
              return (
                lost &&
                found && (
                  <article key={m.lost + m.found} className="ll-match">
                    <MatchPhoto
                      matched={lost}
                      own={found}
                      actor={desk.actor}
                      t={t}
                    />
                    <div>
                      <h3>{found.title}</h3>
                      <p>
                        {t(
                          "Possible lost report",
                          "Laporan kehilangan sepadan",
                          "可能对应的遗失报告",
                        )}{" "}
                        · {lost.title} · {m.score}/100
                      </p>
                      <button
                        className="ll-secondary"
                        onClick={() => report(lost)}
                      >
                        {t(
                          "View lost report",
                          "Lihat laporan kehilangan",
                          "查看遗失报告",
                        )}
                      </button>
                    </div>
                  </article>
                )
              );
            })}
        </section>
      )}
      <StaffQueue desk={desk} t={t} mutate={mutate} />
      <section className="ll-section">
        <h2>
          {t("Possible matches", "Padanan berpotensi", "潜在匹配")}{" "}
          <small>{matches.length}</small>
        </h2>
        {matches.length === 0 ? (
          <p className="ll-empty">
            {t(
              "New matches will appear here when a found report fits one of your lost items.",
              "Padanan baharu akan muncul apabila laporan penemuan sepadan dengan barang hilang anda.",
              "有拾获报告与您的遗失物品匹配时，将显示在此处。",
            )}
          </p>
        ) : (
          matches.map((m) => {
            const r = desk.reports.find((r) => r.id === m.found)!,
              l = desk.reports.find((r) => r.id === m.lost)!;
            return (
              <article className="ll-match" key={m.lost + m.found}>
                <MatchPhoto matched={r} own={l} actor={desk.actor} t={t} />
                <div>
                  <span className="ll-score">
                    <Sparkles size={14} />
                    {m.score}/100 ·{" "}
                    {t("Match score", "Skor padanan", "匹配得分")}
                  </span>
                  <h3>{r.title}</h3>
                  <p>
                    {t("May match", "Mungkin sepadan dengan", "可能匹配")}{" "}
                    <b>{l.title}</b>
                  </p>
                  <p>
                    <MapPin size={14} />
                    {r.location}
                  </p>
                  <div className="ll-reasons">
                    {m.reasons.map((k) => (
                      <span key={k}>{label(t, k)}</span>
                    ))}
                  </div>
                  <div className="ll-buttons">
                    <button className="ll-primary" onClick={() => claim(m)}>
                      {t("Claim this item", "Tuntut barang ini", "认领此物")}
                    </button>
                    <button className="ll-secondary" onClick={() => report(r)}>
                      {t("View report", "Lihat laporan", "查看报告")}
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
      <section className="ll-section">
        <h2>
          {t("Claims & handovers", "Tuntutan dan serahan", "认领与交接")}{" "}
          <small>{desk.claims.length}</small>
        </h2>
        {desk.claims.length ? (
          desk.claims.map((c) => (
            <ClaimCard
              key={
                desk.actor +
                c.id +
                (desk.meetings?.find((m) => m.claim === c.id)?.proposal || "")
              }
              c={c}
              desk={desk}
              t={t}
              lang={lang}
              mutate={mutate}
            />
          ))
        ) : (
          <p className="ll-empty">
            {t(
              "Your claims and handovers will appear here.",
              "Tuntutan dan serahan anda akan dipaparkan di sini.",
              "您的认领与交接记录将显示在此处。",
            )}
          </p>
        )}
      </section>
    </>
  );
}
