export type SkyLaunch = {
  vehicle: string;
  payload: string | null;
  name: string;
  status: string;
  net: string;
};

export type Sky = {
  kp: number | null;
  kpTime: string | null;
  scales: { r: number; s: number; g: number } | null;
  iss: {
    lat: number;
    lon: number;
    altKm: number;
    speedKmh: number;
    visibility: "daylight" | "eclipsed" | "unknown";
  } | null;
  launch: SkyLaunch | null;
};

type RawLaunch = { name: string; net: string; status: string };

const LAUNCH_FRESH_MS = 30 * 60 * 1000;
const LAUNCH_STALE_MS = 6 * 60 * 60 * 1000;
const LAUNCH_URL = "https://ll.thespacedevs.com/2.3.0/launches/upcoming/?mode=list&limit=8";

let launchCache: { at: number; rows: RawLaunch[] } | null = null;

async function getJson(url: string, ms: number): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Halyard/1.0" },
      signal: AbortSignal.timeout(ms),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function readKp(data: unknown): { kp: number; time: string } | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const last = data[data.length - 1];
  if (!last || typeof last !== "object") return null;
  const row = last as { estimated_kp?: unknown; time_tag?: unknown };
  const kp = num(row.estimated_kp);
  if (kp == null || kp < 0 || kp > 9) return null;
  return { kp, time: typeof row.time_tag === "string" ? row.time_tag : "" };
}

function scaleNum(block: unknown): number | null {
  if (!block || typeof block !== "object") return null;
  const n = num((block as { Scale?: unknown }).Scale);
  if (n == null) return null;
  return Math.max(0, Math.min(5, Math.round(n)));
}

function readScales(data: unknown): Sky["scales"] {
  if (!data || typeof data !== "object") return null;
  const today = (data as Record<string, unknown>)["0"];
  if (!today || typeof today !== "object") return null;
  const row = today as { R?: unknown; S?: unknown; G?: unknown };
  const r = scaleNum(row.R);
  const s = scaleNum(row.S);
  const g = scaleNum(row.G);
  if (r == null || s == null || g == null) return null;
  return { r, s, g };
}

function readIss(data: unknown): Sky["iss"] {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  const lat = num(row.latitude);
  const lon = num(row.longitude);
  const altKm = num(row.altitude);
  const speedKmh = num(row.velocity);
  if (lat == null || lon == null || altKm == null || speedKmh == null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || altKm < 200 || altKm > 800) return null;
  const visibility = row.visibility === "daylight" || row.visibility === "eclipsed" ? row.visibility : "unknown";
  return { lat, lon, altKm, speedKmh, visibility };
}

