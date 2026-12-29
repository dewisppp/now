import { langName } from "./lang-data.js";
// AI Dreams Coach — proposes 3-month goals from a dream, and daily tasks from a goal.
// Uses Google Gemini (free tier). Set GEMINI_API_KEY in Netlify env vars.
// Optional: COACH_MODEL (default "gemini-2.5-flash").
// The app POSTs { mode, dream, goal, perWeek, item }. We return { goals:[...] }, { tasks:[...] } or { line } (mode "nudge").

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

const clampPerWeek = (n) => {
  n = Math.round(Number(n) || 3);
  return Math.max(1, Math.min(7, n));
};

const GOALS_SCHEMA = {
  type: "object",
  properties: {
    goals: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, note: { type: "string" } },
        required: ["title"],
      },
    },
  },
  required: ["goals"],
};

const TASKS_SCHEMA = {
  type: "object",
  properties: {
    tasks: {
      type: "array",
      items: {
        type: "object",
        properties: { text: { type: "string" }, time: { type: "string" } },
        required: ["text"],
      },
    },
  },
  required: ["tasks"],
};

function goalsPrompt(dream, lang) {
  const title = (dream.title || "").trim();
  const note = (dream.note || "").trim();
  return [
    "You are a pragmatic, grounded life coach.",
    "Break the person's long-term life dream into concrete 3-month goals.",
    `Dream: "${title}".`,
    note ? `Context the person added: "${note}".` : "",
    "Propose exactly 3 goals that are:",
    "- achievable within about 3 months,",
    "- concrete and measurable where possible,",
    "- a genuine, meaningful step toward the dream (not generic filler).",
    "Each goal has a short title (max ~8 words) and a one-sentence note describing what it involves.",
    "Avoid vague advice and platitudes. No preamble.",
    `Write in ${langName(lang)} (the language the person uses the app in), even if the title is in another language.`,
    "Return JSON matching the schema.",
  ].filter(Boolean).join("\n");
}

const NUDGE_SCHEMA = {
  type: "object",
  properties: { line: { type: "string" } },
  required: ["line"],
};

function nudgePrompt(item, lang) {
  const title = String((item && item.title) || "").trim();
  const kind = item && item.kind === "dream" ? "life dream" : "3-month goal";
  return [
    "Write ONE very short motivational line, max about 100 characters, shown as a banner when the person opens their planning app.",
    `It playfully pushes them to spend a moment today on their ${kind}: "${title}".`,
    "Tone: creative, funky, warm, a touch cheeky, like a witty friend cheering them on. Fresh wording, no cliches.",
    "At most one emoji, only if it truly lands. No hashtags, no preamble.",
    `Write in ${langName(lang)} (the language the person uses the app in), even if the title is in another language.`,
    "Return JSON matching the schema.",
  ].join("\n");
}

function tasksPrompt(goal, perWeek, dream, lang) {
  const title = (goal.title || "").trim();
  const note = (goal.note || "").trim();
  const dreamTitle = dream && dream.title ? String(dream.title).trim() : "";
  const weeks = 12;
  const count = Math.min(12, Math.max(4, perWeek * 3));
  return [
    "You are a pragmatic, grounded coach.",
    "Turn a 3-month goal into a realistic sequence of small daily tasks.",
    dreamTitle ? `This goal serves the larger dream: "${dreamTitle}".` : "",
    `3-month goal: "${title}".`,
    note ? `Context the person added: "${note}".` : "",
    `The person can work on this about ${perWeek} day(s) per week, over roughly the next ${weeks} weeks.`,
    `Propose about ${count} small, concrete tasks in order, each doable in a single focused session,`,
    "each building on the previous one toward the goal.",
    "Each task is one actionable sentence that starts with a verb.",
    "Only include a time as HH:MM (24h) when a specific time of day clearly helps; otherwise omit the time.",
    "Avoid vague advice. No preamble.",
    `Write in ${langName(lang)} (the language the person uses the app in), even if the title is in another language.`,
    "Return JSON matching the schema.",
  ].filter(Boolean).join("\n");
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method", message: "POST only" }, 405);

  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: "no_key", message: "GEMINI_API_KEY is not set in Netlify." }, 500);

  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400); }

  const mode = body && body.mode;
  let prompt, schema;
  if (mode === "goals") {
    prompt = goalsPrompt(body.dream || {}, body.lang);
    schema = GOALS_SCHEMA;
  } else if (mode === "tasks") {
    prompt = tasksPrompt(body.goal || {}, clampPerWeek(body.perWeek), body.dream, body.lang);
    schema = TASKS_SCHEMA;
  } else if (mode === "nudge") {
    prompt = nudgePrompt(body.item || {}, body.lang);
    schema = NUDGE_SCHEMA;
  } else {
    return json({ error: "bad_mode", message: "mode must be 'goals', 'tasks' or 'nudge'" }, 400);
  }

  const model = process.env.COACH_MODEL || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const payload = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: mode === "nudge" ? 1.0 : 0.7 },
  };

  let r;
  try {
    r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  } catch (e) {
    return json({ error: "network", message: String((e && e.message) || e) }, 502);
  }

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    if (r.status === 429) return json({ error: "rate_limit", message: "Gemini free-tier rate limit reached, try again shortly." }, 429);
    return json({ error: "upstream", status: r.status, message: t.slice(0, 500) }, 502);
  }

  let data;
  try { data = await r.json(); } catch (e) { return json({ error: "upstream_parse" }, 502); }

  const text =
    data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;

  if (!text) {
    const reason = data && data.candidates && data.candidates[0] && data.candidates[0].finishReason;
    return json({ error: "empty", reason: reason || "no_text" }, 502);
  }

  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { return json({ error: "parse", message: String(text).slice(0, 500) }, 502); }

  if (mode === "nudge") {
    const line = String((parsed && parsed.line) || "").trim().replace(/^["']|["']$/g, "").slice(0, 160);
    return json({ line });
  }
  if (mode === "goals") {
    const goals = Array.isArray(parsed.goals) ? parsed.goals.filter((g) => g && g.title).slice(0, 3) : [];
    return json({ goals });
  }
  const tasks = Array.isArray(parsed.tasks)
    ? parsed.tasks.filter((t) => t && t.text).map((t) => ({ text: String(t.text).trim(), time: /^\d{1,2}:\d{2}$/.test(t.time || "") ? t.time : "" })).slice(0, 12)
    : [];
  return json({ tasks });
};
