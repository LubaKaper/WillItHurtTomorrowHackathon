import fs from "fs";
import path from "path";
import { ZipScoresFileSchema } from "../src/lib/schema.js";

// ─── Configuration ─────────────────────────────────────────────────────────────
const COMPLAINTS_URL = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";
const SLA_URL = "https://data.ny.gov/resource/9s3h-dpkz.json";
const HOSPITALS_URL = "https://health.data.ny.gov/resource/vn5v-hh5r.json";
const GEOJSON_URL =
  "https://raw.githubusercontent.com/fedhere/PUI2015_EC/master/mam1612_EC/nyc-zip-code-tabulation-areas-polygons.geojson";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const SCORES_OUT = path.join(PUBLIC_DIR, "zip_scores.json");
const GEOJSON_OUT = path.join(PUBLIC_DIR, "nyc_zip.geojson");

// Scoring model: Nightlife = 0.6*Liquor + 0.4*Chaos
//                Recovery   = 0.6*Hospital + 0.4*FoodMock
//                TPI_raw    = Nightlife - 0.5*Recovery  →  normalize 0-100
const WEIGHTS = { chaos: 0.4, party: 0.6, recovery_bad: 0.5 };

const NYC_COUNTIES = ["New York", "Kings", "Queens", "Bronx", "Richmond"];

// ─── Deterministic LCG PRNG (kept from v1) ─────────────────────────────────────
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

// ─── ZIP Cleaning ───────────────────────────────────────────────────────────────
// Handles "10001", "10001-1234", leading zeros, whitespace
function cleanZip(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const digits = raw.trim().replace(/[^0-9]/g, "").slice(0, 5).padStart(5, "0");
  return /^\d{5}$/.test(digits) ? digits : null;
}

// ─── Min-Max Normalization (kept from v1) ──────────────────────────────────────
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

// ─── Signal 1: NYC 311 Late-Night Noise Complaints (REAL) ──────────────────────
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

  const url = `${COMPLAINTS_URL}?${params.toString()}`;
  console.log("[311 Noise]  →", url);

  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`311 API error ${resp.status}: ${body}`);
  }

  const data = (await resp.json()) as Array<{
    incident_zip: string;
    cnt: string;
  }>;

  const map = new Map<string, number>();
  for (const row of data) {
    const zip = cleanZip(row.incident_zip);
    const count = parseInt(row.cnt, 10);
    if (zip && !isNaN(count) && count > 0) {
      map.set(zip, count);
    }
  }
  console.log(`             ${map.size} ZIPs with late-night noise complaints`);
  return map;
}

// ─── Signal 2: NY SLA Active Liquor License Density (REAL) ─────────────────────
// Dataset: "Current Liquor Authority Active Licenses" (data.ny.gov / 9s3h-dpkz)
// Fields:  premisescounty, zipcode
async function fetchLiquorLicenseCounts(): Promise<Map<string, number>> {
  const countyFilter = NYC_COUNTIES.map((c) => `'${c}'`).join(",");

  const params = new URLSearchParams({
    $select: "zipcode,count(*) as cnt",
    $group: "zipcode",
    $where: `premisescounty in(${countyFilter}) AND zipcode IS NOT NULL`,
    $limit: "500",
  });

  const url = `${SLA_URL}?${params.toString()}`;
  console.log("[SLA Liquor] →", url);

  const resp = await fetch(url, { headers: { Accept: "application/json" } });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`SLA API error ${resp.status}: ${body}`);
  }

  const data = (await resp.json()) as Array<{ zipcode: string; cnt: string }>;

  const map = new Map<string, number>();
  for (const row of data) {
    const zip = cleanZip(row.zipcode);
    const count = parseInt(row.cnt, 10);
    if (zip && !isNaN(count) && count > 0) {
      map.set(zip, count);
    }
  }

  if (map.size === 0) {
    throw new Error(
      "SLA API returned 0 valid rows. Possible field name change — check premisescounty/zipcode."
    );
  }

  console.log(`             ${map.size} ZIPs with active liquor licenses`);
  return map;
}

