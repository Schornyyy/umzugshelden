/**
 * Antwort-Schema für Gemini (structured output, `generationConfig.responseSchema`).
 * Mit Schema erzeugt Gemini garantiert gültiges JSON in genau dieser Form –
 * ohne fehlende Anführungszeichen, Felder oder überzählige Kommas.
 */
export type GeminiSchema = {
  type: "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN" | "ARRAY" | "OBJECT";
  nullable?: boolean;
  enum?: string[];
  items?: GeminiSchema;
  properties?: Record<string, GeminiSchema>;
  required?: string[];
  propertyOrdering?: string[];
};

export const geminiSchema = {
  string: (): GeminiSchema => ({ type: "STRING" }),
  number: (): GeminiSchema => ({ type: "NUMBER" }),
  integer: (): GeminiSchema => ({ type: "INTEGER" }),
  boolean: (): GeminiSchema => ({ type: "BOOLEAN" }),
  enum: (values: readonly string[]): GeminiSchema => ({ type: "STRING", enum: [...values] }),
  array: (items: GeminiSchema): GeminiSchema => ({ type: "ARRAY", items }),
  nullable: (schema: GeminiSchema): GeminiSchema => ({ ...schema, nullable: true }),
  /** Alle Felder sind Pflicht und erscheinen in der angegebenen Reihenfolge. */
  object: (properties: Record<string, GeminiSchema>): GeminiSchema => ({
    type: "OBJECT",
    properties,
    required: Object.keys(properties),
    propertyOrdering: Object.keys(properties),
  }),
};
