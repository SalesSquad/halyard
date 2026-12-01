import { createServerFn } from "@tanstack/react-start";
import { factLines, factSheet, fallbackLine, readSky } from "@/game/telemetry";

export type QuartermasterAsk =
  | { kind: "brief" }
  | { kind: "sky" }
  | { kind: "log"; score: number; wave: number };

export type QuartermasterReply =
  | { ok: true; line: string; audio: string | null; source: string | null; lines: string[] }
  | { ok: false; error: string };

const QUIET = "The quartermaster is quiet.";
const GAP_MS = 5000;
const SKY_GAP_MS = 15000;
const SKY_SYSTEM =
  "You are the quartermaster of the gunship Halyard. Speak one sentence under 28 words. Use only the facts given. Say if the field is quiet or up, the Kp, whether the station is in eclipse or sunlight, and the next launch name with its UTC clock time. Do not say latitude, longitude, altitude, speed, or NET. Do not invent a payload. No quotes, no markdown.";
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

async function writeSky(apiKey: string, sheet: string): Promise<string | null> {
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model: "grok-4.5",
      max_tokens: 80,
      temperature: 0.4,
      messages: [
        { role: "system", content: SKY_SYSTEM },
        { role: "user", content: sheet },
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
    if (data.kind !== "sky" && !apiKey) return { ok: false, error: QUIET };
    try {
      if (data.kind === "sky") {
        const sky = await readSky();
        if (!sky) return { ok: false, error: "The sky did not answer." };
        const lines = factLines(sky);
        let line = fallbackLine(sky);
        let audio: string | null = null;
        if (apiKey) {
          try {
            const spoken = await writeSky(apiKey, factSheet(sky));
            if (spoken && !/latitude|longitude|\bNET\b|km\/h/i.test(spoken)) line = spoken;
            audio = await speak(apiKey, line);
          } catch {
            audio = null;
          }
        }
        return { ok: true, line, audio, source: null, lines };
      }
      const line = await writeLine(apiKey!, data);
      if (!line) return { ok: false, error: QUIET };
      const audio = await speak(apiKey!, line);
      return { ok: true, line, audio, source: null, lines: [] };
    } catch {
      return { ok: false, error: QUIET };
    }
  });
