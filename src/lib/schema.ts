import { z } from "zod";

export const ZipEntrySchema = z.object({
  zip: z.string().regex(/^\d{5}$/),
  tpi: z.number().min(0).max(100),
  label: z.enum(["Recoverable", "Proceed Carefully", "Hydrate Now"]),
  components: z.object({
    chaos: z.object({
      raw_count: z.number(),
      score: z.number().min(0).max(100),
      source: z.literal("real"),
    }),
    party: z.object({
      score: z.number().min(0).max(100),
      // Widened: was z.literal("mock") — now real (SLA liquor license data)
      source: z.enum(["real", "mock"]),
    }),
    recovery_bad: z.object({
      score: z.number().min(0).max(100),
      // Widened: was z.literal("mock") — now mixed (hospital real + food mock)
      source: z.enum(["real", "mock", "mixed"]),
    }),
  }),
});

export const ZipScoresFileSchema = z.object({
  meta: z.object({
    generated_at: z.string().datetime(),
    time_window: z.string(),
    weights: z.object({
      chaos: z.number(),
      party: z.number(),
      recovery_bad: z.number(),
    }),
  }),
  zips: z.array(ZipEntrySchema).min(5),
});

export type ZipEntry = z.infer<typeof ZipEntrySchema>;
export type ZipScoresFile = z.infer<typeof ZipScoresFileSchema>;
