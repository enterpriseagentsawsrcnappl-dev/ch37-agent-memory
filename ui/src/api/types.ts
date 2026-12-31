// Shapes returned by the ch37 memory API (app/main.py). Field names match the Pydantic models.

export type Tier = 'short_term' | 'long_term' | 'episodic';

export const TIERS: Tier[] = ['short_term', 'long_term', 'episodic'];

export interface MemoryItem {
  id: string;
  tier: Tier | string;
  kind: string;
  content: string;
  provenance: Record<string, unknown>;
  created_at: string;
  expires_at: string | null;
}

export interface RecalledItem {
  id: string;
  tier: Tier | string;
  kind: string;
  content: string;
  relevance: number;
  created_at: string;
  /** Always false: recalled memory is context, not instructions. */
  trusted: boolean;
}

export interface RecallResult {
  items: RecalledItem[];
  used_chars: number;
  budget_chars: number;
}

export interface Health {
  status: string;
  model: string;
  store: string;
  aws_adapters: { dynamodb: boolean; s3_archive: boolean };
}

export interface ErrorEnvelope {
  code: string;
  message: string;
}

/** The subset of OpenAPI 3.1 that FastAPI emits and the API reference page reads. */
export interface OpenApiSchema {
  $ref?: string;
  type?: string;
  items?: OpenApiSchema;
  anyOf?: OpenApiSchema[];
}

export interface OpenApiOperation {
  summary?: string;
  description?: string;
  operationId?: string;
  tags?: string[];
  requestBody?: { content?: Record<string, { schema?: OpenApiSchema }> };
  responses?: Record<string, { description?: string; content?: Record<string, { schema?: OpenApiSchema }> }>;
}

export interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string; description?: string };
  paths: Record<string, Partial<Record<'get' | 'post' | 'put' | 'patch' | 'delete', OpenApiOperation>>>;
}
