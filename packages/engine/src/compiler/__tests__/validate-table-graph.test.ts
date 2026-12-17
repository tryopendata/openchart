import { describe, expect, it } from 'vitest';
import { compile } from '../index';
import { validateSpec } from '../validate';

/** Every reported error as its pointer and code, in report order. */
const diagnostics = (result: ReturnType<typeof validateSpec>) =>
  result.errors.map((error) => [error.path, error.code]);

describe('validateSpec', () => {
  describe('table specs', () => {
    it('accepts a valid table spec', () => {
      const result = validateSpec({
        type: 'table',
        data: [{ name: 'Alice', age: 30 }],
        columns: [{ key: 'name' }, { key: 'age' }],
      });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects table without data', () => {
      const result = validateSpec({
        type: 'table',
        columns: [{ key: 'name' }],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/data', 'INVALID_TYPE']]);
      expect(result.errors[0].code).toBe('INVALID_TYPE');
    });

    it('rejects table with empty data with EMPTY_DATA code', () => {
      const result = validateSpec({
        type: 'table',
        data: [],
        columns: [{ key: 'name' }],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/data', 'EMPTY_DATA']]);
      expect(result.errors[0].code).toBe('EMPTY_DATA');
      expect(result.errors[0].suggestion).toContain('Add at least one data row');
    });

    it('rejects table without columns with MISSING_FIELD code', () => {
      const result = validateSpec({
        type: 'table',
        data: [{ name: 'Alice' }],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/columns', 'MISSING_FIELD']]);
      expect(result.errors.some((e) => e.message.includes('"columns" array'))).toBe(true);
      expect(result.errors[0].code).toBe('MISSING_FIELD');
      expect(result.errors[0].suggestion).toContain('columns');
    });

    it('rejects table column referencing non-existent field with DATA_FIELD_MISSING', () => {
      const result = validateSpec({
        type: 'table',
        data: [{ name: 'Alice', age: 30 }],
        columns: [{ key: 'nonexistent' }],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/columns/0/key', 'DATA_FIELD_MISSING']]);
      const colError = result.errors.find((e) =>
        e.message.includes('"nonexistent" does not exist'),
      );
      expect(colError).toBeDefined();
      expect(colError!.code).toBe('DATA_FIELD_MISSING');
      expect(colError!.suggestion).toContain('name');
      expect(colError!.suggestion).toContain('age');
    });
  });

  describe('graph specs', () => {
    it('accepts a valid graph spec', () => {
      const result = validateSpec({
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
      });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects graph without nodes with MISSING_FIELD code', () => {
      const result = validateSpec({
        type: 'graph',
        edges: [],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/nodes', 'MISSING_FIELD']]);
      const nodeError = result.errors.find((e) => e.message.includes('"nodes"'));
      expect(nodeError).toBeDefined();
      expect(nodeError!.code).toBe('MISSING_FIELD');
      expect(nodeError!.suggestion).toContain('id');
    });

    it('rejects graph with empty nodes with EMPTY_DATA code', () => {
      const result = validateSpec({
        type: 'graph',
        nodes: [],
        edges: [],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/nodes', 'EMPTY_DATA']]);
      const emptyError = result.errors.find((e) => e.message.includes('non-empty'));
      expect(emptyError).toBeDefined();
      expect(emptyError!.code).toBe('EMPTY_DATA');
    });

    it('rejects graph without edges with MISSING_FIELD code', () => {
      const result = validateSpec({
        type: 'graph',
        nodes: [{ id: 'a' }],
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/edges', 'MISSING_FIELD']]);
      const edgeError = result.errors.find((e) => e.message.includes('"edges"'));
      expect(edgeError).toBeDefined();
      expect(edgeError!.code).toBe('MISSING_FIELD');
      expect(edgeError!.suggestion).toContain('edges');
    });

    it('rejects a seedNode that is neither a string nor an object', () => {
      const result = validateSpec({
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
        seedNode: 42,
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/seedNode', 'INVALID_TYPE']]);
      const seedError = result.errors.find((e) => e.path === '/seedNode');
      expect(seedError).toBeDefined();
      expect(seedError!.code).toBe('INVALID_TYPE');
    });

    it('rejects the seedNode object form without a non-empty string id', () => {
      const result = validateSpec({
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
        seedNode: { style: { radius: 10 } },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/seedNode/id', 'MISSING_FIELD']]);
      const seedError = result.errors.find((e) => e.path === '/seedNode/id');
      expect(seedError).toBeDefined();
      expect(seedError!.code).toBe('MISSING_FIELD');
    });

    it('accepts a seedNode id that matches no node (it warns at normalize time, never throws)', () => {
      const spec = {
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
        seedNode: 'ghost',
      };
      expect(validateSpec(spec).valid).toBe(true);
      expect(validateSpec(spec).errors).toEqual([]);
      expect(compile(spec).warnings).toEqual([
        'seedNode "ghost" does not match any node id; it will be ignored.',
      ]);
    });
  });
});
