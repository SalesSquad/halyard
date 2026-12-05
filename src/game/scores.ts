export type ScoreRow = {
  name: string;
  score: number;
  wave: number;
  at: number;
};

const KEY = "halyard-scores-v1";
const LIMIT = 8;

type Rank = Pick<ScoreRow, "score" | "wave" | "at">;

function compareRank(a: Rank, b: Rank): number {
  return b.score - a.score || b.wave - a.wave || a.at - b.at;
}

/** A later identical rank does not displace an existing record. */
function acceptsRank(rank: Rank, rows: ScoreRow[]): boolean {
  return rank.score > 0 && (rows.length < LIMIT || compareRank(rank, rows[LIMIT - 1]) < 0);
}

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
      at: typeof r.at === "number" && Number.isFinite(r.at) ? r.at : 0,
    });
  }
  return out.sort(compareRank).slice(0, LIMIT);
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

export function qualifies(
  score: number,
  rows: ScoreRow[] = loadScores(),
  wave = 1,
  at = Date.now(),
): boolean {
  return acceptsRank({ score, wave, at }, rows);
}

export function saveScore(row: ScoreRow): { rows: ScoreRow[]; accepted: boolean } {
  const rows = loadScores();
  // Recheck the board in case another tab recorded a strong run during the debrief.
  if (!acceptsRank(row, rows)) return { rows, accepted: false };
  rows.push(row);
  const next = rows.sort(compareRank).slice(0, LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, rows: next }));
  } catch {
    /* private mode / quota — the board still updates in memory */
  }
  return { rows: next, accepted: true };
}

export function callSign(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} '\-]/gu, "").trim().slice(0, 16);
  return clean || "Pilot";
}
