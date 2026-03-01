import fs from "fs";
import path from "path";
import { ZipScoresFileSchema } from "@/lib/schema";
import type { ZipScoresFile } from "@/lib/types";
import ClientShell from "./components/ClientShell";

function loadZipScores(): ZipScoresFile {
  const filePath = path.join(process.cwd(), "public", "zip_scores.json");

  if (!fs.existsSync(filePath)) {
    throw new Error(
      "public/zip_scores.json not found. Run `npm run data:build` first."
    );
  }

  const raw = fs.readFileSync(filePath, "utf-8");
  return ZipScoresFileSchema.parse(JSON.parse(raw));
}

export default function HomePage() {
  const zipScores = loadZipScores();
  const generatedDate = new Date(zipScores.meta.generated_at);

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col">
      {/* Header */}
      <header className="px-4 py-4 text-center border-b border-gray-800 flex-shrink-0">
        <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
          Where will tomorrow hurt the least?
        </h1>
        <p className="text-gray-400 text-xs mt-0.5">
          NYC Tomorrow Pain Index &middot; Late-Night Noise Edition &middot;{" "}
          {zipScores.zips.length} ZIP codes
        </p>
        <p className="text-gray-700 text-xs mt-0.5">
          Data as of{" "}
          {generatedDate.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </p>
      </header>

      {/* Interactive shell (client) */}
      <ClientShell zipScores={zipScores} />
    </div>
  );
}
