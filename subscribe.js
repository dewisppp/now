import { getStore } from "@netlify/blobs";

// Stores (POST) or removes (DELETE) a browser push subscription.
// POST body: { subscription, tz, goals?: string[], dreams?: string[] }.
// goals/dreams are the titles of the user's mid-term goals and life dreams,
// kept server-side only to personalize the weekly encouragement push.
export default async (req) => {
  const store = getStore("now-subs");
  const keyFor = (endpoint) => btoa(endpoint).replace(/[^a-zA-Z0-9]/g, "").slice(0, 200);
  const clean = (arr) =>
    Array.isArray(arr) ? arr.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 60) : [];

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
    const sub = body && body.subscription ? body.subscription : body;
    const tz = (body && body.tz) || "Europe/Brussels";
    if (!sub || !sub.endpoint) return new Response("missing endpoint", { status: 400 });
    const key = keyFor(sub.endpoint);
    const prev = await store.get(key, { type: "json" }).catch(() => null);
    const rec = { sub, tz };
    rec.goals = body && "goals" in body ? clean(body.goals) : (prev && prev.goals) || [];
    rec.dreams = body && "dreams" in body ? clean(body.dreams) : (prev && prev.dreams) || [];
    if (prev && prev.lastNudge) rec.lastNudge = prev.lastNudge; // preserve weekly-nudge dedupe marker
    await store.setJSON(key, rec);
    return new Response("ok", { status: 200 });
  }

  if (req.method === "DELETE") {
    const body = await req.json().catch(() => ({}));
    const sub = body && body.subscription ? body.subscription : body;
    const endpoint = (sub && sub.endpoint) || (body && body.endpoint);
    if (endpoint) await store.delete(keyFor(endpoint));
    return new Response("ok", { status: 200 });
  }

  return new Response("method not allowed", { status: 405 });
};
