import { getStore } from "@netlify/blobs";
import webpush from "web-push";
import { TITLES, FALLBACKS, pickLang, fillT } from "./lang-data.js";
import { nudgePrompt, NUDGE_GENERATION } from "./nudge-style.js";

// Dreams Assistant encouragement pushes (coach users only): twice a week, pick one of the person's
// mid-term goals or life dreams (avoiding the ones used last time) and send a short line written by
// Gemini in the app's editorial style (see nudge-style.js). Runs hourly and fires for each device only
// when its LOCAL day/hour match NUDGE_DAYS (comma list, 0=Sun..6=Sat, default "0,3" = Sun and Wed)
// and NUDGE_HOUR (default 18), once per day (dedupe via lastNudge date). ?force=1 sends now.
export const config = { schedule: "0 * * * *" };

function localParts(tz) {
  const d = new Date();
  try {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const get = (t) => p.find((x) => x.type === t)?.value;
    const wk = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return { weekday: wk[get("weekday")] ?? 0, hour: Number(get("hour")) % 24, date: `${get("year")}-${get("month")}-${get("day")}` };
  } catch (e) {
    return { weekday: d.getUTCDay(), hour: d.getUTCHours(), date: d.toISOString().slice(0, 10) };
  }
}

function fallbackLine(label, kind, lang) {
  const pool = FALLBACKS[pickLang(lang)][kind === "dream" ? "dream" : "goal"];
  return fillT(pool[Math.floor(Math.random() * pool.length)], label);
}

async function funkyLine(label, kind, lang, avoid) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fallbackLine(label, kind, lang);
  try {
    const model = process.env.COACH_MODEL || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const prompt = nudgePrompt({ title: label, kind, lang, avoid, surface: "push" });
    const payload = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: NUDGE_GENERATION };
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (!r.ok) return fallbackLine(label, kind, lang);
    const data = await r.json();
    const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const text = parts.map((p) => (p && p.text) || "").join("");
    const line = String(text || "").trim().replace(/^["'“«]+|["'”»]+$/g, "").split("\n")[0].trim().slice(0, 140);
    return line || fallbackLine(label, kind, lang);
  } catch (e) {
    return fallbackLine(label, kind, lang);
  }
}

export default async (req) => {
  let force = false;
  try { force = new URL(req.url).searchParams.get("force") === "1"; } catch (e) {}

  if (!process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) {
    return new Response("missing VAPID env vars", { status: 500 });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:callmeq@quentindewispelaere.com",
    process.env.VAPID_PUBLIC,
    process.env.VAPID_PRIVATE
  );

  const DAYS = String(process.env.NUDGE_DAYS ?? process.env.NUDGE_DAY ?? "0,3").split(",").map((x) => Number(x.trim())).filter((x) => x >= 0 && x <= 6);
  const HOUR = Number(process.env.NUDGE_HOUR ?? 18); // local hour

  const store = getStore("now-subs");
  const listing = await store.list();
  const keys = (listing.blobs || []).map((b) => b.key);
  let sent = 0, skipped = 0, removed = 0, empty = 0;

  for (const key of keys) {
    const rec = await store.get(key, { type: "json" });
    if (!rec) continue;
    if (rec.coach !== true) { skipped++; continue; }   // weekly nudge is part of the Dreams Assistant
    const sub = rec.sub || rec;
    const tz = rec.tz || "Europe/Brussels";
    const { weekday, hour, date } = localParts(tz);
    const due = force || (DAYS.includes(weekday) && hour === HOUR);
    if (!due) { skipped++; continue; }
    if (!force && rec.lastNudge === date) { skipped++; continue; }

    const items = [
      ...((rec.goals || []).map((t) => ({ t, k: "goal" }))),
      ...((rec.dreams || []).map((t) => ({ t, k: "dream" }))),
    ].filter((x) => x.t);
    if (!items.length) { empty++; continue; }

    // prefer an item that wasn't used in the last two nudges
    const recentItems = Array.isArray(rec.recentItems) ? rec.recentItems : [];
    const fresh = items.filter((x) => !recentItems.includes(x.t));
    const pool = fresh.length ? fresh : items;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const lang = pickLang(rec.lang);
    const recentLines = Array.isArray(rec.recentLines) ? rec.recentLines : [];
    const body = await funkyLine(pick.t, pick.k, lang, recentLines);
    const title = TITLES[lang][pick.k === "dream" ? "dream" : "goal"];
    try {
      await webpush.sendNotification(sub, JSON.stringify({ title, body }));
      sent++;
      rec.recentItems = [pick.t, ...recentItems.filter((t) => t !== pick.t)].slice(0, 2);
      rec.recentLines = [body, ...recentLines].slice(0, 6);
      if (!force) rec.lastNudge = date;
      await store.setJSON(key, rec);
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { await store.delete(key); removed++; }
    }
  }

  return new Response(JSON.stringify({ sent, skipped, removed, empty, force, days: DAYS, hour: HOUR }), { headers: { "content-type": "application/json" } });
};
