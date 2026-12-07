import { useState } from "react";
import type { Desk, Channel, Mutate, T } from "./types";

export default function InvitePanel({
  desk,
  channel,
  mutate,
  t,
}: {
  desk: Desk;
  channel: Channel;
  mutate: Mutate;
  t: T;
}) {
  const invite = desk.invites?.[channel.id];
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const valid = invite?.token && Date.parse(invite.expires) > Date.now();
  const url = new URL(location.href);
  url.hash = "community/" + channel.id + "/" + (invite?.token || "");
  async function change(type: string) {
    setBusy(true);
    setStatus("");
    try {
      await mutate({ type, channel: channel.id });
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="ll-case ll-invite">
      <h3>{t("Invite people", "Jemput ahli", "邀请成员")}</h3>
      <p>
        {t(
          "Share this link with someone you want to invite. You approve each request before they can see reports.",
          "Kongsi pautan ini dengan orang yang ingin dijemput. Luluskan permohonan sebelum mereka boleh melihat laporan.",
          "将链接发给受邀者。只有在您批准申请后，他们才能查看报告。",
        )}
      </p>
      {valid && (
        <>
          <label>
            {t("Invitation link", "Pautan jemputan", "邀请链接")}
            <input
              type="text"
              readOnly
              value={url.href}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <small>
            {t("Expires", "Tamat", "有效期至")}{" "}
            {new Date(invite.expires).toLocaleString(
              t("en-MY", "ms-MY", "zh-CN"),
              { timeZone: "Asia/Kuala_Lumpur" },
            )}{" "}
            MYT
          </small>
        </>
      )}
      <div className="ll-buttons">
        {valid && (
          <button
            className="ll-primary"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url.href);
                setStatus(t("Link copied.", "Pautan disalin.", "已复制链接。"));
              } catch {
                setStatus(
                  t(
                    "Select the link above and copy it.",
                    "Pilih dan salin pautan di atas.",
                    "请选择并复制上面的链接。",
                  ),
                );
              }
            }}
          >
            {t("Copy invite link", "Salin pautan", "复制邀请链接")}
          </button>
        )}
        <button
          className="ll-secondary"
          type="button"
          disabled={busy}
          onClick={() => change("renewInvite")}
        >
          {valid
            ? t("Replace link", "Gantikan pautan", "更换链接")
            : t(
                "Create invitation link",
                "Cipta pautan jemputan",
                "创建邀请链接",
              )}
        </button>
        {valid && (
          <button
            className="ll-inline"
            type="button"
            disabled={busy}
            onClick={() => change("revokeInvite")}
          >
            {t("Disable link", "Nyahaktifkan pautan", "停用链接")}
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
    </section>
  );
}
