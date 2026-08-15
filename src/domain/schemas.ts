import { z } from "zod";
export const incidentCreateSchema = z.object({
  title: z.string().trim().min(3).max(160),
  severity: z.enum(["info", "warning", "critical"]).default("warning"),
  status: z.enum(["open", "investigating", "resolved"]).default("open"),
  startedAt: z.string().datetime().optional(),
  endedAt: z.string().datetime().nullable().optional(),
  reason: z.string().max(10_000).default(""),
  resolution: z.string().max(10_000).default(""),
  notes: z.string().max(20_000).default(""),
});
export const incidentUpdateSchema = incidentCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Debe proporcionar al menos un campo",
  );
