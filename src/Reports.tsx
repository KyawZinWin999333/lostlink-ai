import { useEffect, useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ClipboardList,
  MapPin,
  Plus,
  Search,
  Tag,
} from "lucide-react";
import { supabase } from "./client";

type Kind = "lost" | "found";
type Item = {
  id: string;
  report_type: Kind;
  title: string;
  description_original: string;
  location_name: string | null;
  status: string;
  created_at: string;
};

export function ReportForm({
  kind,
  owner,
  onSaved,
}: {
  kind: Kind;
  owner: string;
  onSaved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lost = kind === "lost";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || pending) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "").trim();
    const title = field("title");
    const description = field("description");
    const location = field("location");
    if (title.length < 2 || description.length < 3 || !location) {
      setError(
        "Enter an item name of at least 2 characters, a description of at least 3, and a location.",
      );
      return;
    }
    setPending(true);
    setError("");
    try {
      const { error: failure } = await supabase.from("reports").insert({
        reporter_id: owner,
        report_type: kind,
        title,
        description_original: description,
        description_language: field("language"),
        location_name: location,
        visibility_scope: "public",
      });
      if (failure)
        setError(
          "Could not confirm your report. Check My reports before trying again. " +
            failure.message,
        );
      else onSaved();
    } catch {
      setError("Connection interrupted. Check My reports before trying again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="sheet">
      <a className="back" href="#home">
        <ChevronLeft size={16} /> Home
      </a>
      <span className={"sheet-icon " + (lost ? "lost-icon" : "found-icon")}>
        {lost ? <Search /> : <Tag />}
      </span>
      <h1>{lost ? "Report a lost item" : "Report a found item"}</h1>
      <p className="intro">
        These details will be public. Keep contact details and private ownership
        clues out of the description.
      </p>
      <form onSubmit={submit}>
        <label>
          Item name
          <input
            name="title"
            placeholder="e.g. Black wallet"
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            placeholder="Colour, material, or other visible details"
            required
            minLength={3}
            maxLength={3000}
            rows={4}
          />
        </label>
        <label>
          Description language
          <select name="language" defaultValue="en">
            <option value="en">English</option>
            <option value="ms-MY">Bahasa Melayu</option>
            <option value="zh-Hans">简体中文 · Chinese</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>
          {lost ? "Last seen location" : "Found location"}
          <input
            name="location"
            placeholder="e.g. Main library entrance"
            required
            maxLength={250}
          />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={pending}>
          {pending ? "Saving…" : "Save report"}
        </button>
      </form>
    </section>
  );
}

const pageSize = 12;
const statusNames: Record<string, string> = {
  open: "Open",
  matched: "Matched",
  claim_pending: "Claim pending",
  returned: "Returned",
  closed: "Closed",
};

export function Reports({ owner, posted }: { owner: string; posted: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!supabase) return;
    const controller = new AbortController();
    async function readReports() {
      setLoading(true);
      setError("");
      try {
        const start = page * pageSize;
        const { data, error: failure } = await supabase!
          .from("reports")
          .select(
            "id,report_type,title,description_original,location_name,status,created_at",
          )
          .eq("reporter_id", owner)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(start, start + pageSize)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (failure) throw failure;
        setMore(data.length > pageSize);
        setItems(data.slice(0, pageSize) as Item[]);
      } catch {
        if (!controller.signal.aborted)
          setError(
            "Could not load your reports. Check your connection and try again.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void readReports();
    return () => controller.abort();
  }, [owner, page, attempt]);
  return (
    <section className="reports-page">
      <a className="back" href="#home">
        <ChevronLeft size={16} /> Home
      </a>
      <div className="section-head">
        <h1>My reports</h1>
        <a className="primary compact" href="#home">
          <Plus size={17} /> New report
        </a>
      </div>
      {posted && (
        <p className="success" role="status">
          Report saved.
        </p>
      )}
      {loading ? (
        <p role="status">Loading reports…</p>
      ) : error ? (
        <div className="notice" role="alert">
          {error}{" "}
          <button className="text-link" onClick={() => setAttempt(attempt + 1)}>
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="empty">
          <ClipboardList size={32} />
          <h2>{page ? "No more reports" : "Your reports will appear here"}</h2>
          {!page && (
            <a href="#home" className="text-link">
              Start your first report
            </a>
          )}
        </div>
      ) : (
        <div className="report-list">
          {items.map((item) => (
            <article key={item.id}>
              <div className="report-top">
                <span className={"type " + item.report_type}>
                  {item.report_type === "lost" ? (
                    <Search size={15} />
                  ) : (
                    <Tag size={15} />
                  )}{" "}
                  {item.report_type === "lost" ? "Lost" : "Found"}
                </span>
                <span className="status">
                  {statusNames[item.status] ?? item.status}
                </span>
              </div>
              <h2>{item.title}</h2>
              <p className="description">{item.description_original}</p>
              <div className="report-foot">
                {item.location_name && (
                  <span>
                    <MapPin size={14} />
                    {item.location_name}
                  </span>
                )}
                <time dateTime={item.created_at}>
                  {new Date(item.created_at).toLocaleDateString("en-MY", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </time>
              </div>
            </article>
          ))}
        </div>
      )}
      {!loading && !error && (page > 0 || more) && (
        <div className="pagination">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button disabled={!more} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}
