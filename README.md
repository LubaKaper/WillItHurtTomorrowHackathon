# Tomorrow Hurts Least

**Where will tomorrow hurt the least?**

NYC ZIP code Tomorrow Pain Index (TPI) — a choropleth map showing where your night-out recovery will be easiest, based on real late-night noise complaint data from NYC 311.

## Quick Start

```bash
npm install
npm run data:build   # fetch NYC Open Data + build public/zip_scores.json
npm run dev          # open http://localhost:3000
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run data:build` | Fetch NYC 311 data, download GeoJSON, write `/public/zip_scores.json` |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Production build |
| `npm start` | Start production server |

## Deploy to Vercel

1. Push your repo to GitHub.
2. Import in [Vercel](https://vercel.com/new).
3. Vercel will automatically use the `buildCommand` from `vercel.json`:
   ```
   npm run data:build && npm run build
   ```
4. Deploy — no environment variables required.

**Optional:** Set `NYC_APP_TOKEN` in Vercel environment variables to avoid API rate limits.

## Data Sources

| Signal | Source | Status |
|--------|--------|--------|
| **Chaos Index** | [NYC 311 Service Requests](https://data.cityofnewyork.us/resource/erm2-nwe9.json) — late-night noise complaints, last 90 days | **Real** |
| **Party Pressure** | Deterministic mock seeded by ZIP | Placeholder |
| **Recovery Badness** | Deterministic mock seeded by ZIP | Placeholder |
| **ZIP Boundaries** | [NYC ZIP Code Boundaries](https://data.cityofnewyork.us/api/geospatial/i8iw-xf4u) | Real GeoJSON |

## TPI Formula

```
TPI = 0.70 × Chaos + 0.15 × Party Pressure + 0.15 × Recovery Badness
```

| TPI Range | Label |
|-----------|-------|
| 0–33 | Recoverable |
| 34–66 | Proceed Carefully |
| 67–100 | Hydrate Now |

## Architecture

```
scripts/build-data.ts
  ├── Fetches 311 API (aggregated by ZIP, last 90 days, 22:00–04:00)
  ├── Downloads NYC ZIP GeoJSON
  ├── Normalizes scores 0–100 (min-max)
  ├── Generates deterministic mock scores (LCG seeded by ZIP)
  ├── Computes TPI and labels
  ├── Validates output with Zod
  └── Writes public/zip_scores.json + public/nyc_zip.geojson

Next.js App Router
  ├── page.tsx (Server Component) — reads public/zip_scores.json via fs
  ├── ClientShell.tsx — client state for selected ZIP
  ├── Map.tsx — react-leaflet choropleth (dynamic, ssr:false)
  ├── DetailPanel.tsx — ZIP detail + score breakdown bars
  └── TopTenList.tsx — 10 lowest TPI ZIPs
```

**Architecture rule:** The UI components never check whether a score component is real or mock — they only read the `source` field to display a label. Replacing mock data with real liquor license or venue data is done entirely inside `build-data.ts` without touching any frontend code.

## Stack

- Next.js 14 (App Router) + TypeScript
- Tailwind CSS v3
- react-leaflet v4 + Leaflet 1.9
- Zod schema validation
- tsx (TypeScript script runner)
