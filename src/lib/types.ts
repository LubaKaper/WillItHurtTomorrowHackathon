export interface ZipEntry {
  zip: string;
  tpi: number;
  label: "Recoverable" | "Proceed Carefully" | "Hydrate Now";
  components: {
    chaos: { raw_count: number; score: number; source: "real" };
    // Widened: party is now real (SLA liquor license data)
    party: { score: number; source: "real" | "mock" };
    // Widened: recovery_bad is mixed (hospital real + late-night food mock)
    recovery_bad: { score: number; source: "real" | "mock" | "mixed" };
  };
}

export interface ZipScoresFile {
  meta: {
    generated_at: string;
    time_window: string;
    weights: {
      chaos: number;
      party: number;
      recovery_bad: number;
    };
  };
  zips: ZipEntry[];
}
