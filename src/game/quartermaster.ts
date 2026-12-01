import { createServerFn } from "@tanstack/react-start";

export type QuartermasterAsk =
  | { kind: "brief" }
  | { kind: "sky" }
  | { kind: "log"; score: number; wave: number };

export type QuartermasterReply =
  | { ok: true; line: string; audio: string | null; source: string | null }
  | { ok: false; error: string };

const QUIET = "The quartermaster is quiet.";
const GAP_MS = 5000;
const SKY_GAP_MS = 15000;
const SYSTEM =
  "You are the quartermaster of the gunship Halyard. Reply with one sentence under 22 words. Dry, exact, slightly fond. No quotes, no emoji, no lists.";

let lastCall = 0;
let lastSky = 0;

function parseAsk(input: unknown): QuartermasterAsk {
  if (!input || typeof input !== "object") return { kind: "brief" };
  const raw = input as { kind?: unknown; score?: unknown; wave?: unknown };
  if (raw.kind === "sky") return { kind: "sky" };
  if (raw.kind !== "log") return { kind: "brief" };
  const score =
    typeof raw.score === "number" && Number.isFinite(raw.score)
      ? Math.max(0, Math.min(9_999_999, Math.floor(raw.score)))
      : 0;
  const wave =
    typeof raw.wave === "number" && Number.isFinite(raw.wave)
      ? Math.max(1, Math.min(99, Math.floor(raw.wave)))
      : 1;
  return { kind: "log", score, wave };
}

function cleanLine(raw: string): string {
  return raw
    .replace(/\[\[\d+\]\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function pickSource(line: string, urls: string[]): string | null {
  const stop = new Set(["about", "after", "which", "space", "craft", "cargo", "launch", "launched"]);
  const keys = (line.toLowerCase().match(/[a-z0-9]{5,}/g) ?? []).filter(
    (word) => !stop.has(word) && !/^20\d{2}$/.test(word),
  );
  let best: { url: string; score: number } | null = null;
  for (const url of urls) {
    let hay = url.toLowerCase();
    try {
      hay = decodeURIComponent(hay);
    } catch {
      /* keep the raw url */
    }
    let score = 0;
    for (const key of keys) if (hay.includes(key)) score += 1;
    if (!best || score > best.score) best = { url, score };
  }
  if (best && best.score > 0) return best.url;
  return urls.length === 1 ? urls[0] : null;
}

function safeHttps(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 400) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function readSearch(data: unknown): { line: string; source: string | null } | null {
  if (!data || typeof data !== "object") return null;
  const output = (data as { output?: unknown }).output;
  if (!Array.isArray(output)) return null;
  let text = "";
  let source: string | null = null;
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const msg = item as { type?: unknown; content?: unknown };
    if (msg.type !== "message" || !Array.isArray(msg.content)) continue;
    for (const block of msg.content) {
      if (!block || typeof block !== "object") continue;
      const piece = block as { type?: unknown; text?: unknown; annotations?: unknown };
      if (piece.type !== "output_text" || typeof piece.text !== "string") continue;
      text = piece.text;
      const urls: string[] = [];
      if (Array.isArray(piece.annotations)) {
        for (const ann of piece.annotations) {
          if (!ann || typeof ann !== "object") continue;
          const url = safeHttps((ann as { url?: unknown }).url);
          if (url && !urls.includes(url)) urls.push(url);
        }
      }
      source = pickSource(text, urls);
    }
  }
  const line = cleanLine(text);
  return line.length > 0 ? { line, source } : null;
}

async function scanSky(apiKey: string): Promise<{ line: string; source: string | null } | null> {
  const res = await fetch("https://api.x.ai/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(28_000),
    body: JSON.stringify({
      model: "grok-4.5",
      temperature: 0.3,
      max_output_tokens: 160,
      store: false,
      reasoning: { effort: "low" },
      tools: [
        {
          type: "web_search",
          filters: { allowed_domains: ["nasa.gov", "esa.int", "space.com"] },
        },
      ],
      input: [
        {
          role: "user",
          content:
            "Search once. What is one real spaceflight or astronomy event from the last seven days? Reply with one sentence under 22 words that names the event and the date. No markdown, no links, no quotes. If search finds nothing, say you found nothing.",
        },
      ],
    }),
  });
  if (!res.ok) return null;
  return readSearch(await res.json());
}

async function writeLine(apiKey: string, ask: Exclude<QuartermasterAsk, { kind: "sky" }>): Promise<string | null> {
  const user =
    ask.kind === "brief"
      ? "The pilot just launched. Name tonight's lane and give one order."
      : `The pilot scored ${ask.score} and the hull failed on wave ${ask.wave}. Write the log line.`;
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "grok-4.5",
      max_tokens: 70,
      temperature: 0.8,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const line = cleanLine(body.choices?.[0]?.message?.content ?? "");
  return line.length > 0 ? line : null;
}

async function speak(apiKey: string, text: string): Promise<string | null> {
  const res = await fetch("https://api.x.ai/v1/tts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      text: text.slice(0, 220),
      voice_id: "orion",
      language: "en",
    }),
  });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 100 || bytes.length > 400_000) return null;
  return Buffer.from(bytes).toString("base64");
}

export const askQuartermaster = createServerFn({ method: "POST" })
  .validator((input: unknown): QuartermasterAsk => parseAsk(input))
  .handler(async ({ data }): Promise<QuartermasterReply> => {
    const now = Date.now();
    if (data.kind === "sky") {
      if (now - lastSky < SKY_GAP_MS) {
        return { ok: false, error: "The sky was just scanned." };
      }
      lastSky = now;
    } else if (now - lastCall < GAP_MS) {
      return { ok: false, error: "Give the quartermaster a moment." };
    }
    if (data.kind !== "sky") lastCall = now;
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: QUIET };
    try {
      let line: string | null;
      let source: string | null = null;
      if (data.kind === "sky") {
        const scanned = await scanSky(apiKey);
        line = scanned?.line ?? null;
        source = scanned?.source ?? null;
      } else {
        line = await writeLine(apiKey, data);
      }
      if (!line) return { ok: false, error: QUIET };
      const audio = await speak(apiKey, line);
      return { ok: true, line, audio, source };
    } catch {
      return { ok: false, error: QUIET };
    }
  });
