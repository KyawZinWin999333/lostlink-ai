import { useState, type FormEvent, type ReactNode } from "react";
import { MapPin } from "lucide-react";
import type { Action, Desk, Item, Claim, Mutate, Point, T } from "./types";

type Props = { desk: Desk; t: T; mutate: Mutate };
export function availablePoints(
  desk: Desk,
  scope: string,
  state: string,
  town: string,
) {
  const local = (p: Point) =>
    Number(p.town.toLowerCase() === town.trim().toLowerCase());
  return (desk.points || [])
    .filter(
      (p) => p.enabled && !p.staff && p.scope === scope && p.state === state,
    )
    .sort(
      (a, b) =>
        local(b) - local(a) ||
        a.town.localeCompare(b.town) ||
        a.name.localeCompare(b.name),
    );
}
function Address({ point }: { point: Point }) {
  return (
    <div className="ll-counter-address">
      <MapPin size={18} />
      <div>
        <strong>{point.name}</strong>
        <p>
          {point.address} · {point.town}, {point.state}
        </p>
        <p>{point.hours}</p>
      </div>
    </div>
  );
}
function Form({
  mutate,
  action,
  children,
  submit,
}: {
  mutate: Mutate;
  action: (f: FormData) => Action;
  children?: ReactNode;
  submit: string;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await mutate(action(data));
      if (result.error) setError(result.error);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="ll-form" onSubmit={save}>
      {children}
      {error && (
        <p className="ll-error" role="alert">
          {error}
        </p>
      )}
      <button className="ll-secondary" disabled={busy}>
        {submit}
      </button>
    </form>
  );
}
export function CounterChoices({ points, t }: { points: Point[]; t: T }) {
  const [choice, setChoice] = useState(points[0]?.id || "");
  const selected = points.find((p) => p.id === choice) || points[0];
  return (
    <>
      <label>
        {t("Collection point", "Tempat pengambilan", "领取点")}
        <select
          name="point"
          value={selected?.id || ""}
          onChange={(e) => setChoice(e.target.value)}
          required
        >
          {points.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.town}
            </option>
          ))}
        </select>
      </label>
      {selected && <Address point={selected} />}
    </>
  );
}
export function FinderPickup({
  desk,
  item,
  t,
  mutate,
}: Props & { item: Item }) {
  if (
    !desk.points ||
    item.owner !== desk.actor ||
    item.kind !== "found" ||
    item.status === "returned"
  )
    return null;
  const drop = desk.pickups?.find((x) => x.found === item.id),
    point = desk.points.find((p) => p.id === drop?.point);
  const options = availablePoints(desk, item.scope, item.state, item.area);
  const claim = desk.claims.find(
    (c) => c.found === item.id && c.status === "approved",
  );
  const arranged =
    claim &&
    (claim.expires || desk.meetings?.some((m) => m.claim === claim.id));
  return (
    <section className="ll-pickup">
      <h3>{t("Collection arrangements", "Urusan pengambilan", "领取安排")}</h3>
      {drop && point ? (
        <>
          <Address point={point} />
          <p>
            {drop.released
              ? t("Item released", "Barang telah diserahkan", "物品已交付")
              : drop.received
                ? t(
                    "Counter staff have received the item.",
                    "Petugas kaunter telah menerima barang.",
                    "柜台人员已收件。",
                  )
                : t(
                    "With you until counter staff confirm receipt.",
                    "Barang masih bersama anda sehingga petugas mengesahkan penerimaan.",
                    "柜台确认收件前，物品仍由您保管。",
                  )}
          </p>
          {!drop.received && (
            <Form
              mutate={mutate}
              action={() => ({ type: "cancelDropoff", found: item.id })}
              submit={t("Cancel drop-off", "Batalkan serahan", "取消寄存")}
            />
          )}
        </>
      ) : (
        <>
          <p>
            {t(
              "Keep the item for a direct handover, or leave it with an available counter.",
              "Simpan barang untuk serahan terus, atau serahkan di kaunter yang tersedia.",
              "您可保管物品并当面交还，或选择可用柜台。",
            )}
          </p>
          {options.length > 0 && !arranged ? (
            <Form
              mutate={mutate}
              action={(f) => ({
                type: "chooseCounter",
                found: item.id,
                point: f.get("point"),
              })}
              submit={t(
                "Choose this counter",
                "Pilih kaunter ini",
                "选择此柜台",
              )}
            >
              <CounterChoices points={options} t={t} />
            </Form>
          ) : (
            !options.length && (
              <small>
                {t(
                  "No participating counter for this board and state. Arrange a meeting after claim approval.",
                  "Tiada kaunter untuk papan dan negeri ini. Atur pertemuan selepas tuntutan diluluskan.",
                  "此公告板及州暂无合作柜台。认领通过后可约定见面。",
                )}
              </small>
            )
          )}
        </>
      )}
    </section>
  );
}
export function StaffQueue({ desk, t, mutate }: Props) {
  if (!desk.points?.some((p) => p.staff)) return null;
  const rows = (desk.pickups || []).filter(
    (d) => !d.released && desk.points?.some((p) => p.staff && p.id === d.point),
  );
  return (
    <section className="ll-section">
      <h2>
        {t("Counter desk", "Meja kaunter", "柜台工作台")}{" "}
        <small>{rows.length}</small>
      </h2>
      {!rows.length && (
        <p className="ll-empty">
          {t(
            "No items awaiting drop-off or collection.",
            "Tiada barang menunggu serahan atau pengambilan.",
            "暂无待寄存或领取物品。",
          )}
        </p>
      )}
      {rows.map((d) => (
        <article key={d.found} className="ll-case">
          <h3>{desk.reports.find((r) => r.id === d.found)?.title}</h3>
          <p>{desk.points?.find((p) => p.id === d.point)?.name}</p>
          {!d.received ? (
            <Form
              mutate={mutate}
              action={() => ({
                type: "receiveDropoff",
                found: d.found,
                point: d.point,
              })}
              submit={t(
                "I have received this item",
                "Saya telah menerima barang ini",
                "我已收到这件物品",
              )}
            >
              <p>
                {t(
                  "Confirm when you have the item at the counter.",
                  "Sahkan apabila barang sudah berada di kaunter.",
                  "请在物品送达柜台后确认。",
                )}
              </p>
            </Form>
          ) : d.releaseClaim ? (
            <Form
              mutate={mutate}
              action={(f) => ({
                type: "redeem",
                id: d.releaseClaim,
                code: f.get("code"),
              })}
              submit={t(
                "Verify code and release item",
                "Sahkan kod dan serahkan barang",
                "核验领取码并交付物品",
              )}
            >
              <label>
                {t(
                  "Owner’s collection code",
                  "Kod pengambilan pemilik",
                  "失主领取码",
                )}
                <input required name="code" maxLength={30} autoComplete="off" />
              </label>
            </Form>
          ) : (
            <p>
              {t(
                "In counter custody · awaiting an approved claim",
                "Di kaunter · menunggu tuntutan diluluskan",
                "柜台已保管 · 等待认领批准",
              )}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
export function ClaimPickup({
  desk,
  claim: c,
  t,
  mutate,
}: Props & { claim: Claim }) {
  if (
    !["approved", "returned"].includes(c.status) ||
    !desk.points ||
    (c.owner !== desk.actor && c.finder !== desk.actor)
  )
    return null;
  const drop = desk.pickups?.find((d) => d.found === c.found),
    point = desk.points.find((p) => p.id === drop?.point);
  if (drop && point)
    return (
      <section className="ll-pickup">
        <h3>
          {drop.released
            ? t("Collected at counter", "Diambil di kaunter", "已在柜台领取")
            : drop.received
              ? t("Ready for pickup", "Sedia untuk diambil", "可以领取")
              : t(
                  "Waiting for drop-off",
                  "Menunggu serahan ke kaunter",
                  "等待送达柜台",
                )}
        </h3>
        {drop.received || desk.actor === c.finder ? (
          <Address point={point} />
        ) : (
          <p>
            {t(
              "Pickup instructions appear when staff receive the item.",
              "Arahan pengambilan dipaparkan selepas petugas menerima barang.",
              "柜台收件后将显示领取指引。",
            )}
          </p>
        )}
      </section>
    );
  const m = desk.meetings?.find((m) => m.claim === c.id);
  if (c.finderAt && !m) return null;
  const format = (date: string) =>
    new Date(date).toLocaleString(t("en-MY", "ms-MY", "zh-CN"), {
      timeZone: "Asia/Kuala_Lumpur",
      dateStyle: "medium",
      timeStyle: "short",
    });
  return (
    <section className="ll-pickup">
      <h3>{t("Direct handover", "Serahan terus", "当面交还")}</h3>
      {m && (
        <div>
          <strong>{m.place}</strong>
          <p>{format(m.when)} (MYT)</p>
          <p>
            {m.agreed
              ? t(
                  "Meeting confirmed by both people.",
                  "Pertemuan disahkan oleh kedua-dua pihak.",
                  "双方已确认见面。",
                )
              : t(
                  "Waiting for the other person to accept.",
                  "Menunggu persetujuan pihak satu lagi.",
                  "等待对方确认。",
                )}
          </p>
        </div>
      )}
      {m && !m.agreed && !c.finderAt && desk.actor !== m.proposer && (
        <Form
          mutate={mutate}
          action={() => ({
            type: "acceptMeeting",
            id: c.id,
            proposal: m.proposal,
          })}
          submit={t("Accept meeting", "Setuju untuk bertemu", "接受见面安排")}
        />
      )}
      {!c.finderAt && (
        <details open={!m}>
          <summary>
            {m
              ? t(
                  "Suggest a different time or place",
                  "Cadangkan masa atau lokasi lain",
                  "建议其他时间或地点",
                )
              : t("Arrange a meeting", "Atur pertemuan", "约定见面")}
          </summary>
          <Form
            mutate={mutate}
            action={(f) => ({
              type: "proposeMeeting",
              id: c.id,
              place: f.get("place"),
              when: new Date(String(f.get("when")) + ":00+08:00").toISOString(),
            })}
            submit={t(
              "Send meeting proposal",
              "Hantar cadangan",
              "发送见面建议",
            )}
          >
            <label>
              {t(
                "Public meeting place and landmark",
                "Tempat awam dan mercu tanda",
                "公共会面地点及地标",
              )}
              <input required minLength={3} maxLength={200} name="place" />
            </label>
            <label>
              {t(
                "Date and time in Malaysia",
                "Tarikh dan masa di Malaysia",
                "马来西亚日期与时间",
              )}
              <input required name="when" type="datetime-local" />
            </label>
          </Form>
        </details>
      )}
    </section>
  );
}
