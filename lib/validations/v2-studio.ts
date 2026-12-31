import { z } from "zod"
import {
  DEFAULT_STUDIO_ROOM_COLUMNS,
  STUDIO_ROOM_COLUMNS,
  type StudioAspectRatio,
  type StudioRoomColumn,
} from "@/lib/studio/types"

export const studioTemplateKindSchema = z.enum([
  "single_spotlight_4k",
  "multi_package_sheet",
  "luxury_quote_pdf",
])

export const studioRoomColumnSchema = z.enum(STUDIO_ROOM_COLUMNS)

export const studioAspectRatioSchema = z.enum([
  "1080x1520",
  "1080x1350",
  "1080x1920",
  "a4",
])

export const studioPosterFormatSchema = z.enum(["png", "svg", "html"])

export const studioScaleSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
])

const optionalIsoDateOrTimestampSchema = z
  .string()
  .trim()
  .max(64)
  .refine(
    (val) => !Number.isNaN(Date.parse(val)),
    "Must be a valid ISO date or timestamp."
  )
  .nullable()
  .optional()

export const generateStudioDocumentSchema = z
  .object({
    templateKind: studioTemplateKindSchema,
    aspectRatio: studioAspectRatioSchema.optional(),
    optionIds: z.array(z.string().uuid()).max(10).optional().default([]),
    quoteId: z.string().uuid().optional(),
    selectedRoomColumns: z
      .array(studioRoomColumnSchema)
      .min(1, "Select at least one room price column.")
      .max(7)
      .optional()
      .default([...DEFAULT_STUDIO_ROOM_COLUMNS]),
    customMarkupDeltaPkr: z
      .number()
      .int("Price adjustment must be a whole PKR amount.")
      .min(-250_000)
      .max(500_000)
      .optional()
      .default(0),
    validUntilIso: optionalIsoDateOrTimestampSchema,
    showBankIban: z.boolean().optional().default(false),
    customTitle: z.string().trim().max(120).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    const dedupedCols = new Set<StudioRoomColumn>(val.selectedRoomColumns)
    if (dedupedCols.size === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["selectedRoomColumns"],
        message: "Select at least one room price column.",
      })
    }

    if (val.templateKind === "single_spotlight_4k") {
      if (val.optionIds.length !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["optionIds"],
          message: "Single Spotlight requires exactly 1 package option.",
        })
      }
      if (val.aspectRatio === "a4") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aspectRatio"],
          message: "Single Spotlight supports 1080x1520, 1080x1350, or 1080x1920.",
        })
      }
    }

    if (val.templateKind === "multi_package_sheet") {
      if (val.optionIds.length < 1 || val.optionIds.length > 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["optionIds"],
          message: "Multi-Package Sheet supports 1 to 10 package options.",
        })
      }
      if (val.aspectRatio === "a4") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aspectRatio"],
          message:
            "Multi-Package Sheet supports 1080x1520, 1080x1350, or 1080x1920.",
        })
      }
    }

    if (val.templateKind === "luxury_quote_pdf" && !val.quoteId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quoteId"],
        message: "Luxury Quotation PDF requires a customer quote ID.",
      })
    }
  })

export type GenerateStudioDocumentInput = z.infer<
  typeof generateStudioDocumentSchema
>

export const previewStudioDocumentSchema = generateStudioDocumentSchema.and(
  z.object({
    format: studioPosterFormatSchema.optional().default("svg"),
    scale: studioScaleSchema.optional().default(1),
  })
)

export type PreviewStudioDocumentInput = z.infer<
  typeof previewStudioDocumentSchema
>

export const studioRenderQuerySchema = z.object({
  docId: z.string().uuid("docId must be a valid UUID."),
  format: studioPosterFormatSchema.optional().default("png"),
  scale: z
    .enum(["1", "2", "3"])
    .optional()
    .default("1")
    .transform((v): 1 | 2 | 3 => {
      if (v === "3") return 3
      if (v === "2") return 2
      return 1
    }),
  download: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((v) => v === "1" || v === "true"),
})

export function resolveStudioAspectRatio(
  templateKind: z.infer<typeof studioTemplateKindSchema>,
  requested?: StudioAspectRatio
): StudioAspectRatio {
  if (templateKind === "luxury_quote_pdf") {
    return "a4"
  }
  if (!requested || requested === "a4") {
    return "1080x1520"
  }
  return requested
}
