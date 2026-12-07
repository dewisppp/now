import { getStore } from "@netlify/blobs";
import webpush from "web-push";

// Diagnostic + manual test. Open /.netlify/functions/test-send in the browser.
// It reports how many subscriptions are stored and tries to send a test push now.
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

    const payload = JSON.stringify({ title: "now", body: "Test ✅ it works." });
    for (const key of keys) {
      const rec = await store.get(key, { type: "json" });
      const sub = rec && rec.sub ? rec.sub : rec;
      if (!sub) continue;
      try { await webpush.sendNotification(sub, payload); sent++; }
      catch (e) { errors.push((e && e.statusCode) + " " + ((e && (e.body || e.message)) || "")); }
    }
  } catch (e) {
    errors.push("fatal: " + ((e && e.message) || e));
  }

  return json({ ok: true, subscriptions, sent, errors, env_present: haveEnv });
};