// ─── Signal 3: NYC Hospital / ER Access (REAL) ─────────────────────────────────
// Dataset: "Adult Care Facility Directory" (health.data.ny.gov / vn5v-hh5r)
//          Includes HOSP (hospitals) and HOSP-EC (extension clinics)
// Fields:  county, fac_zip
async function fetchHospitalCounts(): Promise<Map<string, number>> {
  const countyFilter = NYC_COUNTIES.map((c) => `'${c}'`).join(",");

  const params = new URLSearchParams({
    $select: "fac_zip,count(*) as cnt",
    $group: "fac_zip",
    $where: `fac_desc_short in('HOSP','HOSP-EC') AND county in(${countyFilter}) AND fac_zip IS NOT NULL`,
    $limit: "200",
  });

  const url = `${HOSPITALS_URL}?${params.toString()}`;
  console.log("[Hospitals]  →", url);

  const resp = await fetch(url, { headers: { Accept: "application/json" } });
  if (!resp.ok) {
    // Hospital data is best-effort — warn and continue with 0 scores
    console.warn(
      `             ⚠ Hospitals API ${resp.status} — hospital scores will default to 0`
    );
    return new Map();
  }

  const data = (await resp.json()) as Array<{ fac_zip: string; cnt: string }>;

  const map = new Map<string, number>();
  for (const row of data) {
    const zip = cleanZip(row.fac_zip);
    const count = parseInt(row.cnt, 10);
    if (zip && !isNaN(count) && count > 0) {
      map.set(zip, count);
    }
  }

  console.log(`             ${map.size} ZIPs with hospital/ER facilities`);
  return map;
}

// ─── GeoJSON Download ───────────────────────────────────────────────────────────
async function downloadGeoJSON(): Promise<void> {
  console.log("[GeoJSON]    → downloading NYC ZIP boundaries...");
  const resp = await fetch(GEOJSON_URL);
  if (!resp.ok) {
    throw new Error(`GeoJSON download failed: ${resp.status}`);
  }
  const text = await resp.text();
  JSON.parse(text); // validate it parses
  fs.writeFileSync(GEOJSON_OUT, text, "utf-8");
  console.log(`             saved → ${GEOJSON_OUT}`);
}