function readLaunches(data: unknown): RawLaunch[] {
  if (!data || typeof data !== "object") return [];
  const results = (data as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const rows: RawLaunch[] = [];
  for (const item of results) {
    if (!item || typeof item !== "object") continue;
    const row = item as { name?: unknown; net?: unknown; status?: unknown };
    if (typeof row.name !== "string" || typeof row.net !== "string") continue;
    let status = "";
    if (typeof row.status === "string") status = row.status;
    else if (row.status && typeof row.status === "object") {
      const name = (row.status as { name?: unknown }).name;
      if (typeof name === "string") status = name;
    }
    rows.push({ name: row.name.slice(0, 160), net: row.net, status: status.slice(0, 48) });
  }
  return rows;
}

function pickLaunch(rows: RawLaunch[], now: number): RawLaunch | null {
  const open = rows.filter((row) => {
    const t = Date.parse(row.net);
    if (!Number.isFinite(t)) return false;
    if (/success|fail/i.test(row.status)) return false;
    if (/in flight/i.test(row.status)) return true;
    return t >= now - 10 * 60 * 1000;
  });
  open.sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
  return open[0] ?? null;
}

function presentLaunch(row: RawLaunch): SkyLaunch {
  const [left, right] = row.name.split("|").map((part) => part.trim());
  const vehicle = left || row.name.trim();
  const payload = right && !/unknown/i.test(right) ? right : null;
  return { vehicle, payload, name: row.name, status: row.status || "Scheduled", net: row.net };
}

async function loadLaunches(now: number): Promise<RawLaunch[]> {
  if (launchCache && now - launchCache.at < LAUNCH_FRESH_MS) return launchCache.rows;
  const data = await getJson(LAUNCH_URL, 12_000);
  const rows = data ? readLaunches(data) : null;
  if (rows && rows.length > 0) {
    launchCache = { at: now, rows };
    return rows;
  }
  if (launchCache && now - launchCache.at < LAUNCH_STALE_MS) return launchCache.rows;
  return [];
}

export async function readSky(now = Date.now()): Promise<Sky | null> {
  const [kpData, scaleData, issData, launches] = await Promise.all([
    getJson("https://services.swpc.noaa.gov/json/planetary_k_index_1m.json", 8_000),
    getJson("https://services.swpc.noaa.gov/products/noaa-scales.json", 8_000),
    getJson("https://api.wheretheiss.at/v1/satellites/25544", 8_000),
    loadLaunches(now),
  ]);
  const kp = readKp(kpData);
  const scales = readScales(scaleData);
  const iss = readIss(issData);
  const picked = pickLaunch(launches, now);
  if (!kp && !scales && !iss && !picked) return null;
  return {
    kp: kp?.kp ?? null,
    kpTime: kp?.time ?? null,
    scales,
    iss,
    launch: picked ? presentLaunch(picked) : null,
  };
}

function formatKp(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function coord(value: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  const text = abs >= 10 ? String(Math.round(abs)) : abs.toFixed(1);
  return `${text}°${value >= 0 ? pos : neg}`;
}

function formatNet(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const d = new Date(t);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const clock = `${hh}:${mm} UTC`;
  const today = new Date(now);
  const same =
    d.getUTCFullYear() === today.getUTCFullYear() &&
    d.getUTCMonth() === today.getUTCMonth() &&
    d.getUTCDate() === today.getUTCDate();
  if (same) return clock;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()} ${clock}`;
}

function shortStatus(status: string): string {
  if (/go for launch/i.test(status)) return "Go";
  if (/in flight/i.test(status)) return "In flight";
  if (/hold/i.test(status)) return "Hold";
  if (/tbd|confirmed/i.test(status)) return "TBD";
  return status;
}

function light(visibility: "daylight" | "eclipsed" | "unknown"): string {
  if (visibility === "daylight") return "in sunlight";
  if (visibility === "eclipsed") return "in eclipse";
  return "overhead";
}

export function factLines(sky: Sky, now = Date.now()): string[] {
  const lines: string[] = [];
  if (sky.kp != null || sky.scales) {
    const kp = sky.kp == null ? "Kp —" : `Kp ${formatKp(sky.kp)}`;
    const scales = sky.scales ? `G${sky.scales.g} R${sky.scales.r} S${sky.scales.s}` : "";
    lines.push([kp, scales].filter(Boolean).join(" · "));
  }
  if (sky.iss) {
    lines.push(
      `ISS ${light(sky.iss.visibility)} · ${coord(sky.iss.lat, "N", "S")} ${coord(sky.iss.lon, "E", "W")} · ${Math.round(sky.iss.altKm)} km`,
    );
  }
  if (sky.launch) {
    const bits = [sky.launch.vehicle];
    if (sky.launch.payload) bits.push(sky.launch.payload);
    bits.push(shortStatus(sky.launch.status), formatNet(sky.launch.net, now));
    lines.push(bits.join(" · "));
  }
  return lines;
}

export function factSheet(sky: Sky): string {
  const rows: string[] = [];
  if (sky.kp != null) rows.push(`Estimated planetary Kp is ${formatKp(sky.kp)} at ${sky.kpTime || "unknown time"} UTC.`);
  if (sky.scales) {
    rows.push(
      `NOAA scales now: radio R${sky.scales.r}, solar radiation S${sky.scales.s}, geomagnetic G${sky.scales.g}.`,
    );
  }
  if (sky.iss) {
    rows.push(
      `ISS is at latitude ${sky.iss.lat.toFixed(1)}, longitude ${sky.iss.lon.toFixed(1)}, altitude ${Math.round(sky.iss.altKm)} km, speed ${Math.round(sky.iss.speedKmh)} km/h, ${sky.iss.visibility}.`,
    );
  }
  if (sky.launch) {
    rows.push(
      `Next catalogued launch: ${sky.launch.vehicle}, status ${sky.launch.status}, time ${formatNet(sky.launch.net)}.`,
    );
  } else {
    rows.push("No future launch was in the catalog.");
  }
  return rows.join(" ");
}

export function fallbackLine(sky: Sky, now = Date.now()): string {
  const parts: string[] = [];
  if (sky.kp != null) {
    const quiet = sky.kp < 5 && (sky.scales == null || sky.scales.g < 4);
    parts.push(quiet ? `Field is quiet, Kp ${formatKp(sky.kp)}.` : `Field is up, Kp ${formatKp(sky.kp)}.`);
  }
  if (sky.iss) {
    parts.push(
      `Station is ${light(sky.iss.visibility)} near ${coord(sky.iss.lat, "N", "S")} ${coord(sky.iss.lon, "E", "W")}.`,
    );
  }
  if (sky.launch) {
    parts.push(
      `${sky.launch.vehicle} is ${shortStatus(sky.launch.status).toLowerCase()} at ${formatNet(sky.launch.net, now)}.`,
    );
  }
  const line = parts.join(" ").replace(/\s+/g, " ").trim();
  return line.slice(0, 180);
}
