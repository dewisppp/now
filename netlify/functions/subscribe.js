import { getStore } from "@netlify/blobs";

// Stores (POST) or removes (DELETE) a browser push subscription.
// Called by the app when you tap "notify".
export default async (req) => {
  const store = getStore("now-subs");
  const keyFor = (endpoint) => btoa(endpoint).replace(/[^a-zA-Z0-9]/g, "").slice(0, 200);

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
    // accept either a raw subscription or { subscription, tz }
    const sub = body && body.subscription ? body.subscription : body;
    const tz = (body && body.tz) || "Europe/Brussels";
    if (!sub || !sub.endpoint) return new Response("missing endpoint", { status: 400 });
    await store.setJSON(keyFor(sub.endpoint), { sub, tz });
    return new Response("ok", { status: 200 });
  }

  if (req.method === "DELETE") {
    const body = await req.json().catch(() => ({}));
    if (body && body.endpoint) await store.delete(keyFor(body.endpoint));
    return new Response("ok", { status: 200 });
  }

  return new Response("method not allowed", { status: 405 });
};
