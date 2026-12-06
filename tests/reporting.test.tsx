// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentType } from "react";

let App: ComponentType;
const userId = "cf59a319-7cf9-412b-a648-f05d85045a98";
const user = {
  id: userId,
  aud: "authenticated",
  email: "tester@example.test",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-12-04T10:00:00Z",
};
const token =
  [
    { alg: "HS256", typ: "JWT" },
    {
      sub: userId,
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    },
  ]
    .map((value) => btoa(JSON.stringify(value)).replace(/=/g, ""))
    .join(".") + ".dGVzdA";
type SavedReport = {
  id: string;
  title: string;
  reporter_id: string;
  report_type: string;
  description_language: string;
  location_name: string;
};
const reports: SavedReport[] = [];
const filters: string[] = [];
let rejectNextSave = false;
const liveChannels: {
  id: string;
  name: string;
  area: string;
  state: string;
  category: string;
  owner: string;
  joined: boolean;
  pending: boolean;
  requests: string[];
  description: string;
}[] = [];

beforeAll(async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://lostlink-test.example");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_local_test");
  window.scrollTo = () => {};
  vi.stubGlobal(
    "fetch",
    async (request: RequestInfo | URL, options?: RequestInit) => {
      const url = new URL(
        request instanceof Request ? request.url : String(request),
      );
      if (url.pathname.endsWith("/token")) {
        return Response.json({
          access_token: token,
          token_type: "bearer",
          refresh_token: "test-refresh",
          expires_in: 3600,
          user,
        });
      }
      if (url.pathname.endsWith("/logout"))
        return new Response(null, { status: 204 });
      if (url.pathname === "/rest/v1/rpc/lostlink_snapshot") {
        return Response.json({
          actor: userId,
          revision: 0,
          people: [{ id: userId, name: "Tester", initials: "T" }],
          channels: liveChannels,
          reports: [],
          claims: [],
          matches: [],
        });
      }
      if (url.pathname === "/rest/v1/rpc/lostlink_apply") {
        expect(new Headers(options?.headers).get("authorization")).toBe(
          "Bearer " + token,
        );
        const { a } = JSON.parse(String(options?.body));
        expect(a.type).toBe("createChannel");
        expect(a.requestId).toBeTruthy();
        expect(a.actor).toBeUndefined();
        const channel = {
          ...a,
          id: crypto.randomUUID(),
          owner: userId,
          joined: true,
          pending: false,
          requests: [],
        };
        liveChannels.push(channel);
        return Response.json({ channel: channel.id });
      }
      if (url.pathname === "/rest/v1/reports") {
        if (options?.method === "POST") {
          if (rejectNextSave) {
            rejectNextSave = false;
            return Response.json(
              { message: "Report could not be saved", code: "TEST" },
              { status: 400 },
            );
          }
          const payload = JSON.parse(String(options.body));
          reports.push({
            ...payload,
            id: crypto.randomUUID(),
            status: "open",
            created_at: new Date().toISOString(),
          });
          return new Response(null, { status: 201 });
        }
        const filter = url.searchParams.get("reporter_id") ?? "";
        filters.push(filter);
        return Response.json(
          reports.filter((item) => filter === "eq." + item.reporter_id),
        );
      }
      throw new Error("Unexpected test endpoint " + url.pathname);
    },
  );
  App = (await import("../src/App")).default;
});

afterEach(async () => {
  cleanup();
  await (
    await import("../src/client")
  ).supabase?.auth.signOut({ scope: "local" });
  reports.length = 0;
  filters.length = 0;
  rejectNextSave = false;
});

async function openPage(page: string) {
  window.history.replaceState({}, "", "/#" + page);
  return render(<App />);
}

async function signIn() {
  await screen.findByRole("heading", { name: "Sign in" });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: user.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "fixture-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

it("signs in from the lost form, saves under the signed-in user, and retrieves the report on remount", async () => {
  const view = await openPage("lost");
  await signIn();
  await screen.findByRole("heading", { name: "Report a lost item" });
  fireEvent.change(screen.getByLabelText("Item name"), {
    target: { value: "Black wallet" },
  });
  fireEvent.change(screen.getByLabelText("Description", { exact: true }), {
    target: { value: "Dompet hitam dengan zip." },
  });
  fireEvent.change(screen.getByLabelText("Description language"), {
    target: { value: "ms-MY" },
  });
  fireEvent.change(screen.getByLabelText("Last seen location"), {
    target: { value: "Main library entrance" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save report" }));
  await screen.findByRole("heading", { name: "Black wallet" });
  expect(reports[0]).toMatchObject({
    reporter_id: userId,
    report_type: "lost",
    description_language: "ms-MY",
    location_name: "Main library entrance",
  });
  view.unmount();
  await openPage("reports");
  await screen.findByRole("heading", { name: "Black wallet" });
  expect(filters.every((filter) => filter === "eq." + userId)).toBe(true);
});

it("retains found report input after a failed save and saves once on retry", async () => {
  await openPage("found");
  await signIn();
  await screen.findByRole("heading", { name: "Report a found item" });
  fireEvent.change(screen.getByLabelText("Item name"), {
    target: { value: "Canvas bag" },
  });
  fireEvent.change(screen.getByLabelText("Description", { exact: true }), {
    target: { value: "A blue canvas bag" },
  });
  fireEvent.change(screen.getByLabelText("Found location"), {
    target: { value: "Station entrance" },
  });
  rejectNextSave = true;
  fireEvent.click(screen.getByRole("button", { name: "Save report" }));
  await screen.findByRole("alert");
  expect(screen.getByDisplayValue("Canvas bag")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Save report" }));
  await screen.findByRole("heading", { name: "Canvas bag" });
  expect(reports.filter((row) => row.title === "Canvas bag")).toHaveLength(1);
  expect(reports.at(-1)?.report_type).toBe("found");
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(window.location.hash).toBe("#home"));
  fireEvent.click(screen.getByRole("link", { name: /I found something/ }));
  await screen.findByRole("heading", { name: "Sign in" });
});

it("opens the authenticated community screen and saves a channel through the live database API", async () => {
  await openPage("community");
  await signIn();
  await screen.findByRole("heading", { name: "Community channels" });
  expect(
    screen.queryByRole("button", { name: "Switch demo profile" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Create channel" }));
  const input = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  input("Channel name", "Evening college");
  input("State or federal territory", "Selangor");
  input("Town or area", "Shah Alam");
  fireEvent.click(
    screen.getByRole("button", { name: "Create members-only channel" }),
  );
  await screen.findByRole("heading", { name: "Evening college" });
  expect(liveChannels[0]).toMatchObject({
    name: "Evening college",
    owner: userId,
  });
  expect(screen.getByRole("button", { name: "Post in channel" })).toBeTruthy();
});
