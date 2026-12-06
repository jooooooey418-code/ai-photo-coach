export interface JsonSchema {
  type: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  propertyOrdering?: string[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
}

/** Coach structured output. Sent as responseJsonSchema; fallback strips extras. */
export const COACH_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    cropBox: {
      type: 'array',
      description:
        '建議構圖框 [x, y, w, h]，皆為 0.0~1.0，相對於目前畫面左上角；x,y 為框左上角，w,h 為寬高。',
      items: { type: 'number', minimum: 0, maximum: 1 },
      minItems: 4,
      maxItems: 4,
    },
    instruction: {
      type: 'string',
      description: '繁體中文（台灣）動作指令，1-2 句，總字數不超過 25 字，直接說身體或手機怎麼動。',
    },
    focalAngle: {
      type: 'string',
      description: '極短標籤，例如『1x 平視』『2x 微俯 45°』『0.5x 低角度』。',
    },
    readyToShoot: { type: 'boolean', description: '目前構圖已達標，可直接按快門。' },
    score: { type: 'integer', minimum: 0, maximum: 100, description: '構圖完成度。' },
  },
  required: ['cropBox', 'instruction', 'focalAngle', 'readyToShoot', 'score'],
  propertyOrdering: ['cropBox', 'instruction', 'focalAngle', 'readyToShoot', 'score'],
};

export const REVIEW_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    oneLineReview: {
      type: 'string',
      description:
        '嚴格 1 句、繁體中文（台灣）、30 字以內；先肯定一個亮點，再給一個下次可改進點。',
    },
    highlight: { type: 'string', description: '最大亮點，12 字內。' },
    nextTip: { type: 'string', description: '下次可改進的一個具體動作，15 字內。' },
  },
  required: ['oneLineReview', 'highlight', 'nextTip'],
  propertyOrdering: ['oneLineReview', 'highlight', 'nextTip'],
};

export const PLACE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    place: {
      type: 'string',
      description: '最可能的拍攝地點，繁體中文（台灣），由大到小，例如「台北市松山區 饒河街觀光夜市」；完全沒有線索就寫「看不出來」。',
    },
    confidence: { type: 'string', description: '把握程度，只能是 high、medium、low 其中之一。' },
    clues: {
      type: 'array',
      description: '畫面中真的看得到的線索，最多 3 條，每條 20 字內（招牌文字、地標、建築、語言、車牌樣式等）。',
      items: { type: 'string' },
      maxItems: 3,
    },
  },
  required: ['place', 'confidence', 'clues'],
  propertyOrdering: ['place', 'confidence', 'clues'],
};

const TYPE_MAP: Record<string, string> = {
  object: 'OBJECT',
  string: 'STRING',
  number: 'NUMBER',
  integer: 'INTEGER',
  boolean: 'BOOLEAN',
  array: 'ARRAY',
};

/** OpenAPI-subset schema used when responseJsonSchema is rejected. */
export function toOpenApiSchema(schema: JsonSchema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const mapped = TYPE_MAP[schema.type];
  if (mapped) out.type = mapped;
  if (schema.description) out.description = schema.description;
  if (schema.properties) {
    const properties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema.properties)) {
      properties[key] = toOpenApiSchema(value);
    }
    out.properties = properties;
  }
  if (schema.items) out.items = toOpenApiSchema(schema.items);
  if (schema.required) out.required = schema.required;
  return out;
}
