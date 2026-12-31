import type { OpenApiDocument, OpenApiOperation, OpenApiSchema } from '../api/types';

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

export interface FlatOperation {
  method: string;
  path: string;
  tag: string;
  op: OpenApiOperation;
}

/** Flattens paths x methods into one list. Each operation keeps its first tag (or "Other"). */
export function flattenOperations(doc: OpenApiDocument): FlatOperation[] {
  const out: FlatOperation[] = [];
  for (const [path, methods] of Object.entries(doc.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const op = methods[method];
      if (!op) continue;
      out.push({ method: method.toUpperCase(), path, tag: op.tags?.[0] ?? 'Other', op });
    }
  }
  return out;
}

/** Groups operations by tag, keeping the document's first-seen tag order. */
export function groupByTag(items: FlatOperation[]): [string, FlatOperation[]][] {
  const map = new Map<string, FlatOperation[]>();
  for (const item of items) map.set(item.tag, [...(map.get(item.tag) ?? []), item]);
  return [...map.entries()];
}

/** Case-insensitive search across method, path, summary, description and tag. */
export function filterOperations(items: FlatOperation[], query: string): FlatOperation[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) =>
    `${i.method} ${i.path} ${i.op.summary ?? ''} ${i.op.description ?? ''} ${i.tag}`.toLowerCase().includes(q),
  );
}

/** Name of a component schema, e.g. "WriteIn", or a plain type such as "array". */
export function schemaName(schema: OpenApiSchema | undefined): string | null {
  if (!schema) return null;
  if (schema.$ref) return schema.$ref.split('/').pop() ?? null;
  if (schema.type === 'array' && schema.items) return `${schemaName(schema.items) ?? 'item'}[]`;
  if (schema.anyOf) return schema.anyOf.map((s) => schemaName(s) ?? 'null').join(' | ');
  return schema.type ?? null;
}

/** Request model name, or null when the operation takes no body. */
export function requestSchemaName(op: OpenApiOperation): string | null {
  const content = op.requestBody?.content;
  if (!content) return null;
  return schemaName((content['application/json'] ?? Object.values(content)[0])?.schema);
}

/** Response model names keyed by status code. */
export function responseSchemaNames(op: OpenApiOperation): [string, string][] {
  return Object.entries(op.responses ?? {}).map(([code, r]) => {
    const schema = (r.content?.['application/json'] ?? Object.values(r.content ?? {})[0])?.schema;
    return [code, schemaName(schema) ?? (r.description ?? 'no body')];
  });
}
