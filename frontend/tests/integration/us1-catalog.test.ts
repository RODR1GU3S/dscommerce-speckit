/**
 * T012 authorship only, I / US1.1–8. No providers, discovery, execution or RED/GREEN.
 * Sources: 006 catalogue, 002 detail and 010 consumption/behavior/validation matrix.
 * Expected future exports (T015), with no declaration shim or local implementation:
 *   createProducts(http).list({ name?, page?, size? }, { signal? }?)
 *     -> { kind: 'page', page: { content, page, size, totalElements, totalPages } } | { kind: 'failure' }
 *   createProducts(http).detail(canonicalId, { signal? }?)
 *     -> { kind: 'product', product } | { kind: 'not-found' } | { kind: 'failure' }
 *   product: id text, original name/image, price { lexeme, cents: bigint|null, eligible };
 *   detail adds description/categories. Long totals are text; bounded page fields numbers.
 * Read-generation protocol is specified in unit/us1-catalog.test.ts.
 * Missing imports are preparation-blocked at a future diagnostic, never functional RED.
 */
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProducts } from '../../src/api/products';
import { createReadGeneration } from '../../src/domain/readGeneration';
import { createHttpClient } from '../../src/api/http';
import type { FetchPort, HttpClient } from '../../src/api/http';
import { exact } from '../../src/domain/exact';

const ORIGIN = 'http://127.0.0.1:5173';
const contexts = [['root', ''], ['api', '/api']] as const;
const IMAGE = 'https://images.invalid/known.png';
const A = '{"id":105,"name":"Fone A","image":"https://images.invalid/a.png","price":10.00}';
const B = '{"id":103,"name":"Fone B","image":"https://images.invalid/b.png","price":12.50}';
const C = '{"id":104,"name":"Fone C","image":"https://images.invalid/c.png","price":0.29}';
const D = '{"id":102,"name":"Fone D","image":"https://images.invalid/d.png","price":1.23}';
const E = '{"id":101,"name":"Fone E","image":"https://images.invalid/e.png","price":2e1}';

