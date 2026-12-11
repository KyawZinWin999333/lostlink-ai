import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bell, ChevronRight } from "lucide-react";
import { MatchCard } from "./Recovery";
import {
  matchKey,
  type Desk,
  type Item,
  type Match,
  type Mutate,
  type T,
} from "./types";

export function MatchInbox({
  desk,
  matches,
  opened,
  t,
}: {
  desk: Desk;
  matches: Match[];
  opened: Set<string>;
  t: T;
}) {
  const items = new Map(desk.reports.map((item) => [item.id, item]));
  const time = (m: Match) =>
    Math.max(
      ...[m.lost, m.found].map(
        (id) => Date.parse(items.get(id)?.created || "") || 0,
      ),
    );
  const ordered = [...matches].sort((a, b) => {
    const readOrder =
      Number(opened.has(matchKey(a))) - Number(opened.has(matchKey(b)));
    return (
      readOrder || time(b) - time(a) || matchKey(a).localeCompare(matchKey(b))
    );
  });
  return (
    <section className="ll-section ll-inbox">
      <h1>{t("Match notifications", "Pemberitahuan padanan", "匹配通知")}</h1>
      {ordered.length === 0 && (
        <p className="ll-empty">
          {t(
            "No current matches for your lost items.",
            "Belum ada padanan untuk barang hilang anda.",
            "您的遗失物品目前没有匹配。",
          )}
        </p>
      )}
      {ordered.map((m) => {
        const key = matchKey(m);
        return (
          <a className="ll-alertrow" href={"#recovery/match/" + key} key={key}>
            <Bell size={20} aria-hidden="true" />
            <div>
              <strong>{items.get(m.found)?.title}</strong>
              <small>
                {t("May match", "Mungkin sepadan dengan", "可能匹配")}{" "}
                {items.get(m.lost)?.title}
              </small>
            </div>
            <span className="ll-tag">
              {opened.has(key)
                ? t("Read", "Dibaca", "已读")
                : t("Unread", "Belum dibaca", "未读")}
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </a>
        );
      })}
    </section>
  );
}

export function MatchDestination({
  desk,
  match,
  opened,
  t,
  mutate,
  claim,
  report,
}: {
  desk: Desk;
  match?: Match;
  opened: boolean;
  t: T;
  mutate: Mutate;
  claim: (m: Match) => void;
  report: (item: Item) => void;
}) {
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const save = useRef(mutate);
  save.current = mutate;
  const lost = match?.lost,
    found = match?.found;
  useEffect(() => {
    if (!lost || !found || opened) return;
    let active = true;
    setError("");
    void save.current({ type: "openMatch", lost, found }).catch((e) => {
      if (active) setError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      active = false;
    };
  }, [lost, found, opened, attempt]);
  return (
    <section className="ll-section">
      <a className="ll-back" href="#notifications">
        <ArrowLeft size={16} />
        {t("Match notifications", "Pemberitahuan padanan", "匹配通知")}
      </a>
      <h1>{t("Possible match", "Padanan berpotensi", "可能的匹配")}</h1>
      {match ? (
        <MatchCard desk={desk} m={match} t={t} claim={claim} report={report} />
      ) : (
        <p className="ll-empty">
          {t(
            "This match is no longer available.",
            "Padanan ini tidak lagi tersedia.",
            "此匹配已不可用。",
          )}
        </p>
      )}
      {error && !opened && (
        <p role="alert" className="ll-error">
          {t(
            "Could not mark this notification as read.",
            "Pemberitahuan gagal ditandakan sebagai dibaca.",
            "未能将此通知标为已读。",
          )}{" "}
          <button
            className="ll-inline"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t("Retry", "Cuba lagi", "重试")}
          </button>
        </p>
      )}
    </section>
  );
}
