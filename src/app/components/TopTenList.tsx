import type { ZipEntry } from "@/lib/types";

interface Props {
  zips: ZipEntry[];
}

const labelColors: Record<string, string> = {
  Recoverable: "text-green-400",
  "Proceed Carefully": "text-yellow-400",
  "Hydrate Now": "text-red-400",
};

const labelDots: Record<string, string> = {
  Recoverable: "bg-green-400",
  "Proceed Carefully": "bg-yellow-400",
  "Hydrate Now": "bg-red-400",
};

export default function TopTenList({ zips }: Props) {
  const topTen = [...zips].sort((a, b) => a.tpi - b.tpi).slice(0, 10);

  return (
    <div className="bg-gray-900 rounded-xl p-4">
      <h2 className="text-sm font-bold mb-3 text-green-400 uppercase tracking-widest">
        Top 10 Recoverable ZIPs Tonight
      </h2>
      <ol className="space-y-1">
        {topTen.map((entry, index) => (
          <li
            key={entry.zip}
            className="flex items-center justify-between py-1.5 border-b border-gray-800 last:border-0"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-gray-600 text-xs w-4 text-right">
                {index + 1}
              </span>
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${labelDots[entry.label] ?? "bg-gray-500"}`}
              />
              <span className="font-mono font-semibold text-sm text-white">
                {entry.zip}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs ${labelColors[entry.label] ?? "text-gray-400"}`}
              >
                {entry.label}
              </span>
              <span className="font-bold text-sm text-white tabular-nums w-10 text-right">
                {entry.tpi.toFixed(1)}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
