// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import DeskApp from "../src/desk/DeskApp";
import { compare } from "../server/matching.js";
import type { Desk, Item, Match } from "../src/desk/types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("shows Paing one alert after Kaung Thiha posts, opens the exact item and keeps it read on the next login", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  history.replaceState(null, "", "#board");
  const lost: Item = {
    id: "lost-test",
    owner: "Paing",
    title: "My navy umbrella",
    kind: "lost",
    description: "Navy folding umbrella",
    category: "umbrella",
    date: "2026-12-11",
    scope: "campus",
    state: "Selangor",
    area: "Shah Alam",
    location: "Campus library",
    created: "2026-12-11T05:00:00Z",
    status: "open",
    language: "en",
    image: null,
  };
  const found: Item = {
    ...lost,
    kind: "found",
    id: "found-test",
    owner: "Kaung Thiha",
    title: "Found navy umbrella",
  };
  let published = false;
  const opened = new Set<string>();
  const live = {
    userId: "Paing",
    async load(): Promise<Desk> {
      const match = published && compare(lost, found);
      return {
        actor: "Paing",
        revision: 1,
        reports: published ? [lost, found] : [lost],
        channels: [],
        people: [],
        claims: [],
        matches: match ? [{ ...match, question: "" } as Match] : [],
        openedMatches: [...opened],
      };
    },
    async save(action: { type: string; lost?: unknown; found?: unknown }) {
      expect(action).toMatchObject({
        type: "openMatch",
        lost: lost.id,
        found: found.id,
      });
      opened.add(lost.id + "/" + found.id);
      return {};
    },
  };
  const owner = render(<DeskApp live={live} />);
  await screen.findByRole("link", { name: "Match notifications (0 unread)" });
  owner.unmount();
  published = true;
  const returned = render(<DeskApp live={live} />);
  fireEvent.click(
    await screen.findByRole("link", { name: "Match notifications (1 unread)" }),
  );
  const alert = await screen.findByRole("link", {
    name: /Found navy umbrella.*My navy umbrella.*Unread/i,
  });
  expect(screen.getAllByText("Unread")).toHaveLength(1);
  expect(alert.getAttribute("href")).toBe(
    "#recovery/match/lost-test/found-test",
  );
  fireEvent.click(alert);
  await screen.findByRole("heading", { name: "Found navy umbrella" });
  await screen.findByRole("button", { name: "Claim this item" });
  await screen.findByRole("link", { name: "Match notifications (0 unread)" });
  returned.unmount();
  history.replaceState(null, "", "#notifications");
  const next = render(<DeskApp live={live} />);
  await screen.findByRole("link", {
    name: /Found navy umbrella.*My navy umbrella.*Read/i,
  });
  expect(screen.queryByText("Unread")).toBeNull();
  next.unmount();
  published = false;
  history.replaceState(null, "", "#recovery/match/lost-test/found-test");
  render(<DeskApp live={live} />);
  await waitFor(() =>
    expect(screen.getByText("This match is no longer available.")).toBeTruthy(),
  );
  expect(
    screen.queryByRole("heading", { name: "Found navy umbrella" }),
  ).toBeNull();
});
