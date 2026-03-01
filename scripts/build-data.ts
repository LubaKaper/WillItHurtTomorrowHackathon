import fs from "fs";
import path from "path";
import { ZipScoresFileSchema } from "../src/lib/schema.js";

// ─── Configuration ─────────────────────────────────────────────────────────────
const API_BASE = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";
const GEOJSON_URL =
  "https://raw.githubusercontent.com/fedhere/PUI2015_EC/master/mam1612_EC/nyc-zip-code-tabulation-areas-polygons.geojson";
const PUBLIC_DIR = path.join(process.cwd(), "public");
const SCORES_OUT = path.join(PUBLIC_DIR, "zip_scores.json");
const GEOJSON_OUT = path.join(PUBLIC_DIR, "nyc_zip.geojson");

const WEIGHTS = { chaos: 0.7, party: 0.15, recovery_bad: 0.15 };

// ─── Deterministic LCG PRNG ────────────────────────────────────────────────────
function lcgRandom(seed: number): () => number {
  const A = 1664525;
  const C = 1013904223;
  const M = 2 ** 32;
  let state = seed >>> 0;
  return () => {
    state = (A * state + C) % M;
    return state / M;
  };
}

function zipToSeed(zip: string): number {
  const prime = 31;
  return zip
    .split("")
    .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * prime * (i + 1), 0);
}

function mockScore(zip: string, salt: number): number {
  const rng = lcgRandom(zipToSeed(zip) + salt);
  rng();
  rng();
  return Math.round(rng() * 100 * 10) / 10;
}

// ─── Labels ────────────────────────────────────────────────────────────────────
function tpiLabel(
  tpi: number
): "Recoverable" | "Proceed Carefully" | "Hydrate Now" {
  if (tpi <= 33) return "Recoverable";
  if (tpi <= 66) return "Proceed Carefully";
  return "Hydrate Now";
}

// ─── API Fetch ─────────────────────────────────────────────────────────────────
async function fetchComplaintCounts(): Promise<Map<string, number>> {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const dateStr = ninetyDaysAgo.toISOString().slice(0, 19);

  const where = [
    `complaint_type in('Noise - Commercial','Noise - Street/Sidewalk')`,
    `created_date > '${dateStr}'`,
    `(date_extract_hh(created_date) >= 22 OR date_extract_hh(created_date) <= 4)`,
    `incident_zip IS NOT NULL`,
  ].join(" AND ");

  const params = new URLSearchParams({
    $select: "incident_zip,count(*) as cnt",
    $group: "incident_zip",
    $where: where,
    $limit: "1000",
  });

  const appToken = process.env.NYC_APP_TOKEN;
  const headers: HeadersInit = {
    Accept: "application/json",
    ...(appToken ? { "X-App-Token": appToken } : {}),
  };

  const url = `${API_BASE}?${params.toString()}`;
  console.log("Fetching 311 data:", url);

  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`311 API error ${resp.status}: ${body}`);
  }

  const data = (await resp.json()) as Array<{
    incident_zip: string;
    cnt: string;
  }>;
  console.log(`Got ${data.length} ZIP rows from API`);

  const map = new Map<string, number>();
  for (const row of data) {
    const zip = row.incident_zip.trim().padStart(5, "0");
    const count = parseInt(row.cnt, 10);
    if (/^\d{5}$/.test(zip) && !isNaN(count) && count > 0) {
      map.set(zip, count);
    }
  }
  return map;
}

// ─── GeoJSON Download ──────────────────────────────────────────────────────────
async function downloadGeoJSON(): Promise<void> {
  console.log("Downloading NYC ZIP GeoJSON...");
  const resp = await fetch(GEOJSON_URL);
  if (!resp.ok) {
    throw new Error(`GeoJSON download failed: ${resp.status}`);
  }
  const text = await resp.text();
  JSON.parse(text); // validate it's JSON
  fs.writeFileSync(GEOJSON_OUT, text, "utf-8");
  console.log(`GeoJSON saved → ${GEOJSON_OUT}`);
}

// ─── Min-Max Normalization ─────────────────────────────────────────────────────
function normalizeMinMax(values: Map<string, number>): Map<string, number> {
  const counts = Array.from(values.values());
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  const range = max - min;

  const normalized = new Map<string, number>();
  for (const [zip, count] of values) {
    const score = range === 0 ? 50 : ((count - min) / range) * 100;
    normalized.set(zip, Math.round(score * 10) / 10);
  }
  return normalized;
}

// ─── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  }

  // Fetch complaint data and GeoJSON in parallel
  const [complaintCounts] = await Promise.all([
    fetchComplaintCounts(),
    downloadGeoJSON(),
  ]);

  if (complaintCounts.size === 0) {
    throw new Error("No complaint data returned from API");
  }

  // Normalize chaos scores 0–100
  const chaosScores = normalizeMinMax(complaintCounts);

  // Build ZIP entries
  const zips = Array.from(chaosScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([zip, chaosScore]) => {
      const rawCount = complaintCounts.get(zip)!;
      const partyScore = mockScore(zip, 1000);
      const recoveryScore = mockScore(zip, 2000);

      const tpi =
        Math.round(
          (WEIGHTS.chaos * chaosScore +
            WEIGHTS.party * partyScore +
            WEIGHTS.recovery_bad * recoveryScore) *
            10
        ) / 10;

      return {
        zip,
        tpi,
        label: tpiLabel(tpi),
        components: {
          chaos: {
            raw_count: rawCount,
            score: chaosScore,
            source: "real" as const,
          },
          party: {
            score: partyScore,
            source: "mock" as const,
          },
          recovery_bad: {
            score: recoveryScore,
            source: "mock" as const,
          },
        },
      };
    });

  const output = {
    meta: {
      generated_at: new Date().toISOString(),
      time_window: "Last 90 days, 22:00–04:00",
      weights: WEIGHTS,
    },
    zips,
  };

  // Validate with Zod schema
  const parsed = ZipScoresFileSchema.safeParse(output);
  if (!parsed.success) {
    console.error("Schema validation failed:", parsed.error.format());
    throw new Error("Output failed schema validation");
  }

  // Sanity checks
  if (output.zips.length < 5) {
    throw new Error(`Only ${output.zips.length} ZIPs found — expected ≥5`);
  }
  for (const z of output.zips) {
    if (z.tpi < 0 || z.tpi > 100) {
      throw new Error(`TPI out of range for ZIP ${z.zip}: ${z.tpi}`);
    }
  }

  fs.writeFileSync(SCORES_OUT, JSON.stringify(output, null, 2), "utf-8");
  console.log(`\nWrote ${output.zips.length} ZIPs → ${SCORES_OUT}`);
  console.log("Top 5 by TPI:");
  [...output.zips]
    .sort((a, b) => b.tpi - a.tpi)
    .slice(0, 5)
    .forEach((z) => console.log(`  ${z.zip}: ${z.tpi} (${z.label})`));
}

main().catch((err) => {
  console.error("build-data failed:", err);
  process.exit(1);
});
