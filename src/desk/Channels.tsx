import InvitePanel from "./InvitePanel";
import { useState, type ReactNode, type FormEvent } from "react";
import {
  ArrowLeft,
  Building2,
  Check,
  GraduationCap,
  Hospital,
  LockKeyhole,
  MapPin,
  Plus,
  School,
  UsersRound,
} from "lucide-react";
import {
  label,
  type Desk,
  type Item,
  type T,
  type Mutate,
  type Action,
} from "./types";
import { PlaceFields } from "./Geography";
const icons = {
  university: GraduationCap,
  school: School,
  company: Building2,
  hospital: Hospital,
  other: UsersRound,
};
const channelType = (t: T, category: string) =>
  label(t, category === "other" ? "communityOther" : category);
export default function Channels({
  desk,
  selected,
  inviteToken,
  t,
  mutate,
  post,
  card,
}: {
  desk: Desk;
  selected: string;
  inviteToken?: string;
  t: T;
  mutate: Mutate;
  post: (id: string) => void;
  card: (r: Item) => ReactNode;
}) {
  const [creating, setCreating] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  const channel = desk.channels.find((c) => c.id === selected);
  async function act(action: Action) {
    setBusy(true);
    setError("");
    try {
      return await mutate(action);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const result = await act({ ...f, type: "createChannel" });
    if (result?.channel) {
      setCreating(false);
      location.hash = "community/" + result.channel;
    }
  }
  const err = error && (
    <p role="alert" className="ll-error">
      {error}
    </p>
  );
  if (selected && !channel)
    return (
      <section className="ll-empty">
        <p>
          {t("Channel unavailable.", "Saluran tidak tersedia.", "频道不可用。")}
        </p>
        <a href="#community">
          {t("All channels", "Semua saluran", "所有频道")}
        </a>
      </section>
    );
  if (channel) {
    const owner = channel.owner === desk.actor,
      items = desk.reports.filter((r) => r.scope === channel.id);
    return (
      <section className="ll-section">
        <a className="ll-back" href="#community">
          <ArrowLeft size={16} />
          {t("All channels", "Semua saluran", "所有频道")}
        </a>
        <div className="ll-channelhead">
          <span className="ll-symbol">
            <LockKeyhole size={22} />
          </span>
          <div>
            <small>
              {channelType(t, channel.category)} · {channel.area},{" "}
              {channel.state}
            </small>
            <h1>{channel.name}</h1>
            {channel.description && <p>{channel.description}</p>}
          </div>
        </div>
        {err}
        {owner && desk.invites && (
          <InvitePanel channel={channel} desk={desk} mutate={mutate} t={t} />
        )}
        {channel.joined ? (
          <>
            <div className="ll-sectionhead">
              <h2>{t("Channel reports", "Laporan saluran", "频道报告")}</h2>
              <button className="ll-primary" onClick={() => post(channel.id)}>
                <Plus size={16} />
                {t("Post in channel", "Lapor dalam saluran", "发布到频道")}
              </button>
            </div>
            {items.length ? (
              <div className="ll-grid">{items.map(card)}</div>
            ) : (
              <p className="ll-empty">
                {t(
                  "No reports yet. Post the first lost or found item.",
                  "Belum ada laporan. Laporkan barang hilang atau dijumpai yang pertama.",
                  "还没有报告。发布第一条失物或拾获报告。",
                )}
              </p>
            )}
          </>
        ) : (
          <div className="ll-case">
            <h3>
              {t(
                "Members-only reports",
                "Laporan untuk ahli sahaja",
                "仅成员可见的报告",
              )}
            </h3>
            <p>
              {channel.pending
                ? t(
                    "Your request is waiting for the channel owner.",
                    "Permohonan anda sedang menunggu semakan pemilik saluran.",
                    "您的申请正在等待频道创建者审核。",
                  )
                : channel.owner && !inviteToken && desk.invites
                  ? t(
                      "Ask the channel owner for an invitation link.",
                      "Minta pautan jemputan daripada pemilik saluran.",
                      "请向频道创建者索取邀请链接。",
                    )
                  : t(
                      "Request to join to see reports, post an item and receive matches here.",
                      "Mohon keahlian untuk melihat laporan, melapor barang dan menerima padanan di sini.",
                      "申请加入以查看报告、发布物品并接收匹配。",
                    )}
            </p>
            {!channel.pending &&
              (!channel.owner || inviteToken || !desk.invites) && (
                <button
                  className="ll-primary"
                  disabled={busy}
                  onClick={() =>
                    act({
                      type: "join",
                      channel: channel.id,
                      invite: inviteToken,
                    })
                  }
                >
                  {t("Request to join", "Mohon keahlian", "申请加入")}
                </button>
              )}
          </div>
        )}
        {owner && (
          <section className="ll-case ll-requests">
            <h3>
              {t("Membership requests", "Permohonan keahlian", "入会申请")} ·{" "}
              {channel.requests.length}
            </h3>
            {channel.requests.length ? (
              channel.requests.map((id) => (
                <div className="ll-request" key={id}>
                  <strong>
                    {desk.people.find((p) => p.id === id)?.name || id}
                  </strong>
                  <div className="ll-buttons">
                    {[true, false].map((approve) => (
                      <button
                        key={String(approve)}
                        className={approve ? "ll-primary" : "ll-secondary"}
                        disabled={busy}
                        onClick={() =>
                          act({
                            type: "admit",
                            channel: channel.id,
                            user: id,
                            approve,
                          })
                        }
                      >
                        {approve
                          ? t("Approve", "Luluskan", "批准")
                          : t("Decline", "Tolak", "拒绝")}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p>
                {t(
                  "There are no pending requests.",
                  "Tiada permohonan tertunda.",
                  "没有待审核申请。",
                )}
              </p>
            )}
          </section>
        )}
      </section>
    );
  }
  const directory = desk.channels.filter((c) =>
    [c.name, c.description, c.area, c.state, channelType(t, c.category)]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <section className="ll-section">
      <div className="ll-pagehead">
        <div>
          <h1>{t("Community channels", "Saluran komuniti", "社区频道")}</h1>
          <p>
            {t(
              "Create a lost-and-found space for your organisation. The owner approves members, and reports stay inside the channel.",
              "Cipta ruang barang hilang untuk organisasi anda. Pemilik meluluskan ahli dan laporan kekal dalam saluran.",
              "为你的机构创建失物招领空间。创建者审核成员，报告仅在频道内可见。",
            )}
          </p>
        </div>
        <button
          className="ll-primary"
          onClick={() => {
            setCreating(!creating);
            setError("");
          }}
        >
          {creating ? (
            t("Cancel", "Batal", "取消")
          ) : (
            <>
              <Plus size={16} />
              {t("Create channel", "Cipta saluran", "创建频道")}
            </>
          )}
        </button>
      </div>
      {creating && (
        <form className="ll-form ll-channel-form" onSubmit={create}>
          <h2>{t("Create a channel", "Cipta saluran baharu", "创建新频道")}</h2>
          <label>
            {t("Channel name", "Nama saluran", "频道名称")}
            <input
              required
              minLength={3}
              maxLength={90}
              name="name"
              placeholder={t(
                "e.g. Lakeside Hospital",
                "cth. Hospital Lakeside",
                "例如 湖畔医院",
              )}
            />
          </label>
          <label>
            {t("Organisation type", "Jenis organisasi", "机构类型")}
            <select name="category" defaultValue="university">
              {Object.keys(icons).map((k) => (
                <option key={k} value={k}>
                  {channelType(t, k)}
                </option>
              ))}
            </select>
          </label>
          <PlaceFields t={t} />
          <label>
            {t(
              "Description (optional)",
              "Keterangan (pilihan)",
              "简介（可选）",
            )}
            <textarea rows={2} name="description" maxLength={360} />
          </label>
          <p className="ll-hint">
            {t(
              "Your channel will have a shareable invitation link. You approve who joins.",
              "Saluran anda akan ada pautan jemputan. Anda meluluskan ahli baharu.",
              "创建频道后，您将获得邀请链接，并可审核入会申请。",
            )}
          </p>
          <button className="ll-primary" disabled={busy}>
            {t(
              "Create members-only channel",
              "Cipta saluran untuk ahli",
              "创建仅限成员的频道",
            )}
          </button>
          {err}
        </form>
      )}
      {!creating && err}
      <label className="ll-channel-search">
        {t("Find a channel", "Cari saluran", "查找频道")}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t(
            "Name, organisation type or location",
            "Nama, jenis organisasi atau lokasi",
            "名称、机构类型或地点",
          )}
        />
      </label>
      <div className="ll-directory">
        {directory.map((ch) => {
          const Icon = icons[ch.category as keyof typeof icons] || UsersRound;
          return (
            <a
              className="ll-channelcard"
              key={ch.id}
              href={"#community/" + ch.id}
            >
              <span className="ll-symbol">
                <Icon size={22} />
              </span>
              <div>
                <small>{channelType(t, ch.category)}</small>
                <h3>{ch.name}</h3>
                <p>
                  <MapPin size={14} />
                  {ch.area}, {ch.state}
                </p>
                <span className="ll-channel-role">
                  {ch.joined ? <Check size={13} /> : <LockKeyhole size={13} />}{" "}
                  {ch.owner === desk.actor
                    ? t("Channel owner", "Pemilik saluran", "频道创建者")
                    : ch.joined
                      ? t("Member", "Ahli", "成员")
                      : ch.pending
                        ? t("Request pending", "Menunggu semakan", "待审核")
                        : ch.owner && desk.invites
                          ? t(
                              "Invitation required",
                              "Jemputan diperlukan",
                              "需要邀请",
                            )
                          : t("Request to join", "Mohon keahlian", "申请加入")}
                </span>
              </div>
            </a>
          );
        })}
      </div>
      {!directory.length && (
        <p className="ll-empty">
          {t(
            "No channels match your search.",
            "Tiada saluran yang sepadan.",
            "没有符合条件的频道。",
          )}
        </p>
      )}
    </section>
  );
}
