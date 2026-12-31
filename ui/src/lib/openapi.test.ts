import { describe, expect, it } from 'vitest';
import type { OpenApiDocument } from '../api/types';
import fixture from '../test/fixtures/openapi.json';
import {
  filterOperations,
  flattenOperations,
  groupByTag,
  requestSchemaName,
  responseSchemaNames,
  schemaName,
} from './openapi';

const doc = fixture as unknown as OpenApiDocument;

describe('openapi helpers', () => {
  it('flattens every path and method into one operation each', () => {
    const ops = flattenOperations(doc);
    expect(ops).toHaveLength(11);
    expect(ops.find((o) => o.method === 'POST' && o.path === '/v1/memory/recall')?.tag).toBe('memory');
  });

  it('groups by tag and filters by text', () => {
    const groups = groupByTag(flattenOperations(doc));
    expect(groups.map(([t]) => t)).toEqual(expect.arrayContaining(['health', 'memory', 'retention', 'privacy', 'agent']));
    expect(filterOperations(flattenOperations(doc), 'retention')).toHaveLength(3);
    expect(filterOperations(flattenOperations(doc), '   ')).toHaveLength(11);
  });

  it('reads request and response model names', () => {
    const write = flattenOperations(doc).find((o) => o.method === 'POST' && o.path === '/v1/memory/items')!;
    expect(requestSchemaName(write.op)).toBe('WriteIn');
    expect(responseSchemaNames(write.op)).toEqual(expect.arrayContaining([['201', 'MemoryItemOut']]));
    const health = flattenOperations(doc).find((o) => o.path === '/health/live')!;
    expect(requestSchemaName(health.op)).toBeNull();
  });

  it('names arrays, unions and plain types', () => {
    expect(schemaName({ type: 'array', items: { $ref: '#/components/schemas/Item' } })).toBe('Item[]');
    expect(schemaName({ anyOf: [{ type: 'string' }, { type: 'null' }] })).toBe('string | null');
    expect(schemaName({ type: 'integer' })).toBe('integer');
    expect(schemaName(undefined)).toBeNull();
  });
});
