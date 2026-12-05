import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  Globe2,
  Handshake,
  Image as ImageIcon,
  Layers3,
  Link2,
  LockKeyhole,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UsersRound,
  X,
} from "lucide-react";
import ReportEditor from "./ReportEditor";
import Recovery, { MatchForm } from "./Recovery";
import {
  dateText,
  imageUrl,
  label,
  type Action,
  type Desk,
  type Item,
  type Lang,
  type Match,
  type T,
} from "./types";
import "./desk.css";
type Page = "board" | "mine" | "recovery" | "community";
type Dialog =
  | { kind: "new" }
  | { kind: "item" | "edit"; item: Item }
  | { kind: "claim"; match: Match }
  | { kind: "profiles" }
  | null;
const pageFromHash = (): Page => {
  const hash = location.hash.slice(1);
  return ["mine", "recovery", "community"].includes(hash)
    ? (hash as Page)
    : "board";
};
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => {
      el?.close();
    };
  }, []);
  return (
    <dialog
      className="ll-dialog"
      ref={ref}
      aria-labelledby="ll-modal-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="ll-dialoghead">
        <h2 id="ll-modal-title">{title}</h2>
        <button aria-label="Close" className="ll-iconbtn" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function ReportCard({
  r,
  desk,
  lang,
  t,
  open,
}: {
  r: Item;
  desk: Desk;
  lang: Lang;
  t: T;
  open: () => void;
}) {
  return (
    <button className="ll-card" onClick={open}>
      <div className={"ll-cardphoto ll-c-" + r.category}>
        {r.image ? (
          <img loading="lazy" src={imageUrl(r, desk.actor)} alt="" />
        ) : (
          <div className="ll-fallback">
            <ImageIcon size={30} />
          </div>
        )}
        <span className={"ll-badge " + r.kind}>
          <i />
          {label(t, r.kind)}
        </span>
        {r.scope === "campus" && (
          <span className="ll-lock" aria-label={label(t, "campus")}>
            <LockKeyhole size={13} />
          </span>
        )}
      </div>
      <div className="ll-cardcopy">
        <div className="ll-meta">
          <span>{label(t, r.category)}</span>
          <span>{dateText(r.date, lang)}</span>
        </div>
        <h3>{r.title}</h3>
        <p>
          <MapPin size={15} />
          {r.location}
        </p>
        {r.status !== "open" && (
          <small className="ll-tag">{label(t, r.status)}</small>
        )}
      </div>
    </button>
  );
}
export default function DeskApp() {
  const [page, setPage] = useState<Page>(pageFromHash),
    [actor, setActor] = useState(
      () => localStorage.getItem("lostlink.persona") || "maya",
    ),
    [lang, setLang] = useState<Lang>(() => {
      const l = localStorage.getItem("lostlink.lang");
      return l === "ms" || l === "zh" ? l : "en";
    });
  const [desk, setDesk] = useState<Desk | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [dialog, setDialog] = useState<Dialog>(null);
  const [tab, setTab] = useState("all"),
    [q, setQ] = useState(""),
    [scope, setScope] = useState("any");
  const requestNumber = useRef(0),
    writeLock = useRef(false),
    actorRef = useRef(actor);
  actorRef.current = actor;
  const t: T = (en, ms, zh) => ({ en, ms, zh })[lang];
  async function refresh(persona: string) {
    const id = ++requestNumber.current;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/desk?as=" + encodeURIComponent(persona), {
        cache: "no-store",
      });
      if (!r.ok) throw Error("Could not load the desk (" + r.status + ").");
      const d = await r.json();
      if (id === requestNumber.current && actorRef.current === persona)
        setDesk(d);
    } catch (e) {
      if (id === requestNumber.current) setError((e as Error).message);
    } finally {
      if (id === requestNumber.current) setBusy(false);
    }
  }
  useEffect(() => {
    setDesk(null);
    setDialog(null);
    setNotice("");
    void refresh(actor);
    localStorage.setItem("lostlink.persona", actor);
  }, [actor]);
  useEffect(() => {
    const update = () => {
      if (!writeLock.current && document.visibilityState === "visible")
        void refresh(actor);
    };
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, [actor]);
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : lang;
    localStorage.setItem("lostlink.lang", lang);
  }, [lang]);
  useEffect(() => {
    const fn = () => {
      setPage(pageFromHash());
      setDialog(null);
      setQ("");
      setTab("all");
      setScope("any");
      setNotice("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);
  useEffect(() => {
    document.title =
      {
        board: t("Noticeboard", "Papan notis", "公告板"),
        mine: t("My reports", "Laporan saya", "我的报告"),
        recovery: t("Recovery desk", "Meja pemulangan", "寻回服务台"),
        community: t("Community", "Komuniti", "社区"),
      }[page] + " · LostLink AI";
  }, [page, lang]);
  const close = useCallback(() => setDialog(null), []);
  async function mutate(action: Action) {
    if (!desk || writeLock.current)
      throw Error(
        t(
          "Please wait for the current request.",
          "Sila tunggu permintaan semasa.",
          "请等待当前请求完成。",
        ),
      );
    writeLock.current = true;
    const person = actor;
    try {
      const r = await fetch("/api/desk?as=" + encodeURIComponent(person), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...action, revision: desk.revision }),
      });
      const body = await r.json();
      if (!r.ok) {
        if (r.status === 409) await refresh(person);
        throw Error(body.error || "Request failed.");
      }
      if (actorRef.current === person) {
        ++requestNumber.current;
        setDesk(body.desk);
        setBusy(false);
      }
      return body.result;
    } finally {
      writeLock.current = false;
    }
  }
  const active = desk?.people.find((p) => p.id === actor);
  const nav = (id: Page, name: string, Icon: typeof Compass) => (
    <a
      href={"#" + id}
      aria-current={page === id ? "page" : undefined}
      className={page === id ? "sel" : ""}
    >
      <Icon size={16} />
      {name}
    </a>
  );
  const reportTitle = t("Report an item", "Lapor barang", "发布报告"),
    myTitle = t("My reports", "Laporan saya", "我的报告"),
    deskTitle = t("Recovery desk", "Meja pemulangan", "寻回服务台");
  const mine = page === "mine";
  const list = (desk?.reports || []).filter(
    (r) =>
      (!mine || r.owner === actor) &&
      (tab === "all" || r.kind === tab) &&
      (scope === "any" || r.scope === scope) &&
      (!q.trim() ||
        [r.title, r.description, r.location, label(t, r.category)]
          .join(" ")
          .toLocaleLowerCase()
          .includes(q.trim().toLocaleLowerCase())),
  );
  function choose(person: string) {
    setDialog(null);
    if (person !== actor) {
      setDesk(null);
      setActor(person);
      setScope("any");
      setQ("");
      setTab("all");
    }
  }
  async function member(action: Action) {
    try {
      await mutate(action);
      setNotice(
        t("Membership updated.", "Keahlian dikemas kini.", "成员资格已更新。"),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="ll">
      <header className="ll-header">
        <div className="ll-wrap ll-top">
          <a href="#board" className="ll-brand" aria-label="LostLink home">
            <span>
              <Link2 size={24} strokeWidth={2.7} />
            </span>
            LostLink<sup>AI</sup>
          </a>
          <nav
            className="ll-nav"
            aria-label={t("Main navigation", "Navigasi utama", "主导航")}
          >
            {nav("board", t("Noticeboard", "Papan notis", "公告板"), Compass)}
            {nav("mine", myTitle, ClipboardList)}
            {nav("recovery", deskTitle, Handshake)}
          </nav>
          <div className="ll-tools">
            <label className="ll-lang">
              <Globe2 size={16} />
              <select
                aria-label="Language / Bahasa / 语言"
                value={lang}
                onChange={(e) => setLang(e.target.value as Lang)}
              >
                <option value="en">EN</option>
                <option value="ms">BM</option>
                <option value="zh">中文</option>
              </select>
            </label>
            <button
              className="ll-profile"
              aria-label={t(
                "Switch demo profile",
                "Tukar profil demo",
                "切换演示身份",
              )}
              onClick={() => setDialog({ kind: "profiles" })}
            >
              <span>{active?.initials || "··"}</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
      </header>
      <main className="ll-wrap ll-main">
        {page === "board" && (
          <section className="ll-hero">
            <div className="ll-hero-img" aria-hidden="true" />
            <div className="ll-hero-content">
              <div className="ll-loc">
                <i />
                {t(
                  "MALAYSIA · LOST & FOUND",
                  "MALAYSIA · HILANG & JUMPA",
                  "马来西亚 · 失物招领",
                )}
              </div>
              <h1>
                {t("Lost & found,", "Hilang & jumpa,", "失物招领，")}
                <br />
                <em>{t("closer to home.", "lebih dekat.", "就在身边。")}</em>
              </h1>
              <p>
                {t(
                  "A community board for missing items, helpful finders and safe returns.",
                  "Papan komuniti untuk barang hilang, penemu dan pemulangan yang selamat.",
                  "发布遗失和拾获消息，让每件物品安心回家。",
                )}
              </p>
              <button
                className="ll-primary bright"
                onClick={() => setDialog({ kind: "new" })}
                disabled={!desk}
              >
                <Plus size={18} />
                {reportTitle}
              </button>
            </div>
          </section>
        )}
        {error && (
          <div className="ll-error" role="alert">
            {error}{" "}
            <button className="ll-inline" onClick={() => refresh(actor)}>
              {t("Retry", "Cuba lagi", "重试")}
            </button>
          </div>
        )}
        {notice && (
          <p className="ll-success" role="status">
            <Check size={16} />
            {notice}
          </p>
        )}
        {!desk && busy && (
          <div className="ll-empty" role="status">
            {t(
              "Opening your noticeboard…",
              "Membuka papan notis…",
              "正在打开公告板…",
            )}
          </div>
        )}
        {desk && (
          <>
            {(page === "board" || mine) && (
              <section className="ll-section ll-board">
                <div className="ll-sectionhead">
                  <div>
                    <div className="ll-kicker">
                      <span className="ll-rule" />
                      {mine
                        ? t("YOUR ACTIVITY", "AKTIVITI ANDA", "我的动态")
                        : t("THE NOTICEBOARD", "PAPAN NOTIS", "社区公告板")}
                    </div>
                    {mine ? (
                      <h1>{myTitle}</h1>
                    ) : (
                      <h2>
                        {t("Community reports", "Laporan komuniti", "社区报告")}
                      </h2>
                    )}
                  </div>
                  {mine ? (
                    <button
                      className="ll-primary"
                      onClick={() => setDialog({ kind: "new" })}
                    >
                      <Plus size={16} />
                      {reportTitle}
                    </button>
                  ) : (
                    <a className="ll-community" href="#community">
                      <UsersRound size={16} />
                      {t("My community", "Komuniti saya", "我的社区")}
                      <ChevronRight size={15} />
                    </a>
                  )}
                </div>
                <div className="ll-filters">
                  <div className="ll-tabs">
                    {[
                      ["all", t("All reports", "Semua laporan", "所有报告")],
                      ["lost", label(t, "lost")],
                      ["found", label(t, "found")],
                    ].map(([id, name]) => (
                      <button
                        key={id}
                        className={id === tab ? "on" : ""}
                        aria-pressed={id === tab}
                        onClick={() => setTab(id)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <label className="ll-search">
                    <Search size={17} />
                    <input
                      aria-label={t(
                        "Search items or places",
                        "Cari barang atau tempat",
                        "搜索物品或地点",
                      )}
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder={t(
                        "Search items or places",
                        "Cari barang atau tempat",
                        "搜索物品或地点",
                      )}
                    />
                  </label>
                  <label className="ll-network">
                    <SlidersHorizontal size={15} />
                    <select
                      aria-label={t(
                        "Network filter",
                        "Penapis rangkaian",
                        "网络筛选",
                      )}
                      value={scope}
                      onChange={(e) => setScope(e.target.value)}
                    >
                      <option value="any">
                        {t("All networks", "Semua rangkaian", "所有网络")}
                      </option>
                      <option value="public">{label(t, "public")}</option>
                      <option value="campus">{label(t, "campus")}</option>
                    </select>
                  </label>
                </div>
                {list.length ? (
                  <div className="ll-grid">
                    {list.map((r) => (
                      <ReportCard
                        key={r.id}
                        r={r}
                        desk={desk}
                        lang={lang}
                        t={t}
                        open={() => setDialog({ kind: "item", item: r })}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="ll-empty">
                    <Search />
                    <h3>
                      {t(
                        "No reports found",
                        "Tiada laporan ditemui",
                        "未找到报告",
                      )}
                    </h3>
                    <p>
                      {t(
                        "Try a different search or post an item.",
                        "Cuba carian lain atau laporkan barang.",
                        "请更换搜索条件或发布物品。",
                      )}
                    </p>
                  </div>
                )}
              </section>
            )}
            {page === "recovery" && (
              <Recovery
                desk={desk}
                lang={lang}
                t={t}
                mutate={mutate}
                claim={(m) => setDialog({ kind: "claim", match: m })}
                report={(r) => setDialog({ kind: "item", item: r })}
              />
            )}
            {page === "community" && (
              <section className="ll-section">
                <a href="#board" className="ll-back">
                  <ArrowLeft size={16} />
                  {t("Noticeboard", "Papan notis", "公告板")}
                </a>
                <div className="ll-pagehead">
                  <div>
                    <p className="ll-kicker">
                      <UsersRound size={15} />
                      {t(
                        "PRIVATE COMMUNITY",
                        "KOMUNITI PERSENDIRIAN",
                        "私密社区",
                      )}
                    </p>
                    <h1>
                      {t("Campus community", "Komuniti kampus", "校园社区")}
                    </h1>
                    <p>
                      {t(
                        "Campus reports and matches are visible to approved members.",
                        "Laporan dan padanan kampus boleh dilihat oleh ahli yang diluluskan.",
                        "校园报告和匹配仅对获批成员开放。",
                      )}
                    </p>
                  </div>
                </div>
                <div className="ll-case">
                  <span className="ll-symbol">
                    <ShieldCheck />
                  </span>
                  <h3>
                    {t(
                      "Campus lost & found",
                      "Barang hilang kampus",
                      "校园失物招领",
                    )}
                  </h3>
                  <p>
                    {desk.members
                      ? t(
                          "You are an active member.",
                          "Anda ahli aktif.",
                          "您是已批准成员。",
                        )
                      : desk.requested
                        ? t(
                            "Your membership request is pending review.",
                            "Permohonan keahlian sedang disemak.",
                            "您的入会申请正在审核。",
                          )
                        : t(
                            "Request access to post and browse campus reports.",
                            "Mohon akses untuk melapor dan melihat laporan kampus.",
                            "申请加入以发布和查看校园报告。",
                          )}
                  </p>
                  {!desk.members && !desk.requested && (
                    <button
                      className="ll-primary"
                      onClick={() => member({ type: "join" })}
                    >
                      {t("Request to join", "Mohon keahlian", "申请加入")}
                    </button>
                  )}
                </div>
                {desk.admin && (
                  <div className="ll-case">
                    <h3>
                      {t(
                        "Membership requests",
                        "Permohonan keahlian",
                        "入会申请",
                      )}
                    </h3>
                    {desk.requests.length ? (
                      desk.requests.map((id) => (
                        <div key={id} className="ll-buttons">
                          {desk.people.find((p) => p.id === id)?.name}
                          <button
                            className="ll-secondary"
                            onClick={() =>
                              member({ type: "admit", user: id, approve: true })
                            }
                          >
                            {t("Approve", "Luluskan", "批准")}
                          </button>
                          <button
                            className="ll-secondary"
                            onClick={() =>
                              member({
                                type: "admit",
                                user: id,
                                approve: false,
                              })
                            }
                          >
                            {t("Decline", "Tolak", "拒绝")}
                          </button>
                        </div>
                      ))
                    ) : (
                      <p>
                        {t(
                          "No pending requests.",
                          "Tiada permohonan tertunda.",
                          "没有待审核申请。",
                        )}
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
      <footer className="ll-foot">
        <div className="ll-wrap">
          <span>
            <Link2 size={16} /> LostLink AI
          </span>
          <button onClick={() => setDialog({ kind: "profiles" })}>
            <i />
            {t("Demo workspace", "Ruang kerja demo", "演示工作区")}
            <ChevronDown size={13} />
          </button>
        </div>
      </footer>
      {dialog?.kind === "profiles" && desk && (
        <Modal
          title={t("Demo profiles", "Profil demo", "演示身份")}
          close={close}
        >
          <p className="ll-muted">
            {t(
              "Switch roles to test a recovery in your private workspace. Each profile sees its own claims.",
              "Tukar peranan untuk menguji pemulangan. Setiap profil melihat tuntutannya sendiri.",
              "切换身份以体验完整归还流程。各身份仅查看获准的申请。",
            )}
          </p>
          <div className="ll-profiles">
            {desk.people.map((p, i) => (
              <button key={p.id} onClick={() => choose(p.id)}>
                <span className={"ll-avatar a" + i}>{p.initials}</span>
                <span>
                  <b>{p.name}</b>
                  <small>
                    {
                      [
                        t(
                          "Wallet owner · campus member",
                          "Pemilik dompet · ahli kampus",
                          "钱包失主 · 校园成员",
                        ),
                        t(
                          "Wallet finder · campus member",
                          "Penemu dompet · ahli kampus",
                          "钱包拾获者 · 校园成员",
                        ),
                        t(
                          "Public network member",
                          "Ahli rangkaian awam",
                          "公开网络成员",
                        ),
                        t("Campus reviewer", "Penyemak kampus", "校园审核员"),
                      ][i]
                    }
                  </small>
                </span>
                {p.id === actor ? (
                  <Check size={18} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {desk && dialog && (dialog.kind === "new" || dialog.kind === "edit") && (
        <Modal
          title={
            dialog.kind === "edit"
              ? t("Edit report", "Sunting laporan", "编辑报告")
              : reportTitle
          }
          close={close}
        >
          <ReportEditor
            desk={desk}
            item={dialog.kind === "edit" ? dialog.item : undefined}
            lang={lang}
            t={t}
            mutate={mutate}
            done={() => {
              close();
              location.hash = "mine";
              setTimeout(
                () =>
                  setNotice(
                    t("Report saved.", "Laporan disimpan.", "报告已保存。"),
                  ),
                30,
              );
            }}
          />
        </Modal>
      )}
      {desk && dialog?.kind === "item" && (
        <Modal title={dialog.item.title} close={close}>
          <div className="ll-detail">
            {dialog.item.image && (
              <img src={imageUrl(dialog.item, actor)} alt={dialog.item.title} />
            )}
            <div className="ll-badgerow">
              <span className={"ll-badge " + dialog.item.kind}>
                <i />
                {label(t, dialog.item.kind)}
              </span>
              <span className="ll-tag">{label(t, dialog.item.status)}</span>
            </div>
            <p>{dialog.item.description}</p>
            <dl>
              {[
                [t("Location", "Lokasi", "地点"), dialog.item.location],
                [t("Date", "Tarikh", "日期"), dateText(dialog.item.date, lang)],
                [
                  t("Network", "Rangkaian", "网络"),
                  label(t, dialog.item.scope),
                ],
                [
                  t("Item type", "Jenis barang", "物品类别"),
                  label(t, dialog.item.category),
                ],
              ].map(([a, b]) => (
                <div key={a}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
            {actor === dialog.item.owner &&
              dialog.item.status === "open" &&
              !desk.claims.some(
                (c) =>
                  [c.lost, c.found].includes(dialog.item.id) &&
                  ["pending", "approved"].includes(c.status),
              ) && (
                <button
                  className="ll-secondary"
                  onClick={() => setDialog({ kind: "edit", item: dialog.item })}
                >
                  {t("Edit report", "Sunting laporan", "编辑报告")}
                </button>
              )}
            {desk.matches.some(
              (m) => m.found === dialog.item.id || m.lost === dialog.item.id,
            ) && (
              <a className="ll-primary" href="#recovery" onClick={close}>
                <Layers3 size={15} />
                {t("View possible matches", "Lihat padanan", "查看潜在匹配")}
              </a>
            )}
          </div>
        </Modal>
      )}
      {desk && dialog?.kind === "claim" && (
        <Modal
          title={t("Verify ownership", "Sahkan pemilikan", "核验所有权")}
          close={close}
        >
          <MatchForm
            m={dialog.match}
            desk={desk}
            t={t}
            mutate={mutate}
            done={() => {
              close();
              setNotice(
                t(
                  "Claim sent to the finder.",
                  "Tuntutan dihantar kepada penemu.",
                  "已向拾获者发送认领申请。",
                ),
              );
            }}
          />
        </Modal>
      )}
    </div>
  );
}
