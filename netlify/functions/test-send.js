import { getStore } from "@netlify/blobs";
import webpush from "web-push";
import { PHRASES, TITLES, pickLang } from "./lang-data.js";

// Day-of-year for a time zone (default Brussels), so the test uses today's real phrase.
function dayIndex(tz = "Europe/Brussels") {
  const d = new Date();
  let y, m, day;
  try {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const get = (t) => p.find((x) => x.type === t)?.value;
    y = Number(get("year")); m = Number(get("month")); day = Number(get("day"));
  } catch (e) {
    y = d.getUTCFullYear(); m = d.getUTCMonth() + 1; day = d.getUTCDate();
  }
  const doy = Math.floor((Date.UTC(y, m - 1, day) - Date.UTC(y, 0, 0)) / 86400000);
  return doy;
}

// Diagnostic + manual test. Open /.netlify/functions/test-send in the browser.
// Sends TODAY'S real phrase to every stored device and reports the counts.
export default async () => {
  const json = (obj, status = 200) =>
    new Response(JSON.stringify(obj, null, 2), { status, headers: { "content-type": "application/json" } });

  const haveEnv = !!(process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE);
  let subscriptions = 0, sent = 0;
  const errors = [];

  try {
    const store = getStore("now-subs");
    const listing = await store.list();
    const keys = (listing.blobs || []).map((b) => b.key);
    subscriptions = keys.length;

    if (!haveEnv) return json({ ok: false, reason: "missing VAPID env vars", subscriptions });

    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:callmeq@quentindewispelaere.com",
      process.env.VAPID_PUBLIC,
      process.env.VAPID_PRIVATE
    );

    const doy = dayIndex();
    const phrase = PHRASES.en[doy % 100];
    for (const key of keys) {
      const rec = await store.get(key, { type: "json" });
      const sub = rec && rec.sub ? rec.sub : rec;
      if (!sub || (rec && rec.daily === false)) continue;
      const lang = pickLang(rec && rec.lang);
      const payload = JSON.stringify({ title: TITLES[lang].daily, body: PHRASES[lang][doy % PHRASES[lang].length] });
      try { await webpush.sendNotification(sub, payload); sent++; }
      catch (e) { errors.push((e && e.statusCode) + " " + ((e && (e.body || e.message)) || "")); }
    }
    return json({ ok: true, subscriptions, sent, errors, phrase, env_present: haveEnv });
  } catch (e) {
    errors.push("fatal: " + ((e && e.message) || e));
  }

  return json({ ok: true, subscriptions, sent, errors, env_present: haveEnv });
};
