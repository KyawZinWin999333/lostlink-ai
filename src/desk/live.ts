import type { SupabaseClient } from "@supabase/supabase-js";
import { classify, compare, finderMatches } from "../../server/matching.js";
import type { Action, Desk, Result, Match } from "./types";

export type LiveDesk = {
  userId: string;
  load: () => Promise<Desk>;
  save: (action: Action, desk: Desk) => Promise<Result>;
};

function message(error: { message: string; code?: string }) {
  if (error.code === "PGRST202")
    return new Error(
      "The LostLink recovery database update is required. Ask the project owner to apply the live recovery SQL.",
    );
  return new Error(error.message);
}

export function createLiveDesk(db: SupabaseClient, userId: string): LiveDesk {
  const bucket = db.storage.from("report-images");
  let retry:
    | { signature: string; action: Action; path?: string; uploaded?: boolean }
    | undefined;
  async function load() {
    const { data, error } = await db.rpc("lostlink_snapshot");
    if (error) throw message(error);
    const desk = data as Desk;
    if (!desk || desk.actor !== userId)
      throw Error("Your account changed. Sign in again.");
    const images = [
      ...new Set(
        desk.reports.map((r) => r.image).filter((p): p is string => !!p),
      ),
    ];
    const urls = new Map<string, string>();
    if (images.length) {
      const { data: links, error } = await bucket.createSignedUrls(images, 600);
      if (error) throw message(error);
      for (const link of links || [])
        if (link.path && link.signedUrl && !link.error)
          urls.set(link.path, link.signedUrl);
    }
    for (const r of desk.reports) {
      r.image = r.image ? urls.get(r.image) || null : null;
      r.category ||= classify(r.title + " " + r.description);
    }
    const found = desk.reports.filter(
      (r) => r.kind === "found" && r.status === "open",
    );
    const matches: Match[] = [];
    for (const lost of desk.reports.filter(
      (r) => r.owner === userId && r.kind === "lost" && r.status === "open",
    )) {
      for (const r of found) {
        const pair = compare(lost, r);
        if (pair) matches.push({ ...pair, question: r.question || "" });
      }
    }
    desk.matches = matches.sort((a, b) => b.score - a.score);
    desk.finderMatches = finderMatches(desk.reports, userId);
    return desk;
  }
  async function save(input: Action, desk: Desk) {
    if (input.type === "openMatch") {
      const { error } = await db.rpc("lostlink_open_match", { p_lost: input.lost, p_found: input.found });
      if (error) throw message(error);
      return {};
    }
    const signature = JSON.stringify(input);
    if (!retry || retry.signature !== signature) {
      const action = { ...input, requestId: crypto.randomUUID() } as Action;
      delete action.photo;
      if (action.type === "report" || action.type === "edit") {
        action.id ||= crypto.randomUUID();
        if (action.category === "auto")
          action.category = classify(
            String(action.title) + " " + String(action.description),
          );
      }
      if (action.type === "claim") {
        const pair = desk.matches.find(
          (m) => m.lost === action.lost && m.found === action.found,
        );
        if (!pair) throw Error("This match is no longer available.");
        action.score = pair.score;
        action.reasons = pair.reasons;
      }
      retry = { signature, action };
      if (input.photo) {
        retry.path = [userId, action.id, crypto.randomUUID() + ".jpg"].join(
          "/",
        );
        action.imagePath = retry.path;
      }
    }
    if (retry.path && !retry.uploaded) {
      const blob = await (await fetch(String(input.photo))).blob();
      const { error } = await bucket.upload(retry.path, blob, {
        contentType: "image/jpeg",
        upsert: false,
      });
      if (
        error &&
        !("statusCode" in error && String(error.statusCode) === "409") &&
        !("error" in error && error.error === "Duplicate")
      )
        throw message(error);
      retry.uploaded = true;
    }
    const { data, error } = await db.rpc("lostlink_apply", { a: retry.action });
    if (error) throw message(error);
    retry = undefined;
    return data as Result;
  }
  return { userId, load, save };
}
