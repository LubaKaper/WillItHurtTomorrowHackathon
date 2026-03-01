export interface ZipEntry {
  zip: string;
  tpi: number;
  label: "Recoverable" | "Proceed Carefully" | "Hydrate Now";
  components: {
    chaos: { raw_count: number; score: number; source: "real" };
    party: { score: number; source: "mock" };
    recovery_bad: { score: number; source: "mock" };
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
