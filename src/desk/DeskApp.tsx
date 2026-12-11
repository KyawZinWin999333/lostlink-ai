import { FinderPickup } from "./Pickup";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  Globe2,
  Handshake,
  Image as ImageIcon,
  Layers3,
  LockKeyhole,
  MapPin,
  Plus,
  Search,
  UsersRound,
  X,
} from "lucide-react";
import type { LiveDesk } from "./live";
import Channels from "./Channels";
import { StateOptions } from "./Geography";
import { MatchInbox, MatchDestination } from "./MatchNotifications";
import ReportEditor from "./ReportEditor";
import Recovery, { MatchForm } from "./Recovery";
import {
  claimableMatches,
  matchKey,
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
type Page = "board" | "mine" | "recovery" | "community" | "notifications";
type Dialog =
  | { kind: "new"; channelId?: string; initialKind?: "lost" | "found" }
  | { kind: "item" | "edit"; item: Item }
  | { kind: "claim"; match: Match }
  | { kind: "profiles" }
  | null;
const pageFromHash = (): Page => {
  const hash = location.hash.slice(1).split("/")[0];
  return ["mine", "recovery", "community", "notifications"].includes(hash)
    ? (hash as Page)
    : "board";
};
function openedMatchPath() {
  const prefix = "#recovery/match/";
  return location.hash.startsWith(prefix) ? location.hash.slice(prefix.length) : null;
}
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
        {r.scope !== "public" && (
          <span
            className="ll-lock"
            aria-label={desk.channels.find((ch) => ch.id === r.scope)?.name}
          >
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
          {[r.location, r.area, r.state].filter(Boolean).join(" · ")}
        </p>
        {r.status !== "open" && (
          <small className="ll-tag">{label(t, r.status)}</small>
        )}
      </div>
    </button>
  );
}
export default function DeskApp({
  live,
  onSignOut,
}: { live?: LiveDesk; onSignOut?: () => Promise<void> } = {}) {
  const [page, setPage] = useState<Page>(pageFromHash),
    [actor, setActor] = useState(
      () => live?.userId || localStorage.getItem("lostlink.persona") || "maya",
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
    [stateFilter, setStateFilter] = useState(""),
    [areaFilter, setAreaFilter] = useState(""),
    [selectedChannel, setSelectedChannel] = useState(
      () => location.hash.split("/")[1] || "",
    );
  const [matchPath, setMatchPath] = useState(openedMatchPath);
  const [inviteToken, setInviteToken] = useState(
    () => location.hash.split("/")[2] || "",
  );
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
      let d: Desk;
      if (live) d = await live.load();
      else {
        const r = await fetch("/api/desk?as=" + encodeURIComponent(persona), {
          cache: "no-store",
        });
        if (!r.ok) throw Error("Could not load the desk (" + r.status + ").");
        d = await r.json();
      }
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
    if (!live) localStorage.setItem("lostlink.persona", actor);
  }, [actor]);
  useEffect(() => {
    const update = () => {
      if (!writeLock.current && document.visibilityState === "visible")
        void refresh(actor);
    };
    window.addEventListener("focus", update);
    const timer = live
      ? window.setInterval(update, (page === "recovery" || page === "notifications") ? 15000 : 60000)
      : undefined;
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [actor, page]);
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : lang;
    localStorage.setItem("lostlink.lang", lang);
  }, [lang]);
  useEffect(() => {
    const fn = () => {
      setPage(pageFromHash());
      setMatchPath(openedMatchPath());
      setSelectedChannel(location.hash.split("/")[1] || "");
      setInviteToken(location.hash.split("/")[2] || "");
      setDialog(null);
      setQ("");
      setTab("all");
      setStateFilter("");
      setAreaFilter("");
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
        notifications: t("Match notifications", "Pemberitahuan padanan", "匹配通知"),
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
      if (live) {
        const result = await live.save(action, desk);
        await refresh(person);
        return result;
      }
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
  useEffect(() => {
    if (!live || !desk || page !== "board") return;
    const where = location.hash;
    if (where === "#board/lost" || where === "#board/found") {
      history.replaceState(null, "", "#board");
      setDialog({
        kind: "new",
        initialKind: where === "#board/lost" ? "lost" : "found",
      });
    }
  }, [desk, page, live]);
  const currentMatches = desk ? claimableMatches(desk) : [];
  const opened = new Set(desk?.openedMatches ?? []);
  const unread = currentMatches.filter(m => !opened.has(matchKey(m))).length;
  const inboxTitle = t("Match notifications", "Pemberitahuan padanan", "匹配通知");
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
      (mine || r.scope === "public") &&
      (!stateFilter || r.state === stateFilter) &&
      (!areaFilter.trim() ||
        r.area
          .toLocaleLowerCase()
          .includes(areaFilter.trim().toLocaleLowerCase())) &&
      (!q.trim() ||
        [
          r.title,
          r.description,
          r.location,
          r.state,
          r.area,
          label(t, r.category),
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(q.trim().toLocaleLowerCase())),
  );
  function choose(person: string) {
    setDialog(null);
    if (person !== actor) {
      setDesk(null);
      setActor(person);
      setStateFilter("");
      setAreaFilter("");
      setQ("");
      setTab("all");
    }
  }
  const boardItems = (desk?.reports ?? []).filter((r) =>
    mine ? r.owner === actor : r.scope === "public",
  );
  const areas = [
    ...new Set(
      boardItems
        .filter((r) => !stateFilter || r.state === stateFilter)
        .map((r) => r.area)
        .filter(Boolean),
    ),
  ].sort();
  const renderCard = (r: Item) => (
    <ReportCard
      key={r.id}
      r={r}
      desk={desk!}
      lang={lang}
      t={t}
      open={() => setDialog({ kind: "item", item: r })}
    />
  );
  return (
    <div className="ll">
      <header className="ll-header">
        <div className="ll-wrap ll-top">
          <a href="#board" className="ll-brand" aria-label="LostLink home">
            <img
              className="ll-brandmark"
              src="/lostlink-icon.svg"
              width="38"
              height="38"
              alt=""
            />
            LostLink<sup>AI</sup>
          </a>
          <nav
            className="ll-nav"
            aria-label={t("Main navigation", "Navigasi utama", "主导航")}
          >
            {nav("board", t("Noticeboard", "Papan notis", "公告板"), Compass)}
            {nav("community", t("Channels", "Saluran", "频道"), UsersRound)}
            {nav("mine", myTitle, ClipboardList)}
            {nav("recovery", deskTitle, Handshake)}
          </nav>
          <div className="ll-tools">
            <a href="#notifications" className="ll-bell" aria-current={page === "notifications" ? "page" : undefined}
              aria-label={inboxTitle + " (" + unread + " " + t("unread", "belum dibaca", "未读") + ")"} title={inboxTitle}>
              <Bell size={20} aria-hidden="true" />
              {unread > 0 && <span aria-hidden="true">{unread}</span>}
            </a>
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
            {live ? (
              <button
                className="ll-secondary"
                onClick={async () => {
                  try {
                    await onSignOut?.();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {t("Sign out", "Log keluar", "退出登录")}
              </button>
            ) : (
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
                <small>{t("Demo", "Demo", "演示")}</small>
                <ChevronDown size={14} />
              </button>
            )}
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
                  "Search by state and town, or post privately in your community channel.",
                  "Cari mengikut negeri dan bandar, atau lapor secara peribadi dalam saluran komuniti anda.",
                  "按州和城镇查找失物，或在自己的社区频道内发布。",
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
                        {t(
                          "Malaysia noticeboard",
                          "Papan notis Malaysia",
                          "马来西亚公告板",
                        )}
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
                      {t("Community channels", "Saluran komuniti", "社区频道")}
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
                </div>
                <div className="ll-regionfilters">
                  <label>
                    {label(t, "state")}
                    <select
                      value={stateFilter}
                      onChange={(e) => {
                        setStateFilter(e.target.value);
                        setAreaFilter("");
                      }}
                    >
                      <option value="">
                        {t("All Malaysia", "Seluruh Malaysia", "全马")}
                      </option>
                      <StateOptions t={t} />
                    </select>
                  </label>
                  <label>
                    {label(t, "area")}
                    <input
                      list="board-areas"
                      value={areaFilter}
                      onChange={(e) => setAreaFilter(e.target.value)}
                      placeholder={t(
                        "All towns and areas",
                        "Semua bandar dan kawasan",
                        "所有城镇和地区",
                      )}
                    />
                    <datalist id="board-areas">
                      {areas.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>
                  </label>
                  {(stateFilter || areaFilter) && (
                    <button
                      className="ll-inline"
                      onClick={() => {
                        setStateFilter("");
                        setAreaFilter("");
                      }}
                    >
                      {t("Clear location", "Kosongkan lokasi", "清除地点")}
                    </button>
                  )}
                </div>
                {list.length ? (
                  <div className="ll-grid">{list.map(renderCard)}</div>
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
            {page === "notifications" && (
              <MatchInbox desk={desk} matches={currentMatches} opened={opened} t={t} />
            )}
            {page === "recovery" && matchPath !== null && (
              <MatchDestination key={actor + "/" + matchPath} desk={desk} t={t}
                match={currentMatches.find(m => matchKey(m) === matchPath)} opened={opened.has(matchPath)}
                mutate={mutate} claim={m => setDialog({kind:"claim", match:m})}
                report={item => setDialog({kind:"item", item})} />
            )}
            {page === "recovery" && matchPath === null && (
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
              <Channels
                key={actor + ":" + selectedChannel}
                desk={desk}
                selected={selectedChannel}
                inviteToken={inviteToken}
                t={t}
                mutate={mutate}
                post={(channelId) => setDialog({ kind: "new", channelId })}
                card={renderCard}
              />
            )}
          </>
        )}
      </main>
      <footer className="ll-foot">
        <div className="ll-wrap">
          <span>
            <img src="/lostlink-icon.svg" width="18" height="18" alt="" />{" "}
            LostLink AI
          </span>
          {live ? (
            <span>
              {active?.name || t("Your account", "Akaun anda", "你的账户")}
            </span>
          ) : (
            <button onClick={() => setDialog({ kind: "profiles" })}>
              <i />
              {t("Demo workspace", "Ruang kerja demo", "演示工作区")}
              <ChevronDown size={13} />
            </button>
          )}
        </div>
      </footer>
      {dialog?.kind === "profiles" && desk && (
        <Modal
          title={t("Demo profiles", "Profil demo", "演示身份")}
          close={close}
        >
          <p className="ll-muted">
            {t(
              "These four fictional profiles let you try joining a channel, reporting an item and returning it in your own preview.",
              "Gunakan empat profil rekaan ini untuk mencuba keahlian saluran, laporan barang dan pemulangan dalam pratonton anda.",
              "这四个虚构身份可让你在自己的预览中体验加入频道、发布报告和归还物品。",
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
                          "Malaysia noticeboard user",
                          "Pengguna papan notis Malaysia",
                          "马来西亚公告板用户",
                        ),
                        t(
                          "Campus channel owner",
                          "Pemilik saluran kampus",
                          "校园频道创建者",
                        ),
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
            initialKind={dialog.kind === "new" ? dialog.initialKind : undefined}
            desk={desk}
            item={dialog.kind === "edit" ? dialog.item : undefined}
            channelId={dialog.kind === "new" ? dialog.channelId : undefined}
            lang={lang}
            t={t}
            mutate={mutate}
            done={() => {
              close();
              if (dialog.kind !== "new" || !dialog.channelId)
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
                [
                  t(
                    "Landmark or place",
                    "Mercu tanda atau tempat",
                    "地标或地点",
                  ),
                  dialog.item.location,
                ],
                [label(t, "area"), dialog.item.area || "—"],
                [label(t, "state"), dialog.item.state || "—"],
                [t("Date", "Tarikh", "日期"), dateText(dialog.item.date, lang)],
                [
                  t("Posted to", "Dihantar ke", "发布位置"),
                  desk.channels.find((ch) => ch.id === dialog.item.scope)
                    ?.name || label(t, dialog.item.scope),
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
            <FinderPickup
              desk={desk}
              item={
                desk.reports.find((r) => r.id === dialog.item.id) || dialog.item
              }
              mutate={mutate}
              t={t}
            />
            {actor === dialog.item.owner &&
              !desk.pickups?.some((d) => d.found === dialog.item.id) &&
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
