import { schedule } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import webpush from "web-push";
import phrases from "./phrases.js";

// Returns the local hour (0-23) and day-of-year for a given IANA time zone.
function localParts(tz) {
  const d = new Date();
  let hour, y, m, day;
  try {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const get = (t) => p.find((x) => x.type === t)?.value;
    hour = Number(get("hour")); y = Number(get("year")); m = Number(get("month")); day = Number(get("day"));
  } catch (e) {
    hour = d.getUTCHours(); y = d.getUTCFullYear(); m = d.getUTCMonth() + 1; day = d.getUTCDate();
  }
  const start = Date.UTC(y, 0, 0);
  const doy = Math.floor((Date.UTC(y, m - 1, day) - start) / 86400000);
  return { hour: hour === 24 ? 0 : hour, doy };
}

// Runs every hour; sends to each device when it is 10:00 in THAT device's own
// time zone, with the phrase for that device's local date. So 10h local, always.
export const handler = schedule("0 * * * *", async () => {
  if (!process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) {
    return { statusCode: 500, body: "missing VAPID env vars" };
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:callmeq@quentindewispelaere.com",
    process.env.VAPID_PUBLIC,
    process.env.VAPID_PRIVATE
  );

  const store = getStore("now-subs");
  const listing = await store.list();
  const keys = (listing.blobs || []).map((b) => b.key);
  let sent = 0, removed = 0;

  await Promise.all(keys.map(async (key) => {
    const rec = await store.get(key, { type: "json" });
    if (!rec) return;
    const sub = rec.sub || rec;              // tolerate old raw-subscription records
    const tz = rec.tz || "Europe/Brussels";
    const { hour, doy } = localParts(tz);
    if (hour !== 10) return;                  // only at 10h local for this device
    const phrase = phrases[doy % phrases.length];
    const payload = JSON.stringify({ title: "now", body: phrase });
    try { await webpush.sendNotification(sub, payload); sent++; }
    catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { await store.delete(key); removed++; }
    }
  }));

  return { statusCode: 200, body: `sent ${sent}, pruned ${removed}` };
});
