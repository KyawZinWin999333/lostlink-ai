import "./styles.css";
import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowUpRight,
  ChevronLeft,
  ClipboardList,
  Globe2,
  KeyRound,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Tag,
} from "lucide-react";
import { supabase } from "./client";
import { ReportForm, Reports } from "./Reports";

const pages = ["home", "sign-in", "lost", "found", "reports"] as const;
type Page = (typeof pages)[number];

function readPage(): Page {
  const hash = window.location.hash.slice(1);
  return pages.find((page) => page === hash) ?? "home";
}

function Brand() {
  return (
    <a className="brand" href="#home" aria-label="LostLink AI home">
      <img
        className="brand-mark"
        src="/lostlink-icon.svg"
        width="38"
        height="38"
        alt=""
      />
      LostLink<span className="brand-ai">AI</span>
    </a>
  );
}

function Home() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow">
            <MapPin size={14} /> MALAYSIA / LOST &amp; FOUND
          </span>
          <h1 id="hero-title">
            Lost something?
            <br />
            <em>Found something?</em>
          </h1>
          <p>
            Give a missing item a way home. Start with what it looks like and
            where you last saw it.
          </p>
        </div>
        <div className="tag-scene" aria-hidden="true">
          <div className="mapfold" />
          <div className="cord" />
          <div className="luggage-tag">
            <i className="eyelet" />
            <span className="tag-head">
              <img src="/lostlink-icon.svg" width="18" height="18" alt="" />{" "}
              LOSTLINK
            </span>
            <span className="tag-big">
              LOST
              <br />
              &amp; FOUND
            </span>
            <span className="tag-line" />
            <div className="tag-end">
              <span>PROPERTY TAG</span>
              <i className="bars" />
            </div>
          </div>
        </div>
      </section>
      <section className="start-section" aria-labelledby="start-title">
        <div className="section-head">
          <h2 id="start-title">Start a report</h2>
          <a className="text-link" href="#reports">
            My reports <ArrowUpRight size={16} />
          </a>
        </div>
        <div className="actions">
          <a href="#lost" className="action">
            <span className="action-icon lost-icon">
              <Search />
            </span>
            <span>
              <strong>I lost something</strong>
              <small>Describe your missing item.</small>
            </span>
            <ArrowUpRight className="action-arrow" />
          </a>
          <a href="#found" className="action">
            <span className="action-icon found-icon">
              <Tag />
            </span>
            <span>
              <strong>I found something</strong>
              <small>Record what you picked up.</small>
            </span>
            <ArrowUpRight className="action-arrow" />
          </a>
        </div>
      </section>
    </>
  );
}

function SignIn({ target }: { target: Page }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const destination = target === "sign-in" ? "home" : target;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.signInWithPassword({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      if (result.error) setError(result.error.message);
      else window.location.hash = destination;
    } catch {
      setError(
        "Could not reach LostLink. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sheet auth-sheet">
      <a className="back" href="#home">
        <ChevronLeft size={16} /> Home
      </a>
      <span className="sheet-icon">
        <KeyRound />
      </span>
      <h1>Sign in</h1>
      <p className="intro">
        {target === "lost" || target === "found"
          ? "Sign in to save your report and track it later."
          : "Use your LostLink account to report an item or check your reports."}
      </p>
      {!supabase && (
        <p role="status" className="notice">
          Connection setup needed. Add the Supabase URL and publishable key to
          .env.local and restart the app.
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          Email address
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy || !supabase}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </section>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>(readPage);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [sessionError, setSessionError] = useState("");
  const [posted, setPosted] = useState(false);
  useEffect(() => {
    const move = () => {
      setPage(readPage());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", move);
    return () => window.removeEventListener("hashchange", move);
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_, next) => {
      setSession(next);
      setLoading(false);
      if (!next) setPosted(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    document.title =
      {
        home: "Lost & found",
        "sign-in": "Sign in",
        lost: "Report a lost item",
        found: "Report a found item",
        reports: "My reports",
      }[page] + " · LostLink AI";
    if (page !== "reports") setPosted(false);
  }, [page]);
  async function signOut() {
    try {
      const result = await supabase?.auth.signOut({ scope: "local" });
      if (result?.error) throw result.error;
      setSessionError("");
      window.location.hash = "home";
    } catch {
      setSessionError("Sign-out failed. Check your connection and try again.");
    }
  }
  const onSaved = () => {
    setPosted(true);
    window.location.hash = "reports";
  };
  const protectedPage =
    page === "lost" || page === "found" || page === "reports";
  let content;
  if (page === "home" || (page === "sign-in" && session)) content = <Home />;
  else if (loading)
    content = (
      <p role="status" className="sheet">
        Loading your account…
      </p>
    );
  else if (!session || !protectedPage) content = <SignIn target={page} />;
  else if (page === "reports")
    content = (
      <Reports key={session.user.id} owner={session.user.id} posted={posted} />
    );
  else
    content = (
      <ReportForm
        key={session.user.id + page}
        kind={page}
        owner={session.user.id}
        onSaved={onSaved}
      />
    );
  return (
    <>
      <header>
        <div className="frame head-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <a
              className={"nav-item " + (page === "home" ? "active" : "")}
              href="#home"
            >
              Home
            </a>
            <a
              className={"nav-item " + (page === "reports" ? "active" : "")}
              href="#reports"
            >
              <ClipboardList size={16} /> My reports
            </a>
          </nav>
          <div className="account">
            {session ? (
              <button onClick={signOut}>
                <LogOut size={16} /> Sign out
              </button>
            ) : (
              <a href="#sign-in">
                <LogIn size={16} /> Sign in
              </a>
            )}
          </div>
        </div>
      </header>
      <main className="frame">
        {sessionError && (
          <p role="alert" className="notice">
            {sessionError}
          </p>
        )}
        {content}
      </main>
      <footer className="frame">
        <span>
          <img src="/lostlink-icon.svg" width="18" height="18" alt="" />{" "}
          LostLink AI
        </span>
        <span>
          <Globe2 size={15} /> Malaysia
        </span>
      </footer>
    </>
  );
}
