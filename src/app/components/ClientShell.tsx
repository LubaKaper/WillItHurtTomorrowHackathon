"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { ZipScoresFile, ZipEntry } from "@/lib/types";
import DetailPanel from "./DetailPanel";
import TopTenList from "./TopTenList";

// CRITICAL: ssr:false — Leaflet requires browser APIs (window, document)
const Map = dynamic(() => import("./Map"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-gray-900">
      <div className="text-center">
        <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-green-400 mx-auto mb-2" />
        <p className="text-gray-500 text-sm">Loading map&hellip;</p>
      </div>
    </div>
  ),
});

interface Props {
  zipScores: ZipScoresFile;
}

export default function ClientShell({ zipScores }: Props) {
  const [selectedZip, setSelectedZip] = useState<ZipEntry | null>(null);

  return (
    <main className="flex flex-col lg:flex-row flex-1 overflow-hidden">
      {/* Map — full width on mobile, left panel on desktop */}
      <div className="w-full lg:flex-1 h-[52vh] lg:h-[calc(100vh-72px)] relative">
        <Map
          zipScores={zipScores}
          onZipSelect={setSelectedZip}
          selectedZip={selectedZip?.zip ?? null}
        />
      </div>

      {/* Sidebar — bottom sheet on mobile, right sidebar on desktop */}
      <aside className="w-full lg:w-[380px] xl:w-[420px] lg:h-[calc(100vh-72px)] overflow-y-auto bg-gray-950 border-t border-gray-800 lg:border-t-0 lg:border-l">
        <div className="p-4 space-y-4">
          <DetailPanel selected={selectedZip} />
          <TopTenList zips={zipScores.zips} />
        </div>
      </aside>
    </main>
  );
}
