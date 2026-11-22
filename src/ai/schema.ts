import { Schema } from "firebase/ai";
import { z } from "zod";

const kinds = [
  "length", "numeric_range", "step", "required", "optional", "charset",
  "format", "file_type", "file_size", "file_count", "date_range", "other",
] as const;

export const firebaseRulesSchema = Schema.object({
  properties: {
    rules: Schema.array({
      items: Schema.object({
        properties: {
          kind: Schema.enumString({ enum: [...kinds] }),
          min: Schema.number(),
          max: Schema.number(),
          unit: Schema.string(),
          values: Schema.array({ items: Schema.string() }),
          quote: Schema.string(),
        },
        optionalProperties: ["min", "max", "unit", "values"],
      }),
    }),
  },
});

export const rulesSchema = z.strictObject({
  rules: z.array(z.strictObject({
    kind: z.enum(kinds),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().optional(),
    values: z.array(z.string()).optional(),
    quote: z.string().trim().min(1),
  })),
});

export function validateModelText(text: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof SyntaxError ? error.message : "Could not parse response.";
    return `Invalid JSON (${detail})`;
  }

  const result = rulesSchema.safeParse(parsed);
  if (result.success) {
    const count = result.data.rules.length;
    return `Valid (${count} ${count === 1 ? "rule" : "rules"})`;
  }

  const issues = result.error.issues.map(({ path, message }) =>
    `${path.join(".") || "response"} (${message})`,
  );
  return `Invalid schema\n${issues.join("\n")}`;
}