// These pack literal fixture fields; no search, sorting, conversion or SUT rules here.
function wireProduct(id: string, name: string, price: string, detail = false): string {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"image":' + JSON.stringify(IMAGE) +
    ',"price":' + price + (detail ? ',"description":"Descrição conhecida.","categories":["Computers","Electronics"]' : '') + '}';
}
function wirePage(content: readonly string[], page: number, size: number, total: string, pages: number): string {
  return '{"content":[' + content.join(',') + '],"page":' + page + ',"size":' + size +
    ',"totalElements":' + total + ',"totalPages":' + pages + '}';
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
interface ResponseFixture {
  readonly path: string;
  readonly selection?: { readonly name?: string; readonly page?: number; readonly size?: number };
  readonly status?: number;
  readonly contentType?: string;
  readonly text: string;
  readonly networkFails?: boolean;
  readonly bodyFails?: boolean;
  readonly gate?: ReturnType<typeof deferred>;
  readonly signal?: AbortSignal;
}
interface PageView {
  readonly content: readonly ProductView[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: string;
  readonly totalPages: number;
}
interface ProductView {
  readonly id: string;
  readonly name: string;
  readonly image: string;
  readonly price: { readonly lexeme: string; readonly cents: bigint | null; readonly eligible: boolean };
  readonly description?: string;
  readonly categories?: readonly string[];
}

let storageWrites = 0;
let checks: (() => void)[] = [];
const receivedCart = Object.freeze({
  cartId: 'received-fixture', ownerSub: '9007199254740993', revision: 7,
  lines: Object.freeze([Object.freeze({ productId: '9223372036854775807', quantity: 2 })]),
});
const receivedCartText = JSON.stringify(receivedCart);

beforeEach(() => {
  storageWrites = 0;
  checks = [];
  // Read-only ambient state fixture, not a proposed T028 envelope/key or storage provider.
  const forbiddenWrite = () => { storageWrites++; throw new Error('F1_UNEXPECTED_STORAGE_WRITE'); };
  const storage = Object.freeze({ length: 1, key: () => 'f1-received-state',
    getItem: () => receivedCartText, setItem: forbiddenWrite, removeItem: forbiddenWrite, clear: forbiddenWrite });
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => {
  try {
    for (const check of checks) check();
    expect(storageWrites).toBe(0);
    expect(receivedCart).toEqual({ cartId: 'received-fixture', ownerSub: '9007199254740993', revision: 7,
      lines: [{ productId: '9223372036854775807', quantity: 2 }] });
    expect(globalThis.sessionStorage.getItem('f1-received-state') === receivedCartText).toBe(true);
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});

function controlled(context: string, fixtures: readonly ResponseFixture[]) {
  const marker = randomUUID(); // In memory only; failures/assertions never print the operand.
  const calls: { safe: boolean; matches: boolean }[] = [];
  let textReads = 0;
  let nativeJsonReads = 0;
  const fetch: FetchPort = async (url, init) => {
    const fixture = fixtures[calls.length];
    const target = new URL(url);
    const headers = new Headers(init.headers);
    const params = target.searchParams;
    const selection = fixture?.selection;
    const queryKeys = [...params.keys()];
    const noExtraQuery = queryKeys.every((key) => ['name', 'page', 'size'].includes(key)) && new Set(queryKeys).size === queryKeys.length;
    const queryMatches = selection === undefined ? queryKeys.length === 0 : noExtraQuery &&
      (params.get('name') ?? '') === (selection.name ?? '') &&
      (params.get('page') ?? '0') === String(selection.page ?? 0) &&
      (params.get('size') ?? '12') === String(selection.size ?? 12);
    calls.push({
      safe: init.method === 'GET' && init.body === undefined && init.credentials === 'omit' && init.redirect === 'error' &&
        !headers.has('Authorization') && !headers.has('Cookie') && !headers.has('Idempotency-Key'),
      matches: fixture !== undefined && target.origin === ORIGIN && target.pathname === context + fixture.path &&
        queryMatches && (init.signal ?? undefined) === fixture.signal,
    });
    if (!fixture) throw new Error('F1_UNEXPECTED_REQUEST');
    // Gates intentionally ignore AbortSignal: correctness cannot depend on effective abort.
    if (fixture.gate) await fixture.gate.promise;
    if (fixture.networkFails) throw new Error(marker);
    return {
      status: fixture.status ?? 200, redirected: false,
      headers: new Headers({ 'Content-Type': fixture.contentType ?? 'application/json; charset=utf-8' }),
      async text() { textReads++; if (fixture.bodyFails) throw new Error(marker); return fixture.text; },
      async json() { nativeJsonReads++; throw new Error('F1_NATIVE_JSON_FORBIDDEN'); },
    };
  };
  const created = createHttpClient({ origin: ORIGIN, context, fetch, codec: exact });
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error('F1_HTTP_CONFIGURATION');
  const http: HttpClient = created.client;
  const products = createProducts(http);
  checks.push(() => {
    expect(calls.length).toBe(fixtures.length);
    expect(calls.every((call) => call.safe && call.matches)).toBe(true);
    expect(nativeJsonReads).toBe(0);
  });
  return { products, calls, marker, textReads: () => textReads };
}

/** No original exception reaches a reporter, even if a future adapter propagates one. */
async function observed<T>(operation: Promise<T>): Promise<T> {
  try { return await operation; } catch { throw new Error('F1_PRODUCT_OPERATION_THROWN'); }
}
function pageOf(result: { readonly kind: string }): PageView {
  expect(result.kind === 'page').toBe(true);
  if (result.kind !== 'page' || !('page' in result)) throw new Error('F1_EXPECTED_PAGE');
  return result.page as PageView;
}
function productOf(result: { readonly kind: string }): ProductView {
  expect(result.kind === 'product').toBe(true);
  if (result.kind !== 'product' || !('product' in result)) throw new Error('F1_EXPECTED_PRODUCT');
  return result.product as ProductView;
}
function failure(result: { readonly kind: string }, marker: string): void {
  expect(result.kind === 'failure').toBe(true);
  expect(Object.keys(result).join(',') === 'kind').toBe(true);
  expect(!('page' in result) && !('product' in result)).toBe(true);
  expect(!JSON.stringify(result).includes(marker)).toBe(true);
}

describe.each(contexts)('F1-I %s context', (_label, context) => {
  it('US1.1 C01 reads the public default page with twelve known products and no writes', async () => {
    const raw = [
      wireProduct('1', 'Produto 01', '10.00'), wireProduct('2', 'Produto 02', '10.00'),
      wireProduct('3', 'Produto 03', '10.00'), wireProduct('4', 'Produto 04', '10.00'),
      wireProduct('5', 'Produto 05', '10.00'), wireProduct('6', 'Produto 06', '10.00'),
      wireProduct('7', 'Produto 07', '10.00'), wireProduct('8', 'Produto 08', '10.00'),
      wireProduct('9', 'Produto 09', '10.00'), wireProduct('10', 'Produto 10', '10.00'),
      wireProduct('11', 'Produto 11', '10.00'), wireProduct('12', 'Produto 12', '10.00'),
    ];
    const f = controlled(context, [{ path: '/products', selection: {}, text: wirePage(raw, 0, 12, '13', 2) }]);
    const selection = Object.freeze({});
    const page = pageOf(await observed(f.products.list(selection)));
    expect([page.page, page.size, page.totalElements, page.totalPages]).toEqual([0, 12, '13', 2]);
    expect(page.content.map((item) => item.id)).toEqual(['1','2','3','4','5','6','7','8','9','10','11','12']);
    expect(page.content.map((item) => item.name)).toEqual(['Produto 01','Produto 02','Produto 03','Produto 04','Produto 05','Produto 06','Produto 07','Produto 08','Produto 09','Produto 10','Produto 11','Produto 12']);
    expect(page.content.every((item) => item.image === IMAGE && item.price.lexeme === '10.00' && item.price.cents === 1000n && item.price.eligible)).toBe(true);
    expect(selection).toEqual({});
    expect(f.textReads()).toBe(1);
  });

  it('US1.2 C02 preserves the backend order and five matches across pages 2/2/1', async () => {
    const f = controlled(context, [
      { path: '/products', selection: { name: 'Fone', page: 0, size: 2 }, text: wirePage([A, B], 0, 2, '5', 3) },
      { path: '/products', selection: { name: 'Fone', page: 1, size: 2 }, text: wirePage([C, D], 1, 2, '5', 3) },
      { path: '/products', selection: { name: 'Fone', page: 2, size: 2 }, text: wirePage([E], 2, 2, '5', 3) },
    ]);
    const p0 = pageOf(await observed(f.products.list({ name: 'Fone', page: 0, size: 2 })));
    const p1 = pageOf(await observed(f.products.list({ name: 'Fone', page: 1, size: 2 })));
    const p2 = pageOf(await observed(f.products.list({ name: 'Fone', page: 2, size: 2 })));
    expect([p0.content.map((item) => item.id), p1.content.map((item) => item.id), p2.content.map((item) => item.id)]).toEqual([['105','103'],['104','102'],['101']]);
    expect([p0.page, p1.page, p2.page]).toEqual([0, 1, 2]);
    expect([p0, p1, p2].every((page) => page.size === 2 && page.totalElements === '5' && page.totalPages === 3)).toBe(true);
    expect([p0, p1, p2].flatMap((page) => page.content.map((item) => item.name))).toEqual(['Fone A','Fone B','Fone C','Fone D','Fone E']);
    expect([p0, p1, p2].flatMap((page) => page.content.map((item) => item.price.lexeme))).toEqual(['10.00','12.50','0.29','1.23','2e1']);
    expect([p0, p1, p2].flatMap((page) => page.content.map((item) => item.price.cents))).toEqual([1000n,1250n,29n,123n,2000n]);
    expect(p0.content[0]).toEqual({ id: '105', name: 'Fone A', image: 'https://images.invalid/a.png', price: { lexeme: '10.00', cents: 1000n, eligible: true } });
    expect(p1.content[0]?.price).toEqual({ lexeme: '0.29', cents: 29n, eligible: true });
    expect(p2.content[0]?.price).toEqual({ lexeme: '2e1', cents: 2000n, eligible: true });
  });

  it('US1.2 C08 preserves a Long total above the native safe integer boundary', async () => {
    // Numeric capacity vector, separate from the finite five-product dataset.
    // The adapter preserves exposed totals; it must not recompute/clamp them.
    const f = controlled(context, [{ path: '/products', selection: { page: 2147483647, size: 1 },
      text: wirePage([], 2147483647, 1, '9007199254740993', 2147483647) }]);
    expect(pageOf(await observed(f.products.list({ page: 2147483647, size: 1 })))).toEqual({
      content: [], page: 2147483647, size: 1, totalElements: '9007199254740993', totalPages: 2147483647,
    });
  });

  it.each([
    ['L01', 'CAFÉ', 'Café'], ['L02', ' \u00a0CAFÉ\u2003 ', 'Café'],
    ['L03', '%', 'Café 10%'], ['L04', '_', 'Kit_Áudio'], ['L05', 'a/b', 'a/b'],
    ['L06', 'kit  áudio', 'kit  áudio'], ['L07', 'Caf%C3%A9', 'Caf%C3%A9'],
    ['L08', '+', 'Café+'], ['L09', '', 'Produto sem filtro'], ['L10', '   ', 'Produto sem filtro'],
  ] as const)('US1.3 %s forwards literal text once and preserves the contracted server response', async (_id, name, returnedName) => {
    const f = controlled(context, [{ path: '/products', selection: { name, page: 0, size: 2 }, text: wirePage([wireProduct('9', returnedName, '10.00')], 0, 2, '1', 1) }]);
    const selection = Object.freeze({ name, page: 0, size: 2 });
    const page = pageOf(await observed(f.products.list(selection)));
    expect(page.content.map((item) => item.name)).toEqual([returnedName]);
    expect(selection.name === name && selection.page === 0 && selection.size === 2).toBe(true);
    // The fixture has no filtering algorithm; Java matching semantics require R/J.
  });

  it('US1.3 L11 does not remove accents or replace a successful literal no-match result', async () => {
    const f = controlled(context, [{ path: '/products', selection: { name: 'Cafe' }, text: wirePage([], 0, 12, '0', 0) }]);
    expect(pageOf(await observed(f.products.list({ name: 'Cafe' })))).toEqual({ content: [], page: 0, size: 12, totalElements: '0', totalPages: 0 });
  });

  it('US1.4 C03 distinguishes an empty successful catalogue from a failure', async () => {
    const f = controlled(context, [{ path: '/products', selection: {}, text: wirePage([], 0, 12, '0', 0) }]);
    expect(pageOf(await observed(f.products.list({})))).toEqual({ content: [], page: 0, size: 12, totalElements: '0', totalPages: 0 });
  });

  it('US1.4 C04 preserves totals and requested page beyond the known set', async () => {
    const f = controlled(context, [{ path: '/products', selection: { name: 'Fone', page: 3, size: 2 }, text: wirePage([], 3, 2, '5', 3) }]);
    expect(pageOf(await observed(f.products.list({ name: 'Fone', page: 3, size: 2 })))).toEqual({ content: [], page: 3, size: 2, totalElements: '5', totalPages: 3 });
  });

  it('US1.5 C05 reads a Long detail outside the current page without carrying its filter', async () => {
    const f = controlled(context, [
      { path: '/products', selection: { name: 'Fone', size: 2 }, text: wirePage([A, B], 0, 2, '5', 3) },
      { path: '/products/9223372036854775807', text: wireProduct('9223372036854775807', 'Notebook Gamer', '4599.90', true) },
    ]);
    const page = pageOf(await observed(f.products.list({ name: 'Fone', size: 2 })));
    const before = Object.freeze(page.content);
    const product = productOf(await observed(f.products.detail('9223372036854775807')));
    expect(product).toEqual({ id: '9223372036854775807', name: 'Notebook Gamer', image: IMAGE,
      description: 'Descrição conhecida.', categories: ['Computers', 'Electronics'],
      price: { lexeme: '4599.90', cents: 459990n, eligible: true } });
    expect(before.map((item) => item.id)).toEqual(['105','103']);
    expect(f.calls.length).toBe(2); // No catalogue lookup, image fetch, login or order request.
  });

  it('US1.6 C06 recognizes a usable contractual detail 404', async () => {
    const f = controlled(context, [{ path: '/products/999', status: 404,
      text: '{"status":404,"error":"Not Found","message":"Product not found","path":"' + context + '/products/999"}' }]);
    const result = await observed(f.products.detail('999'));
    expect(result.kind === 'not-found' && Object.keys(result).length === 1).toBe(true);
  });

  it.each([
    ['E01', 'network'], ['E02', 'html'], ['E03', 'json'], ['E04', 'server'],
    ['E05', 'wrong-path'], ['E06', 'wrong-status'], ['E07', 'unknown-category'], ['E08', 'body'],
  ] as const)('US1.6 %s treats an unusable detail response as failure, never missing or zero price', async (_id, variant) => {
    const path = context + '/products/999';
    const text = variant === 'html' ? '<html>neutral</html>' : variant === 'json' ? '{"id":' :
      variant === 'server' ? '{"status":500,"error":"Internal Server Error","message":"Neutral failure","path":"' + path + '"}' :
      '{"status":' + (variant === 'wrong-status' ? '400' : '404') + ',"error":"' +
      (variant === 'unknown-category' ? 'Unknown' : 'Not Found') + '","message":"Product not found","path":"' +
      (variant === 'wrong-path' ? (context === '' ? '/api/products/999' : '/products/999') : path) + '"}';
    const f = controlled(context, [{ path: '/products/999', text, status: variant === 'server' ? 500 : variant === 'html' || variant === 'json' ? 200 : 404,
      contentType: variant === 'html' ? 'text/html' : 'application/json', networkFails: variant === 'network', bodyFails: variant === 'body' }]);
    failure(await observed(f.products.detail('999')), f.marker);
  });

  it.each([
    ['F01', 'network'], ['F02', 'html'], ['F03', 'json'], ['F04', '404'], ['F05', '500'],
  ] as const)('US1.6 %s never turns a catalogue read failure into an empty page', async (_id, variant) => {
    const f = controlled(context, [{ path: '/products', selection: {}, networkFails: variant === 'network',
      status: variant === '404' ? 404 : variant === '500' ? 500 : 200,
      contentType: variant === 'html' ? 'text/html' : 'application/json',
      text: variant === 'html' ? '<html>neutral</html>' : variant === 'json' ? '{"content":' : '{"status":500,"error":"Internal Server Error","message":"Neutral failure","path":"' + context + '/products"}' }]);
    failure(await observed(f.products.list({})), f.marker);
  });

  it('US1.6 C07 repeats only a deliberate GET and preserves received state', async () => {
    const f = controlled(context, [
      { path: '/products/105', networkFails: true, text: '' },
      { path: '/products/105', text: wireProduct('105', 'Fone A', '10.00', true) },
    ]);
    failure(await observed(f.products.detail('105')), f.marker);
    expect(f.calls.length).toBe(1);
    const product = productOf(await observed(f.products.detail('105')));
    expect(product.id).toBe('105');
    expect(f.calls.length).toBe(2);
  });

  it.each([
    ['S01', '{"content":[],"page":0,"size":12,"totalElements":0}'],
    ['S02', '{"content":[{"id":105,"id":105,"name":"A","image":"x","price":10}],"page":0,"size":12,"totalElements":1,"totalPages":1}'],
    ['S03', '{"content":[],"page":0,"size":12,"totalElements":"0","totalPages":0}'],
    ['S04', '{"content":[],"page":0,"size":12,"totalElements":-1,"totalPages":0}'],
    ['S05', '{"content":[],"page":0,"size":51,"totalElements":0,"totalPages":0}'],
    ['S06', '{"content":[{"id":"105","name":"A","image":"x","price":10}],"page":0,"size":12,"totalElements":1,"totalPages":1}'],
    ['S07', '{"content":[{"id":105,"name":"A","image":"x","price":"10.00"}],"page":0,"size":12,"totalElements":1,"totalPages":1}'],
  ] as const)('US1.6 %s rejects malformed catalogue DTOs without a partial success', async (_id, text) => {
    const f = controlled(context, [{ path: '/products', selection: {}, text }]);
    failure(await observed(f.products.list({})), f.marker);
  });

  it.each([
    ['D01', '{"id":105,"name":"A","image":"x","price":10,"categories":[]}'],
    ['D02', '{"id":106,"name":"A","description":"D","image":"x","price":10,"categories":[]}'],
    ['D03', '{"id":105,"name":"A","description":"D","image":"x","price":10,"categories":["One","One"]}'],
    ['D04', '{"id":105,"name":"A","description":"D","image":"x","price":"0","categories":[]}'],
  ] as const)('US1.5 US1.6 %s rejects unusable detail DTOs rather than repairing them', async (_id, text) => {
    const f = controlled(context, [{ path: '/products/105', text }]);
    failure(await observed(f.products.detail('105')), f.marker);
  });

  it('US1.7 G10 ignores a late filter result after B has settled', async () => {
    const a = deferred();
    const b = deferred();
    const f = controlled(context, [
      { path: '/products', selection: { name: 'A' }, text: wirePage([A], 0, 12, '1', 1), gate: a },
      { path: '/products', selection: { name: 'B' }, text: wirePage([B], 0, 12, '1', 1), gate: b },
    ]);
    const reads = createReadGeneration<string, Awaited<ReturnType<typeof f.products.list>>>();
    const ga = reads.begin('A'); const pa = observed(f.products.list({ name: 'A' }));
    const gb = reads.begin('B'); const pb = observed(f.products.list({ name: 'B' }));
    b.resolve(); reads.complete(gb, await pb);
    a.resolve(); reads.complete(ga, await pa);
    expect(reads.snapshot()).toMatchObject({ kind: 'settled', selection: 'B', value: { kind: 'page', page: { content: [{ id: '103' }] } } });
  });

  it('US1.7 G11 ignores an old page result while the new page remains loading', async () => {
    const a = deferred(); const b = deferred();
    const f = controlled(context, [
      { path: '/products', selection: { page: 0, size: 2 }, text: wirePage([A, B], 0, 2, '5', 3), gate: a },
      { path: '/products', selection: { page: 1, size: 2 }, text: wirePage([C, D], 1, 2, '5', 3), gate: b },
    ]);
    const reads = createReadGeneration<number, Awaited<ReturnType<typeof f.products.list>>>();
    const ga = reads.begin(0); const pa = observed(f.products.list({ page: 0, size: 2 }));
    const gb = reads.begin(1); const pb = observed(f.products.list({ page: 1, size: 2 }));
    a.resolve(); reads.complete(ga, await pa);
    expect(reads.snapshot()).toEqual({ kind: 'loading', selection: 1 });
    b.resolve(); reads.complete(gb, await pb);
    expect(reads.snapshot()).toMatchObject({ kind: 'settled', selection: 1, value: { kind: 'page', page: { content: [{ id: '104' }, { id: '102' }] } } });
  });

  it('US1.7 G12 ignores an old detail even when abort is ineffective', async () => {
    const a = deferred(); const b = deferred(); const controller = new AbortController();
    const f = controlled(context, [
      { path: '/products/105', text: wireProduct('105', 'A', '10.00', true), gate: a, signal: controller.signal },
      { path: '/products/103', text: wireProduct('103', 'B', '12.50', true), gate: b },
    ]);
    const reads = createReadGeneration<string, Awaited<ReturnType<typeof f.products.detail>>>();
    const ga = reads.begin('105'); const pa = observed(f.products.detail('105', { signal: controller.signal }));
    const gb = reads.begin('103'); const pb = observed(f.products.detail('103'));
    controller.abort();
    b.resolve(); reads.complete(gb, await pb);
    a.resolve(); reads.complete(ga, await pa);
    expect(reads.snapshot()).toMatchObject({ kind: 'settled', selection: '103', value: { kind: 'product', product: { id: '103', name: 'B' } } });
  });

  it('US1.7 G13 cannot replace a newer success with an older failure', async () => {
    const a = deferred(); const b = deferred();
    const f = controlled(context, [
      { path: '/products/105', text: '', networkFails: true, gate: a },
      { path: '/products/103', text: wireProduct('103', 'B', '10.00', true), gate: b },
    ]);
    const reads = createReadGeneration<string, Awaited<ReturnType<typeof f.products.detail>>>();
    const ga = reads.begin('105'); const pa = observed(f.products.detail('105'));
    const gb = reads.begin('103'); const pb = observed(f.products.detail('103'));
    b.resolve(); reads.complete(gb, await pb);
    a.resolve(); reads.complete(ga, await pa);
    expect(reads.snapshot()).toMatchObject({ kind: 'settled', selection: '103', value: { kind: 'product', product: { id: '103' } } });
  });

  it('US1.7 G14 catalogue and detail results do not invalidate one another', async () => {
    const a = deferred(); const b = deferred();
    const f = controlled(context, [
      { path: '/products', selection: {}, text: wirePage([A], 0, 12, '1', 1), gate: a },
      { path: '/products/103', text: wireProduct('103', 'B', '10.00', true), gate: b },
    ]);
    const list = createReadGeneration<string, Awaited<ReturnType<typeof f.products.list>>>();
    const detail = createReadGeneration<string, Awaited<ReturnType<typeof f.products.detail>>>();
    const ga = list.begin('catalogue'); const pa = observed(f.products.list({}));
    const gb = detail.begin('103'); const pb = observed(f.products.detail('103'));
    b.resolve(); detail.complete(gb, await pb);
    a.resolve(); list.complete(ga, await pa);
    expect(list.snapshot()).toMatchObject({ kind: 'settled', selection: 'catalogue', value: { kind: 'page', page: { content: [{ id: '105' }] } } });
    expect(detail.snapshot()).toMatchObject({ kind: 'settled', selection: '103', value: { kind: 'product', product: { id: '103' } } });
  });

  it.each([
    ['V01', '0', 0n, false], ['V02', '1.2300', 123n, true],
    ['V03', '0.001', null, false], ['V04', '1e17', 10000000000000000000n, false],
  ] as const)('US1.8 %s keeps an observable legacy price without regularization or invented cents', async (_id, lexeme, cents, eligible) => {
    const text = '{"id":9007199254740993,"name":"  Legado  ","description":"D","image":' + JSON.stringify(IMAGE) + ',"price":' + lexeme + ',"categories":[]}';
    const f = controlled(context, [{ path: '/products/9007199254740993', text }]);
    const product = productOf(await observed(f.products.detail('9007199254740993')));
    expect(product).toEqual({ id: '9007199254740993', name: '  Legado  ', description: 'D', image: IMAGE,
      price: { lexeme, cents, eligible }, categories: [] });
  });
});
