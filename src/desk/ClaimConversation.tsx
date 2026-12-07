import { useState } from "react";
import type { Desk, Claim, Mutate, T } from "./types";
export default function ClaimConversation({
  desk,
  c,
  mutate,
  t,
}: {
  desk: Desk;
  c: Claim;
  mutate: Mutate;
  t: T;
}) {
  const [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  if (!desk.messages || (desk.actor !== c.owner && desk.actor !== c.finder))
    return null;
  const messages = desk.messages.filter((m) => m.claim === c.id);
  const open = c.status === "pending" || c.status === "approved";
  if (!open && !messages.length) return null;
  return (
    <section className="ll-conversation">
      <h4>
        {desk.actor === c.owner
          ? t("Messages with finder", "Mesej dengan penemu", "与拾获者的对话")
          : t(
              "Messages with claimant",
              "Mesej dengan penuntut",
              "与认领人的对话",
            )}
      </h4>
      {messages.map((m) => (
        <div className="ll-note" key={m.id}>
          <small>
            {m.sender === desk.actor
              ? t("You", "Anda", "您")
              : m.sender === c.finder
                ? t("Finder", "Penemu", "拾获者")
                : t("Claimant", "Penuntut", "认领人")}{" "}
            ·{" "}
            {new Date(m.sent).toLocaleString(t("en-MY", "ms-MY", "zh-CN"), {
              timeZone: "Asia/Kuala_Lumpur",
            })}{" "}
            MYT
          </small>
          <p>{m.body}</p>
        </div>
      ))}
      {open && (
        <form
          className="ll-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !body.trim()) return;
            setBusy(true);
            setErr("");
            try {
              await mutate({ type: "message", id: c.id, body: body.trim() });
              setBody("");
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {t("Private message", "Mesej peribadi", "私信")}
            <textarea
              rows={2}
              required
              maxLength={1000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <button className="ll-secondary" disabled={busy || !body.trim()}>
            {t("Send message", "Hantar mesej", "发送消息")}
          </button>
          {err && (
            <p role="alert" className="ll-error">
              {err}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
