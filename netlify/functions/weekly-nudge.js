import { getStore } from "@netlify/blobs";
import webpush from "web-push";

// Weekly encouragement push: once a week, pick one of the person's mid-term goals
// or life dreams at random and send a short, funky nudge (same spirit as the daily
// "Today, your way." notification). Runs hourly and fires for each device only when
// its LOCAL day/hour match NUDGE_DAY (0=Sun..6=Sat, default Sun) and NUDGE_HOUR
// (default 18), once per week (dedupe via lastNudge date). ?force=1 sends now.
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

function fallbackLine(label, kind) {
  const dream = [
    `Your dream "${label}" just texted. It misses you.`,
    `Plot twist: "${label}" won't chase itself. Go poke it.`,
    `"${label}" is still on the table. Big-dream energy this week?`,
    `One tiny move toward "${label}" and future-you throws confetti.`,
  ];
  const goal = [
    `Psst. "${label}" wants a little love this week.`,
    `"${label}": one small step counts. Go on.`,
    `Future-you says thanks for touching "${label}" today.`,
    `"${label}" is closer than it looks. Nudge it.`,
  ];
  const pool = kind === "dream" ? dream : goal;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function funkyLine(label, kind) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fallbackLine(label, kind);
  try {
    const model = process.env.COACH_MODEL || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const prompt = [
      "Write ONE very short push-notification line, max about 90 characters.",
      `It gently and playfully nudges the person about their ${kind}: "${label}".`,
      "Tone: creative, funky, warm, a touch cheeky, like a witty friend cheering them on.",
      "At most one emoji, only if it truly lands. No hashtags.",
      "No preamble and no surrounding quotes. Return only the line.",
      "Write in the same language as the title.",
    ].join("\n");
    const payload = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 1.0, maxOutputTokens: 60 } };
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (!r.ok) return fallbackLine(label, kind);
    const data = await r.json();
    const text = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
    const line = String(text || "").trim().replace(/^["']|["']$/g, "").split("\n")[0].slice(0, 140);
    return line || fallbackLine(label, kind);
  } catch (e) {
    return fallbackLine(label, kind);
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

  const DAY = Number(process.env.NUDGE_DAY ?? 0);   // 0 = Sunday
  const HOUR = Number(process.env.NUDGE_HOUR ?? 18); // local hour

  const store = getStore("now-subs");
  const listing = await store.list();
  const keys = (listing.blobs || []).map((b) => b.key);
  let sent = 0, skipped = 0, removed = 0, empty = 0;

  for (const key of keys) {
    const rec = await store.get(key, { type: "json" });
    if (!rec) continue;
    const sub = rec.sub || rec;
    const tz = rec.tz || "Europe/Brussels";
    const { weekday, hour, date } = localParts(tz);
    const due = force || (weekday === DAY && hour === HOUR);
    if (!due) { skipped++; continue; }
    if (!force && rec.lastNudge === date) { skipped++; continue; }

    const items = [
      ...((rec.goals || []).map((t) => ({ t, k: "goal" }))),
      ...((rec.dreams || []).map((t) => ({ t, k: "dream" }))),
    ].filter((x) => x.t);
    if (!items.length) { empty++; continue; }

    const pick = items[Math.floor(Math.random() * items.length)];
    const body = await funkyLine(pick.t, pick.k);
    const title = pick.k === "dream" ? "A nudge for your dream" : "A nudge for your goal";
    try {
      await webpush.sendNotification(sub, JSON.stringify({ title, body }));
      sent++;
      if (!force) { rec.lastNudge = date; await store.setJSON(key, rec); }
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { await store.delete(key); removed++; }
    }
  }

  return new Response(JSON.stringify({ sent, skipped, removed, empty, force, day: DAY, hour: HOUR }), { headers: { "content-type": "application/json" } });
};
