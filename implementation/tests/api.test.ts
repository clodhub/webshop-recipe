// The shop API's fixtures against their own documents: each fixture (tests/fixtures/api/v1/<owner>/<operation>.<case>.json)
// is a request and its answer that must fit the operation of api/v1/<owner>-http.json, and every operation has one. The
// request of a refusal (a status of 400 or more) may break its schema: that is often why it is refused.
// Validates the part of JSON Schema the documents use, and fails on any other keyword, so nothing passes unchecked.
// Run: node --test tests/api.test.ts
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const documents = new URL('../api/v1/', import.meta.url);
const fixtures = new URL('./fixtures/api/v1/', import.meta.url);

type Schema = Record<string, any>;
type Document = { info: { title: string }; paths: Record<string, Record<string, Schema>>; components: { schemas: Record<string, Schema>; parameters?: Record<string, Schema> } };
type Fixture = { request: { method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; body?: unknown }; status: number; answer: unknown };
type Operation = { method: string; path: string; operation: Schema };

const KNOWN = new Set(['$ref', 'type', 'enum', 'properties', 'required', 'additionalProperties', 'items', 'oneOf', 'anyOf', 'discriminator', 'format', 'pattern',
  'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'description']);
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

const read = (url: URL) => JSON.parse(readFileSync(url, 'utf8'));

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

// The problems of a value against a schema of the document; none when it fits.
function problems(document: Document, schema: Schema, value: unknown, at: string): string[] {
  const unknown = Object.keys(schema).filter((key) => !KNOWN.has(key));
  if (unknown.length) return [`${at}: the schema uses ${unknown.join(', ')}, which this check does not read`];
  if (schema.$ref) {
    const name = String(schema.$ref).replace('#/components/schemas/', '');
    const target = document.components.schemas[name];
    return target ? problems(document, target, value, at) : [`${at}: no schema ${schema.$ref}`];
  }
  if (schema.anyOf) {
    const each = (schema.anyOf as Schema[]).map((option) => problems(document, option, value, at));
    return each.some((found) => found.length === 0) ? [] : [`${at}: fits none of anyOf (${each.map((found) => found[0]).join('; ')})`];
  }
  if (schema.oneOf) {
    const fitting = (schema.oneOf as Schema[]).filter((option) => problems(document, option, value, at).length === 0);
    if (fitting.length !== 1) return [`${at}: fits ${fitting.length} of oneOf, not exactly one`];
    const kind = (value as Record<string, unknown>)?.kind;
    const mapped = schema.discriminator?.mapping?.[String(kind)];
    return mapped && fitting[0].$ref !== mapped ? [`${at}: kind ${String(kind)} fits ${fitting[0].$ref}, not ${mapped}`] : [];
  }
  const types = [schema.type].flat().filter(Boolean) as string[];
  const actual = typeOf(value);
  if (types.length && !types.includes(actual) && !(actual === 'integer' && types.includes('number'))) return [`${at}: is ${actual}, not ${types.join(' or ')}`];
  if (value === null) return [];
  const out: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
  if (typeof value === 'string') {
    if (schema.format === 'date' && !DATE.test(value)) out.push(`${at}: ${value} is not a date`);
    if (schema.format === 'date-time' && (!INSTANT.test(value) || Number.isNaN(Date.parse(value)))) out.push(`${at}: ${value} is not an instant`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) out.push(`${at}: ${value} does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && [...value].length < schema.minLength) out.push(`${at}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) out.push(`${at}: longer than ${schema.maxLength}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${at}: ${value} is below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${at}: ${value} is above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${at}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, index) => out.push(...problems(document, schema.items, item, `${at}[${index}]`)));
  }
  if (actual === 'object') {
    const fields = value as Record<string, unknown>;
    const properties = (schema.properties ?? {}) as Record<string, Schema>;
    for (const name of schema.required ?? []) if (!(name in fields)) out.push(`${at}: ${name} is missing`);
    for (const [name, item] of Object.entries(fields)) {
      if (properties[name]) out.push(...problems(document, properties[name], item, `${at}.${name}`));
      else if (schema.additionalProperties === false) out.push(`${at}: ${name} is not a property`);
    }
  }
  return out;
}

const owners = readdirSync(documents).filter((name) => name.endsWith('-http.json')).map((name) => name.slice(0, -'-http.json'.length)).sort();

function operationsOf(document: Document): Map<string, Operation> {
  const out = new Map<string, Operation>();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(item)) out.set(operation.operationId, { method: method.toUpperCase(), path, operation });
  }
  return out;
}

function parameter(document: Document, entry: Schema): Schema {
  return entry.$ref ? (document.components.parameters ?? {})[String(entry.$ref).replace('#/components/parameters/', '')] : entry;
}

// A query value as its schema reads it.
function queryValue(schema: Schema, text: string): unknown {
  const type = [schema.type].flat()[0];
  if (type === 'integer') return /^-?\d+$/.test(text) ? Number(text) : text;
  if (type === 'boolean') return text === 'true' ? true : text === 'false' ? false : text;
  return text;
}

function checkFixture(document: Document, operation: Operation, fixture: Fixture, name: string): string[] {
  const out: string[] = [];
  const { request } = fixture;
  if (request.method !== operation.method) out.push(`${name}: ${request.method}, not ${operation.method}`);
  const template = new RegExp(`^${operation.path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{\w+\\?\}|\{\w+\}/g, '[^/]+')}$`);
  if (!template.test(request.path)) out.push(`${name}: ${request.path} is not ${operation.path}`);
  const declared = new Map<string, Schema>();
  for (const entry of operation.operation.parameters ?? []) {
    const found = parameter(document, entry);
    if (found.in === 'query') declared.set(found.name, found);
  }
  const refusal = fixture.status >= 400;
  for (const [key, text] of Object.entries(request.query ?? {})) {
    const found = declared.get(key);
    if (!found) out.push(`${name}: query ${key} is not a parameter`);
    else if (!refusal) out.push(...problems(document, found.schema, queryValue(found.schema, text), `${name} query ${key}`));
  }
  for (const found of declared.values()) {
    if (found.required && !(found.name in (request.query ?? {})) && !refusal) out.push(`${name}: query ${found.name} is required`);
  }
  if (request.headers?.Authorization && !operation.operation.security) out.push(`${name}: a bearer token for an operation without security`);
  const body = operation.operation.requestBody?.content?.['application/json']?.schema;
  if (request.body !== undefined) {
    if (!body) out.push(`${name}: a body for an operation that takes none`);
    else if (!refusal) out.push(...problems(document, body, request.body, `${name} body`));
  } else if (body && operation.operation.requestBody?.required) {
    out.push(`${name}: no body for an operation that takes one`);
  }
  const response = operation.operation.responses?.[String(fixture.status)];
  if (!response) return [...out, `${name}: status ${fixture.status} is not a response of ${operation.operation.operationId}`];
  const [media, content] = Object.entries((response.content ?? {}) as Record<string, Schema>)[0] ?? [];
  if (!media) {
    if (fixture.answer !== null) out.push(`${name}: an answer for a status that has none`);
  } else if (media === 'application/json') {
    out.push(...problems(document, content.schema, fixture.answer, `${name} answer`));
    if (fixture.status >= 400) {
      const code = (fixture.answer as { error?: { code?: string } })?.error?.code;
      if (!(response['x-codes'] ?? []).includes(code)) out.push(`${name}: ${String(code)} is not a code of status ${fixture.status}`);
    }
  } else if (typeof fixture.answer !== 'string') {
    out.push(`${name}: a ${media} answer is text`);
  } else if (media === 'text/calendar' && !fixture.answer.startsWith('BEGIN:VCALENDAR\r\n')) {
    out.push(`${name}: not an iCalendar file`);
  }
  return out;
}

test('there is a document for every owner of fixtures, and fixtures for every document', () => {
  assert.ok(owners.length > 0, 'no documents');
  const folders = existsSync(fixtures) ? readdirSync(fixtures).filter((name) => !name.startsWith('.')).sort() : [];
  assert.deepEqual(folders, owners);
});

for (const owner of owners) {
  test(`the fixtures of ${owner} fit ${owner}-http.json, and every operation has one`, () => {
    const document = read(new URL(`${owner}-http.json`, documents)) as Document;
    const operations = operationsOf(document);
    const folder = new URL(`${owner}/`, fixtures);
    const names = readdirSync(folder).filter((name) => name.endsWith('.json')).sort();
    const covered = new Set<string>();
    const found: string[] = [];
    for (const name of names) {
      const operationId = name.split('.')[0];
      const operation = operations.get(operationId);
      if (!operation) {
        found.push(`${owner}/${name}: no operation ${operationId}`);
        continue;
      }
      covered.add(operationId);
      found.push(...checkFixture(document, operation, read(new URL(name, folder)) as Fixture, `${owner}/${name}`));
    }
    for (const id of operations.keys()) if (!covered.has(id)) found.push(`${owner}: no fixture for ${id}`);
    assert.deepEqual(found, []);
  });
}

test('the check itself refuses what does not fit', () => {
  const document = read(new URL('reservations-http.json', documents)) as Document;
  const money = { $ref: '#/components/schemas/Money' };
  assert.deepEqual(problems(document, money, { amount: 100, currency: 'EUR', text: '€1' }, 'money'), []);
  assert.ok(problems(document, money, { amount: 1.5, currency: 'EUR', text: '€1' }, 'money').length > 0, 'a fraction is not an integer');
  assert.ok(problems(document, money, { amount: 100, currency: 'eur', text: '€1' }, 'money').length > 0, 'the pattern');
  assert.ok(problems(document, money, { amount: 100, currency: 'EUR', text: '€1', extra: true }, 'money').length > 0, 'additionalProperties');
  assert.ok(problems(document, money, { amount: 100, currency: 'EUR' }, 'money').length > 0, 'required');
  const payment = { $ref: '#/components/schemas/Payment' };
  assert.deepEqual(problems(document, payment, { kind: 'simulated', id: 'cs_sim_1' }, 'payment'), []);
  assert.ok(problems(document, payment, { kind: 'cash', id: 'x' }, 'payment').length > 0, 'an unknown kind');
  assert.ok(problems(document, { type: 'string', format: 'date' }, '2026-02-30x', 'date').length > 0, 'a date');
  assert.ok(problems(document, { type: 'string', const: 'x' }, 'x', 'const').length > 0, 'an unread keyword fails');
});
