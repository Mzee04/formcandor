import { Schema } from "firebase/ai";
import { z } from "zod";

const otherKinds = [
  "numeric_range", "step", "required", "optional", "format",
  "file_type", "file_size", "file_count", "date_range", "other",
] as const;

const lengthMin = Schema.integer({
  minimum: 0,
  description: "Minimum character count. Use a JSON number.",
});
const lengthMax = Schema.integer({
  minimum: 0,
  description: "Maximum character count. Use a JSON number.",
});

const lengthProperties = {
  kind: Schema.enumString({ enum: ["length"] }),
  min: lengthMin,
  max: lengthMax,
  unit: Schema.string(),
  quote: Schema.string(),
};

export const firebaseRulesSchema = Schema.object({
  properties: {
    rules: Schema.array({
      items: Schema.anyOf({ anyOf: [
        Schema.object({ properties: lengthProperties, optionalProperties: ["max", "unit"] }),
        Schema.object({ properties: lengthProperties, optionalProperties: ["min", "unit"] }),
        Schema.object({
          properties: {
            kind: Schema.enumString({ enum: ["charset"] }),
            values: Schema.array({
              items: Schema.string(),
              minItems: 1,
              description: 'Required character classes, such as "digit", "letter", or "symbol".',
            }),
            quote: Schema.string(),
          },
        }),
        Schema.object({
          properties: {
            kind: Schema.enumString({ enum: [...otherKinds] }),
            min: Schema.number(),
            max: Schema.number(),
            unit: Schema.string(),
            values: Schema.array({ items: Schema.string() }),
            quote: Schema.string(),
          },
          optionalProperties: ["min", "max", "unit", "values"],
        }),
      ] }),
    }),
  },
});

const quote = z.string().trim().min(1);
const values = z.array(z.string().trim().min(1));

const lengthRuleSchema = z.strictObject({
  kind: z.literal("length"),
  min: z.int().nonnegative().optional(),
  max: z.int().nonnegative().optional(),
  unit: z.string().optional(),
  quote,
}).refine(({ min, max }) => min !== undefined || max !== undefined, {
  message: "Length needs min or max.",
}).refine(({ min, max }) => min === undefined || max === undefined || min <= max, {
  message: "Length min must be at most max.",
  path: ["min"],
}).superRefine(({ min, max, quote }, context) => {
  const ranges = [...quote.matchAll(/\b(\d+)\s*(?:[-–—]|to)\s*(\d+)\s*(?:characters?|chars?)\b/gi)];
  if (ranges.length !== 1) return;

  const [, lower, upper] = ranges[0];
  if (min !== Number(lower)) {
    context.addIssue({ code: "custom", path: ["min"], message: "Use the minimum from the quoted character range." });
  }
  if (max !== Number(upper)) {
    context.addIssue({ code: "custom", path: ["max"], message: "Use the maximum from the quoted character range." });
  }
});

const charsetRuleSchema = z.strictObject({
  kind: z.literal("charset"),
  values: values.min(1),
  quote,
});

const otherRuleSchema = z.strictObject({
  kind: z.enum(otherKinds),
  min: z.number().optional(),
  max: z.number().optional(),
  unit: z.string().optional(),
  values: values.optional(),
  quote,
});

export const rulesSchema = z.strictObject({
  rules: z.array(z.discriminatedUnion("kind", [
    lengthRuleSchema,
    charsetRuleSchema,
    otherRuleSchema,
  ])),
});

export type StatedRule = z.infer<typeof rulesSchema>["rules"][number];

// Source metadata is assigned locally after the response passes the model schema.
export type SourcedStatedRule = StatedRule & { source?: "pattern" };

export function parseModelText(text: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof SyntaxError ? error.message : "Could not parse response.";
    return { ok: false, message: `Invalid JSON (${detail})` } as const;
  }

  const result = rulesSchema.safeParse(parsed);
  if (result.success) return { ok: true, rules: result.data.rules } as const;

  const issues = result.error.issues.map(({ path, message }) =>
    `${path.join(".") || "response"} (${message})`,
  );
  return { ok: false, message: `Invalid schema\n${issues.join("\n")}` } as const;
}
