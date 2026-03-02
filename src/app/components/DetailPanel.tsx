"use client";

import type { ZipEntry } from "@/lib/types";

interface Props {
  selected: ZipEntry | null;
}

const labelConfig = {
  Recoverable: {
    color: "text-green-400",
    bg: "bg-green-950/50",
    border: "border-green-900",
  },
  "Proceed Carefully": {
    color: "text-yellow-400",
    bg: "bg-yellow-950/50",
    border: "border-yellow-900",
  },
  "Hydrate Now": {
    color: "text-red-400",
    bg: "bg-red-950/50",
    border: "border-red-900",
  },
};

function ScoreBar({
  label,
  score,
  source,
  barColor,
}: {
  label: string;
  score: number;
  source: "real" | "mock" | "mixed";
  barColor: string;
}) {
  return (
    <div className="mb-3">
      <div className="flex justify-between items-center mb-1">
        <span className="text-sm text-gray-300">
          {label}
          <span className="ml-2 text-xs text-gray-600 uppercase tracking-wider font-mono">
            {source}
          </span>
        </span>
        <span className="text-sm font-bold tabular-nums text-white">
          {score.toFixed(1)}
        </span>
      </div>
      <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{ width: `${Math.min(score, 100)}%` }}
        />
      </div>
    </div>
  );
}

export default function DetailPanel({ selected }: Props) {
  if (!selected) {
    return (
      <div className="bg-gray-900 rounded-xl p-6 flex flex-col items-center justify-center min-h-[180px] text-center">
        <p className="text-gray-500 text-2xl mb-2">Click a ZIP</p>
        <p className="text-gray-600 text-sm">
          Tap any ZIP polygon on the map to see its Tomorrow Pain Index
          breakdown.
        </p>
      </div>
    );
  }

  const cfg = labelConfig[selected.label];

  return (
    <div className={`rounded-xl p-5 border ${cfg.bg} ${cfg.border}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-gray-500 text-xs uppercase tracking-widest mb-1">
            ZIP Code
          </p>
          <h2 className="text-3xl font-bold font-mono">{selected.zip}</h2>
        </div>
        <div className="text-right">
          <p className="text-gray-500 text-xs uppercase tracking-widest mb-1">
            TPI
          </p>
          <p className={`text-5xl font-bold ${cfg.color}`}>
            {selected.tpi.toFixed(1)}
          </p>
        </div>
      </div>

      {/* Label badge */}
      <div
        className={`inline-block px-3 py-1 rounded-full text-xs font-semibold mb-5 ${cfg.color} bg-gray-800 uppercase tracking-wider`}
      >
        {selected.label}
      </div>

      {/* Score breakdown */}
      <div className="mb-4">
        <h3 className="text-xs uppercase tracking-widest text-gray-600 mb-3">
          Score Breakdown
        </h3>
        <ScoreBar
          label="Chaos Index"
          score={selected.components.chaos.score}
          source={selected.components.chaos.source}
          barColor="bg-red-500"
        />
        <ScoreBar
          label="Party Pressure"
          score={selected.components.party.score}
          source={selected.components.party.source}
          barColor="bg-orange-500"
        />
        <ScoreBar
          label="Recovery Badness"
          score={selected.components.recovery_bad.score}
          source={selected.components.recovery_bad.source}
          barColor="bg-purple-500"
        />
      </div>

      {/* Raw count + note */}
      <div className="bg-gray-900/60 rounded-lg p-3 text-sm space-y-1">
        <p className="text-gray-400">
          <span className="text-white font-semibold">
            {selected.components.chaos.raw_count.toLocaleString()}
          </span>{" "}
          late-night noise complaints in last 90 days
        </p>
        <p className="text-gray-600 text-xs">
          Chaos: NYC 311 late-night noise · Party: NY SLA active liquor licenses ·
          Recovery: NY DOH hospital/ER access + late-night food index.
        </p>
      </div>
    </div>
  );
}
