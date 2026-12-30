// Shared editorial line for every Dreams Assistant encouragement (weekly pushes and the in-app banner).
// Used by weekly-nudge.js and coach.js (mode "nudge").
import { langName } from "./lang-data.js";

export function nudgePrompt({ title, kind, lang, avoid = [], surface = "push" }) {
  const what = kind === "dream" ? "life dream" : "3-month goal";
  const where = surface === "banner"
    ? "a small banner shown when the person opens their planning app"
    : "a push notification on their phone";
  const recent = (avoid || []).filter(Boolean).slice(0, 6);
  return [
    `Write ONE line of encouragement for ${where}.`,
    `It is about the person's ${what}: "${String(title || "").trim()}".`,
    "",
    "The line must connect directly to THIS goal, using a concrete image that comes from it (an object, a place, a body feeling, a moment). Never a generic pep talk that could fit any goal.",
    "Tone: like a witty friend texting them. Rotate between cheeky, funny, supportive and gently confronting. Surprising, fresh, never a cliche.",
    "Chat and phone culture works well (typing…, sent a request, saved you a spot, called, liked your story).",
    "",
    "Style examples (do not reuse them, write something new in the same spirit):",
    "- Goal \"Lose 5 kg\": A lower jeans size sent a request to enter the chat.",
    "- Goal \"Lose 5 kg\": Stairs called. They want a rematch.",
    "- Goal \"Lose 5 kg\": 5 kg is roughly one cat. Time to set it free.",
    "- Dream \"Go to Brazil\": Rio de Janeiro is typing…",
    "- Dream \"Go to Brazil\": Christ the Redeemer has had his arms open for you since 1931.",
    "- Dream \"Go to Brazil\": Brazil isn't going anywhere. The question is: are you?",
    "",
    "Rules:",
    "- One sentence or two very short ones, about 80 characters maximum.",
    "- At most one emoji, only if it truly adds something. No hashtags, no quotes around the line, no preamble.",
    "- Never shame anyone about their body, weight, money, age or past. No diet advice, no calorie or medical numbers.",
    "- If the goal touches something painful or delicate (illness, grief, a breakup, debt, addiction, mental health), drop the jokes: be warm, gentle and encouraging instead.",
    "- If the title is too vague or cryptic to picture, stay warm and simple rather than inventing details about it.",
    "- Do not mention the app, AI or notifications.",
    `- Write directly in ${langName(lang)}, with wordplay that is natural in that language (never a literal translation from English).`,
    recent.length ? `- It must feel clearly different from these recent lines: ${recent.map((l) => JSON.stringify(l)).join(" | ")}` : "",
  ].filter((l) => l !== "").join("\n");
}

// Gemini 2.5 "thinks" by default and that thinking counts against the output budget; a one-liner needs none.
export const NUDGE_GENERATION = { temperature: 1.0, maxOutputTokens: 120, thinkingConfig: { thinkingBudget: 0 } };
