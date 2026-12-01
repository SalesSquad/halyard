import { createServerFn } from "@tanstack/react-start";

export type QuartermasterAsk =
  | { kind: "brief" }
  | { kind: "log"; score: number; wave: number };

export type QuartermasterReply =
  | { ok: true; line: string; audio: string | null }
  | { ok: false; error: string };

const QUIET = "The quartermaster is quiet.";
const GAP_MS = 5000;
const SYSTEM =
  "You are the quartermaster of the gunship Halyard. Reply with one sentence under 22 words. Dry, exact, slightly fond. No quotes, no emoji, no lists.";

let lastCall = 0;

function parseAsk(input: unknown): QuartermasterAsk {
  if (!input || typeof input !== "object") return { kind: "brief" };
  const raw = input as { kind?: unknown; score?: unknown; wave?: unknown };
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
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

async function writeLine(apiKey: string, ask: QuartermasterAsk): Promise<string | null> {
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
    if (now - lastCall < GAP_MS) {
      return { ok: false, error: "Give the quartermaster a moment." };
    }
    lastCall = now;
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: QUIET };
    try {
      const line = await writeLine(apiKey, data);
      if (!line) return { ok: false, error: QUIET };
      const audio = await speak(apiKey, line);
      return { ok: true, line, audio };
    } catch {
      return { ok: false, error: QUIET };
    }
  });