// ─── Main ───────────────────────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  }

  console.log("\n─── Fetching data sources ───────────────────────────────────");

  // Run all fetches in parallel
  const geoJsonPromise = downloadGeoJSON();
  const [complaintCounts, liquorCounts, hospitalCounts] = await Promise.all([
    fetchComplaintCounts(),
    fetchLiquorLicenseCounts(),
    fetchHospitalCounts(),
  ]);
  await geoJsonPromise;

  if (complaintCounts.size === 0) {
    throw new Error("No 311 complaint data returned from API");
  }
  if (liquorCounts.size === 0) {
    throw new Error("No SLA liquor license data returned from API");
  }

  // ── Normalize each signal 0–100 over its own dataset ──────────────────────────
  const chaosScores = normalizeMinMax(complaintCounts);
  const liquorScores = normalizeMinMax(liquorCounts);
  // Hospital scores: if no hospitals found, all ZIPs default to 0
  const hospitalScores =
    hospitalCounts.size > 0 ? normalizeMinMax(hospitalCounts) : new Map<string, number>();

  // ── ZIP universe: all ZIPs with noise OR liquor data ─────────────────────────
  const allZips = new Set([
    ...chaosScores.keys(),
    ...liquorScores.keys(),
  ]);

  console.log(
    `\n─── Computing TPI for ${allZips.size} ZIPs ───────────────────────────────`
  );

  // ── Step 1: Raw TPI = Nightlife - 0.5 * Recovery ─────────────────────────────
  const rawTpiMap = new Map<string, number>();
  const intermediate = new Map<
    string,
    {
      chaos_s: number;
      liquor_s: number;
      hospital_s: number;
      food_mock: number;
      nightlife: number;
      recovery: number;
    }
  >();

  for (const zip of allZips) {
    const chaos_s = chaosScores.get(zip) ?? 0;
    const liquor_s = liquorScores.get(zip) ?? 0;
    const hospital_s = hospitalScores.get(zip) ?? 0;
    // Salt 3000: different from previous mocks (1000, 2000) for independence
    const food_mock = mockScore(zip, 3000);

    const nightlife = 0.6 * liquor_s + 0.4 * chaos_s;
    const recovery = 0.6 * hospital_s + 0.4 * food_mock;
    const tpi_raw = nightlife - 0.5 * recovery;

    rawTpiMap.set(zip, tpi_raw);
    intermediate.set(zip, { chaos_s, liquor_s, hospital_s, food_mock, nightlife, recovery });
  }

  // ── Step 2: Normalize raw TPI → [0, 100] ─────────────────────────────────────
  const tpiNormalized = normalizeMinMax(rawTpiMap);

  // ── Step 3: Build output entries ──────────────────────────────────────────────
  const zipEntries = Array.from(allZips)
    .map((zip) => {
      const tpi = tpiNormalized.get(zip)!;
      const { chaos_s, liquor_s, hospital_s, food_mock: _food, recovery } =
        intermediate.get(zip)!;

      // recovery_bad = "lack of recovery" = inverse of recovery composite
      const recovery_bad = Math.round((100 - recovery) * 10) / 10;

      // Source is "mixed" when hospital data contributed; "mock" when it didn't
      const recoverySource =
        hospital_s > 0 ? ("mixed" as const) : ("mock" as const);

      return {
        zip,
        tpi,
        label: tpiLabel(tpi),
        components: {
          chaos: {
            raw_count: complaintCounts.get(zip) ?? 0,
            score: chaos_s,
            source: "real" as const,
          },
          party: {
            score: liquor_s,
            source: "real" as const,
          },
          recovery_bad: {
            score: recovery_bad,
            source: recoverySource,
          },
        },
      };
    })
    .sort((a, b) => b.tpi - a.tpi);

  const output = {
    meta: {
      generated_at: new Date().toISOString(),
      time_window: "Last 90 days, 22:00–04:00",
      weights: WEIGHTS,
    },
    zips: zipEntries,
  };

  // ── Validate with Zod schema ───────────────────────────────────────────────────
  const parsed = ZipScoresFileSchema.safeParse(output);
  if (!parsed.success) {
    console.error("Schema validation failed:", parsed.error.format());
    throw new Error("Output failed schema validation");
  }

  // ── Sanity checks ─────────────────────────────────────────────────────────────
  if (output.zips.length < 5) {
    throw new Error(`Only ${output.zips.length} ZIPs — expected ≥5`);
  }
  for (const z of output.zips) {
    if (z.tpi < 0 || z.tpi > 100) {
      throw new Error(`TPI out of range for ZIP ${z.zip}: ${z.tpi}`);
    }
  }

  const realParty = output.zips.filter((z) => z.components.party.source === "real").length;
  const mixedRecovery = output.zips.filter(
    (z) => z.components.recovery_bad.source === "mixed"
  ).length;
  console.log(
    `\n  party=real: ${realParty}/${output.zips.length} ZIPs`,
    `| recovery=mixed: ${mixedRecovery}/${output.zips.length} ZIPs`
  );

  // ── Write output ──────────────────────────────────────────────────────────────
  fs.writeFileSync(SCORES_OUT, JSON.stringify(output, null, 2), "utf-8");

  console.log(`\n─── Results: ${output.zips.length} ZIPs ─────────────────────────────────────`);
  console.log("Top 5 (most painful tonight):");
  output.zips.slice(0, 5).forEach((z) => {
    console.log(
      `  ${z.zip}: TPI=${z.tpi.toFixed(1)} (${z.label})`,
      `| party=${z.components.party.score.toFixed(0)}`,
      `| chaos=${z.components.chaos.score.toFixed(0)}`,
      `| rec_bad=${z.components.recovery_bad.score.toFixed(0)}`
    );
  });
  console.log("Top 5 recoverable (safest bet):");
  [...output.zips]
    .sort((a, b) => a.tpi - b.tpi)
    .slice(0, 5)
    .forEach((z) => {
      console.log(`  ${z.zip}: TPI=${z.tpi.toFixed(1)} (${z.label})`);
    });
  console.log(`\nWrote → ${SCORES_OUT}`);
}

main().catch((err) => {
  console.error("\nbuild-data failed:", err);
  process.exit(1);
});
