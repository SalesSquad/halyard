export type ScoreRow = {
  name: string;
  score: number;
  wave: number;
  at: number;
};

const KEY = "halyard-scores-v1";

function sanitize(rows: unknown): ScoreRow[] {
  if (!Array.isArray(rows)) return [];
  const out: ScoreRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Partial<ScoreRow>;
    if (typeof r.score !== "number" || !Number.isFinite(r.score)) continue;
    if (typeof r.wave !== "number" || !Number.isFinite(r.wave)) continue;
    const name = typeof r.name === "string" ? r.name.slice(0, 16) : "Pilot";
    out.push({
      name: name.trim() || "Pilot",
      score: Math.max(0, Math.floor(r.score)),
      wave: Math.max(1, Math.floor(r.wave)),
      at: typeof r.at === "number" ? r.at : 0,
    });
  }
  return out.slice(0, 8);
}

export function loadScores(): ScoreRow[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as { v?: number; rows?: unknown };
    if (!data || data.v !== 1) return [];
    return sanitize(data.rows);
  } catch {
    return [];
  }
}

export function qualifies(score: number, rows: ScoreRow[] = loadScores()): boolean {
  if (score <= 0) return false;
  if (rows.length < 8) return true;
  return score >= rows[rows.length - 1].score;
}

export function saveScore(row: ScoreRow): ScoreRow[] {
  const rows = loadScores();
  rows.push(row);
  rows.sort((a, b) => b.score - a.score || b.wave - a.wave || a.at - b.at);
  const next = rows.slice(0, 8);
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, rows: next }));
  } catch {
    /* private mode / quota — the board still updates in memory */
  }
  return next;
}

export function callSign(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} '\-]/gu, "").trim().slice(0, 16);
  return clean || "Pilot";
}
