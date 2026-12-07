// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import Recovery from "../src/desk/Recovery";
import ReportEditor from "../src/desk/ReportEditor";
import { type Desk, type Item, type Claim } from "../src/desk/types";
const point = {
  id: "campus-counter",
  name: "Test Campus Security Counter",
  address: "Student Services, counter 1",
  hours: "09:00–17:00 MYT",
  scope: "campus",
  state: "Selangor",
  town: "Shah Alam",
  staff: false,
  enabled: true,
};
const item: Item = {
  id: "bottle",
  kind: "found",
  title: "Green bottle",
  scope: "campus",
  state: point.state,
  area: point.town,
  owner: "finder",
  description: "Green metal bottle",
  location: "Hall",
  language: "en",
  date: "2026-12-07",
  category: "bottle",
  image: null,
  status: "reserved",
  created: "2026-12-07",
};
const claim: Claim = {
  id: "claim",
  lost: "lost",
  found: item.id,
  owner: "owner",
  finder: "finder",
  status: "approved",
  question: "Which mark?",
  proof: "Test mark",
  canReview: false,
  created: "2026-12-07",
};
const desk: Desk = {
  revision: 0,
  actor: "owner",
  reports: [item],
  matches: [],
  claims: [claim],
  people: [],
  channels: [],
  points: [point],
  pickups: [{ found: item.id, point: point.id }],
};
const t = (en: string) => en;
afterEach(cleanup);
it.each(["finder", "owner"])("shows report photos on the %s’s match cards", (actor) => {
  const lost: Item = { ...item, id: "lost", kind: "lost", title: "Lost flask", image: null };
  const found = { ...item, image: "/items/4.webp" };
  const match = { lost: lost.id, found: found.id, score: 90, reasons: [], question: "" };
  const board = {
    ...desk, actor, reports: [lost, found], claims: [], pickups: [],
    matches: actor === "owner" ? [match] : [],
    finderMatches: actor === "finder" ? [match] : [],
  };
  const props = { t, lang: "en" as const, mutate: vi.fn(), claim: vi.fn(), report: vi.fn() };
  const { rerender } = render(<Recovery {...props} desk={board} />);
  expect(screen.getByRole("img", { name: found.title }).getAttribute("src")).toBe(found.image);
  expect(screen.getByText("No photo")).toBeTruthy();
  const signed = "https://example.test/storage/v1/object/sign/report-images/item?token=one";
  rerender(<Recovery {...props} desk={{ ...board, reports: [{ ...lost, image: signed }, found] }} />);
  const photo = screen.getByRole("img", { name: lost.title });
  expect(photo.getAttribute("src")).toBe(signed);
  fireEvent.error(photo);
  expect(screen.getByText("Photo unavailable")).toBeTruthy();
  rerender(<Recovery {...props} desk={{ ...board, reports: [{ ...lost, image: signed + "2" }, found] }} />);
  expect(screen.getByRole("img", { name: lost.title }).getAttribute("src")).toBe(signed + "2");
});
it("shows owners where to collect only when the item is ready", () => {
  const props = {
    t,
    lang: "en" as const,
    mutate: vi.fn(),
    claim: vi.fn(),
    report: vi.fn(),
  };
  const { rerender } = render(<Recovery {...props} desk={desk} />);
  expect(screen.getByText("Waiting for drop-off")).toBeTruthy();
  expect(screen.queryByText(point.name)).toBeNull();
  expect(screen.queryByText("Get handover code")).toBeNull();
  rerender(
    <Recovery
      {...props}
      desk={{
        ...desk,
        pickups: [{ ...desk.pickups![0], received: "2026-12-07" }],
      }}
    />,
  );
  expect(screen.getByText(point.name)).toBeTruthy();
  expect(screen.getByText(/Student Services, counter 1/)).toBeTruthy();
  expect(screen.getByText(point.hours)).toBeTruthy();
  expect(screen.getByText("Get handover code")).toBeTruthy();
});
it("submits a counter receipt and verifies the code in the staff queue", async () => {
  const mutate = vi.fn().mockResolvedValue({});
  const staff = {
    ...desk,
    actor: "staff",
    claims: [],
    points: [{ ...point, staff: true }],
  };
  const props = {
    t,
    lang: "en" as const,
    mutate,
    claim: vi.fn(),
    report: vi.fn(),
  };
  const { rerender } = render(<Recovery {...props} desk={staff} />);
  fireEvent.click(screen.getByText("I have received this item"));
  await waitFor(() =>
    expect(mutate).toHaveBeenCalledWith({
      type: "receiveDropoff",
      found: item.id,
      point: point.id,
    }),
  );
  rerender(
    <Recovery
      {...props}
      desk={{
        ...staff,
        pickups: [
          { ...desk.pickups![0], received: "now", releaseClaim: claim.id },
        ],
      }}
    />,
  );
  fireEvent.change(screen.getByLabelText("Owner’s collection code"), {
    target: { value: "TESTCODE" },
  });
  fireEvent.click(screen.getByText("Verify code and release item"));
  await waitFor(() =>
    expect(mutate).toHaveBeenCalledWith({
      type: "redeem",
      id: claim.id,
      code: "TESTCODE",
    }),
  );
});
it("offers the campus counter when posting a found report in the matching region", () => {
  const channel = {
    id: "campus",
    name: "Practice campus",
    owner: "staff",
    state: point.state,
    area: point.town,
    description: "",
    category: "university",
    joined: true,
    pending: false,
    requests: [],
  };
  render(
    <ReportEditor
      desk={{ ...desk, actor: "finder", channels: [channel] }}
      initialKind="found"
      channelId={channel.id}
      t={t}
      lang="en"
      mutate={vi.fn()}
      done={vi.fn()}
    />,
  );
  expect(
    (
      screen.getByRole("option", {
        name: /Test Campus Security Counter/,
      }) as HTMLOptionElement
    ).value,
  ).toBe(point.id);
  fireEvent.change(screen.getByLabelText("State or federal territory"), {
    target: { value: "Johor" },
  });
  expect(
    screen.queryByRole("option", { name: /Test Campus Security Counter/ }),
  ).toBeNull();
});
