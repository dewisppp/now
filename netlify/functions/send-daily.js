import { getStore } from "@netlify/blobs";
import webpush from "web-push";
import { PHRASES, TITLES, pickLang } from "./lang-data.js";

// Runs every 5 minutes; sends to each device only when its local time matches
// SEND_AT (default "10:00"). SEND_AT must land on a 5-minute mark (e.g. 10:00,
// 11:30). Call the URL with ?force=1 to send immediately (manual test).
export const config = { schedule: "*/5 * * * *" };

// Local hour, minute and day-of-year for an IANA time zone.
function localParts(tz) {
  const d = new Date();
  let hour, minute, y, m, day;
  try {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const get = (t) => p.find((x) => x.type === t)?.value;
    hour = Number(get("hour")); minute = Number(get("minute"));
    y = Number(get("year")); m = Number(get("month")); day = Number(get("day"));
  } catch (e) {
    hour = d.getUTCHours(); minute = d.getUTCMinutes();
    y = d.getUTCFullYear(); m = d.getUTCMonth() + 1; day = d.getUTCDate();
  }
  const start = Date.UTC(y, 0, 0);
  const doy = Math.floor((Date.UTC(y, m - 1, day) - start) / 86400000);
  return { hour: hour === 24 ? 0 : hour, minute, doy };
}

export default async (req) => {
  let force = false;
  try { force = new URL(req.url).searchParams.get("force") === "1"; } catch (e) {}

  const at = String(process.env.SEND_AT || "10:00").split(":");
  const H = Number(at[0]); const M = Number(at[1] || 0);

  if (!process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) {
    return new Response("missing VAPID env vars", { status: 500 });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:callmeq@quentindewispelaere.com",
    process.env.VAPID_PUBLIC,
    process.env.VAPID_PRIVATE
  );

  const store = getStore("now-subs");
  const listing = await store.list();
  const keys = (listing.blobs || []).map((b) => b.key);
  let sent = 0, skipped = 0, removed = 0;

  await Promise.all(keys.map(async (key) => {
    const rec = await store.get(key, { type: "json" });
    if (!rec) return;
    if (rec.daily === false) { skipped++; return; }    // Quote of the Day turned off (subscription kept for the coach)
    const sub = rec.sub || rec;                        // tolerate old raw records
    const tz = rec.tz || "Europe/Brussels";
    const { hour, minute, doy } = localParts(tz);
    // fire on the one 5-minute tick at or just after the target minute
    const inWindow = hour === H && minute >= M && minute < M + 5;
    if (!force && !inWindow) { skipped++; return; }
    const lang = pickLang(rec.lang);
    const list = PHRASES[lang];
    const phrase = list[doy % list.length];
    const payload = JSON.stringify({ title: TITLES[lang].daily, body: phrase });
    try { await webpush.sendNotification(sub, payload); sent++; }
    catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { await store.delete(key); removed++; }
    }
  }));

  return new Response(JSON.stringify({ sent, skipped, removed, force, send_at: H + ":" + String(M).padStart(2, "0") }), { headers: { "content-type": "application/json" } });
};
