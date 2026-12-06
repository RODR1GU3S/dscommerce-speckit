/**
 * T018 authorship only: I / US2.3, US2.7–9 (the U/I cells of the matrix).
 * No providers, discovery, execution, browser tests or RED/GREEN in this task.
 * Reuse C1 exact/http/products; never mock the future domain modules.
 * Future T021 cart command protocol is documented in unit/us2-cart.test.ts.
 * Future T022 exports:
 *   createPreview(products: ProductsClient) -> { refresh(cart), snapshot(cart), invalidate() }
 *   refresh(cart): Promise<void> reads every selected ID through ProductsClient.detail.
 *   snapshot(cart): { cartId, cartRevision, state, ready, lines, total }
 * States: UNCHECKED, REFRESHING, CURRENT, STALE, BLOCKED. ready is only readiness
 * of the current nonempty preview, never authentication or permission to POST.
 * Line fields: productId/name/quantity/price/condition/subtotal, as in the U contract.
 * READ_FAILED => STALE; known missing/invalid price or monetary overflow => BLOCKED;
 * valid complete current generation => CURRENT. Failed totals/subtotals are null,
 * empty total is zero. Composition revision never changes on observation refresh.
 * snapshot of another composition cannot report the old observation as current.
 * Tickets are document/controller-local; obsolete or invalidated results cannot publish.
 * No order/login/session provider is introduced. Missing cart/preview imports at
 * T020 are preparation-blocked, never functional RED. Java proof belongs to R/J.
 */
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCart, commandCart } from '../../src/domain/cart';
import { createPreview } from '../../src/domain/preview';
import { createProducts } from '../../src/api/products';
import { createHttpClient } from '../../src/api/http';
import { exact } from '../../src/domain/exact';
import type { CatalogProduct, ProductPrice } from '../../src/api/products';
import type { FetchPort } from '../../src/api/http';
import type { AccountId, CanonicalId, Quantity } from '../../src/domain/types';

interface CartState {
  readonly cartId: string;
  readonly revision: number;
  readonly ownerSub: AccountId | null;
  readonly lines: readonly { readonly productId: CanonicalId; readonly name: string;
    readonly quantity: Quantity; readonly price: ProductPrice }[];
}
interface CommandResult { readonly ok: boolean; readonly cart: CartState; readonly error?: string }
const contexts = [['root', ''], ['api', '/api']] as const;
const ORIGIN = 'http://127.0.0.1:5173';
const ID_A = '9007199254740993';
const ID_B = '9223372036854775807';
const IMAGE = 'https://images.invalid/known.png';
function known(id: string, name: string, lexeme: string, cents: bigint): CatalogProduct {
  const parsed = exact.parseId(id);
  if (!parsed.ok) throw new Error('F2_I_FIXTURE_ID');
  return Object.freeze({ id: parsed.value, name, image: IMAGE,
    price: Object.freeze({ lexeme, cents, eligible: true }) });
}
const A = known(ID_A, 'Produto A', '10.00', 1000n);
const B = known(ID_B, 'Produto B', '7.50', 750n);
// Literal wire fixtures only: no quantity/eligibility/price reference implementation.
function wire(id: string, name: string, price: string): string {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"description":"Descrição conhecida.","image":' +
    JSON.stringify(IMAGE) + ',"price":' + price + ',"categories":[]}';
}
function missing(context: string, id: string): string {
  return '{"status":404,"error":"Not Found","message":"Product not found","path":"' + context + '/products/' + id + '"}';
}
function applied(result: CommandResult): CartState {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F2_I_EXPECTED_ACCEPTED_COMMAND');
  return result.cart;
}
function add(cart: CartState, product: CatalogProduct, quantity: string): CartState {
  return applied(commandCart(cart, { kind: 'add', product, quantity }));
}
function pair(): CartState { return add(add(createCart('f2-integration'), A, '2'), B, '3'); }
function frozen(cart: CartState): CartState {
  for (const line of cart.lines) { Object.freeze(line.price); Object.freeze(line); }
  Object.freeze(cart.lines);
  return Object.freeze(cart);
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
interface Fixture {
  readonly id: string;
  readonly body: string;
  readonly status?: number;
  readonly contentType?: string;
  readonly networkFails?: boolean;
  readonly bodyFails?: boolean;
  readonly redirected?: boolean;
  readonly gate?: ReturnType<typeof deferred>;
}
let checks: (() => void)[] = [];
let storageWrites = 0;
beforeEach(() => {
  checks = [];
  storageWrites = 0;
  const forbidden = () => { storageWrites++; throw new Error('F2_I_UNEXPECTED_STORAGE_WRITE'); };
  // Ambient guard only, not a session provider/schema or a T028 implementation.
  const storage = Object.freeze({ length: 0, key: () => null, getItem: () => null,
    setItem: forbidden, removeItem: forbidden, clear: forbidden });
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => {
  try { for (const check of checks) check(); expect(storageWrites).toBe(0); }
  finally { vi.unstubAllGlobals(); }
});

function controlled(context: string, fixtures: readonly Fixture[]) {
  const used = fixtures.map(() => false);
  const marker = randomUUID(); // Original error stays in memory; assertions print booleans only.
  let calls = 0;
  let unsafe = 0;
  let posts = 0;
  let unexpected = 0;
  let nativeJsonReads = 0;
  let textReads = 0;
  let settledBodies = 0;
  const fetch: FetchPort = async (url, init) => {
    calls++;
    if (init.method === 'POST') posts++;
    const target = new URL(url);
    const headers = new Headers(init.headers);
    if (init.method !== 'GET' || init.body !== undefined || init.credentials !== 'omit' || init.redirect !== 'error' ||
        headers.has('Authorization') || headers.has('Cookie') || headers.has('Idempotency-Key')) unsafe++;
    // Match by exact path, not call order: sequential and concurrent reads are both valid.
    const index = fixtures.findIndex((fixture, position) => !used[position] && target.origin === ORIGIN &&
      target.pathname === context + '/products/' + fixture.id && target.search === '' && target.hash === '');
    if (index < 0) { unexpected++; throw new Error('F2_I_UNEXPECTED_REQUEST'); }
    used[index] = true;
    const fixture = fixtures[index];
    if (!fixture) throw new Error('F2_I_MISSING_FIXTURE');
    // Abort is intentionally ineffective: publication must be protected by generation.
    if (fixture.gate) await fixture.gate.promise;
    if (fixture.networkFails) throw new Error(marker);
    return {
      status: fixture.status ?? 200, redirected: fixture.redirected ?? false,
      headers: new Headers({ 'Content-Type': fixture.contentType ?? 'application/json; charset=utf-8' }),
      async text() {
        textReads++;
        if (fixture.bodyFails) throw new Error(marker);
        settledBodies++;
        return fixture.body;
      },
      async json() { nativeJsonReads++; throw new Error('F2_I_NATIVE_JSON_FORBIDDEN'); },
    };
  };
  const created = createHttpClient({ origin: ORIGIN, context, fetch, codec: exact });
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error('F2_I_HTTP_CONFIGURATION');
  checks.push(() => {
    expect(calls).toBe(fixtures.length);
    expect(used.every(Boolean)).toBe(true);
    expect(unsafe).toBe(0);
    expect(posts).toBe(0);
    expect(unexpected).toBe(0);
    expect(nativeJsonReads).toBe(0);
  });
  return { products: createProducts(created.client), marker, calls: () => calls,
    textReads: () => textReads, settledBodies: () => settledBodies };
}
async function observed<T>(operation: Promise<T>): Promise<T> {
  try { return await operation; } catch { throw new Error('F2_I_DOMAIN_OPERATION_THROWN'); }
}
function noRawDiagnostics(value: unknown, marker: string): void {
  let safe = false;
  try {
    // Transient comparison only; never log/report this serialization or its digest.
    const text = JSON.stringify(value, (_key, item: unknown) => {
      if (item instanceof Error) throw new Error('F2_I_RAW_ERROR_OBJECT');
      return typeof item === 'bigint' ? item.toString() : item;
    });
    safe = typeof text === 'string' && !text.includes(marker) && !text.includes('UNTRUSTED_F2_RESPONSE');
  } catch { /* A malformed/cyclic result cannot be safely compared by a reporter. */ }
  expect(safe).toBe(true);
  if (!safe) throw new Error('F2_I_UNSAFE_DIAGNOSTIC');
}
function unchanged(cart: CartState, revision: number): void {
  expect(cart.cartId).toBe('f2-integration');
  expect(cart.revision).toBe(revision);
  expect(cart.ownerSub).toBeNull();
  expect(cart.lines).toEqual([
    { productId: ID_A, name: 'Produto A', quantity: 2, price: A.price },
    { productId: ID_B, name: 'Produto B', quantity: 3, price: B.price },
  ]);
}

describe.each(contexts)('F2-I %s context', (_label, context) => {
  it('US2.3 I01 consolidates repeated additions before one public read per unique Long ID', async () => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Produto A', '10.00') },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(add(pair(), A, '1'));
    const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(cart.lines.map((line) => [line.productId, line.quantity])).toEqual([[ID_A, 3], [ID_B, 3]]);
    expect(preview.snapshot(cart)).toMatchObject({ cartId: cart.cartId, cartRevision: revision, state: 'CURRENT', ready: true,
      lines: [{ productId: ID_A, quantity: 3, subtotal: 3000n }, { productId: ID_B, quantity: 3, subtotal: 2250n }], total: 5250n });
    expect(cart.revision).toBe(revision);
    expect(cart.ownerSub).toBeNull();
    expect(f.textReads()).toBe(2);
  });

  it('US2.7 I02 rejects repeated addition above capacity without truncation or any HTTP write', async () => {
    const f = controlled(context, [{ id: ID_A, body: wire(ID_A, 'Produto A', '0.01') }]);
    const penny = known(ID_A, 'Produto A', '0.01', 1n);
    const cart = frozen(add(createCart('f2-max'), penny, '2147483647'));
    const result: CommandResult = commandCart(cart, { kind: 'add', product: penny, quantity: '1' });
    expect(result.ok).toBe(false);
    expect(typeof result.error === 'string' && result.error.length > 0).toBe(true);
    expect(result.cart).toEqual(cart);
    expect(f.calls()).toBe(0);
    const preview = createPreview(f.products);
    await observed(preview.refresh(result.cart));
    expect(preview.snapshot(result.cart)).toMatchObject({ state: 'CURRENT', ready: true,
      lines: [{ productId: ID_A, quantity: 2147483647, subtotal: 2147483647n }], total: 2147483647n });
  });

  it('US2.8 I03 refreshes all prices and names without changing composition revision or cached inputs', async () => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Nome atualizado A', '12.00') },
      { id: ID_B, body: wire(ID_B, 'Nome atualizado B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    expect(preview.snapshot(cart)).toMatchObject({ state: 'UNCHECKED', ready: false, total: 4250n });
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ cartRevision: revision, state: 'CURRENT', ready: true,
      lines: [{ productId: ID_A, name: 'Nome atualizado A', quantity: 2,
        price: { lexeme: '12.00', cents: 1200n, eligible: true }, condition: 'AVAILABLE', subtotal: 2400n },
      { productId: ID_B, name: 'Nome atualizado B', quantity: 3, condition: 'AVAILABLE', subtotal: 2250n }], total: 4650n });
    unchanged(cart, revision);
  });

  it('US2.8 I04 a contractual detail 404 signals one missing item and retains every line', async () => {
    const f = controlled(context, [
      { id: ID_A, status: 404, body: missing(context, ID_A) },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null,
      lines: [{ productId: ID_A, name: 'Produto A', quantity: 2, condition: 'MISSING', subtotal: null },
      { productId: ID_B, quantity: 3, condition: 'AVAILABLE', subtotal: 2250n }] });
    unchanged(cart, revision);
  });

  it.each([
    ['L01', '0', 0n], ['L02', '-1', -100n], ['L03', '0.001', null],
    ['L04', '1e17', 10000000000000000000n],
  ] as const)('US2.8 %s distinguishes an invalid observed price from missing or failed reading', async (_id, lexeme, cents) => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, '  Legado  ', lexeme) },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null,
      lines: [{ productId: ID_A, name: '  Legado  ', quantity: 2, condition: 'INVALID_PRICE',
        price: { lexeme, cents, eligible: false }, subtotal: null },
      { productId: ID_B, quantity: 3, condition: 'AVAILABLE', subtotal: 2250n }] });
    unchanged(cart, revision);
  });

  it('US2.7 I05 a representable unit price with overflowing subtotal does not reduce quantity', async () => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Produto A', '99999999999999999.99') },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null,
      lines: [{ productId: ID_A, quantity: 2, price: { eligible: true, cents: 9999999999999999999n }, subtotal: null },
      { productId: ID_B, quantity: 3, subtotal: 2250n }] });
    unchanged(cart, revision);
  });

  it('US2.7 I06 overflowing total retains both valid subtotals and never publishes a partial sum', async () => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Produto A', '49999999999999999.99') },
      { id: ID_B, body: wire(ID_B, 'Produto B', '0.01') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null,
      lines: [{ productId: ID_A, quantity: 2, subtotal: 9999999999999999998n },
      { productId: ID_B, quantity: 3, subtotal: 3n }] });
    unchanged(cart, revision);
  });

  const failures = [
    ['N01', 'network'], ['N02', 'body'], ['N03', 'html'], ['N04', 'syntax'],
    ['N05', 'missing-price'], ['N06', 'string-price'], ['N07', 'duplicate-key'], ['N08', 'wrong-id'],
    ['N09', '404-path'], ['N10', '404-status'], ['N11', '404-category'], ['N12', 'server'],
    ['N13', 'redirect'], ['N14', 'content-type'],
  ] as const;
  it.each(failures)('US2.9 %s preserves composition and marks an unusable preview stale without a partial total', async (_id, variant) => {
    const bad404 = variant.startsWith('404-');
    const body = variant === 'html' ? '<html>UNTRUSTED_F2_RESPONSE</html>' : variant === 'syntax' ? '{"id":' :
      variant === 'missing-price' ? '{"id":' + ID_A + ',"name":"A","description":"D","image":"x","categories":[]}' :
      variant === 'string-price' ? wire(ID_A, 'A', '"10.00"') :
      variant === 'duplicate-key' ? '{"id":' + ID_A + ',"id":' + ID_A + ',"name":"A","description":"D","image":"x","price":10,"categories":[]}' :
      variant === 'wrong-id' ? wire(ID_B, 'A', '10.00') :
      bad404 ? '{"status":' + (variant === '404-status' ? '400' : '404') + ',"error":"' +
        (variant === '404-category' ? 'Unknown' : 'Not Found') + '","message":"Product not found","path":"' +
        (variant === '404-path' ? (context === '' ? '/api' : '') : context) + '/products/' + ID_A + '"}' :
      variant === 'server' ? '{"status":500,"error":"Internal Server Error","message":"UNTRUSTED_F2_RESPONSE","path":"' + context + '/products/' + ID_A + '"}' :
      wire(ID_A, 'Produto A', '10.00');
    const f = controlled(context, [
      { id: ID_A, body, status: bad404 ? 404 : variant === 'server' ? 500 : 200,
        networkFails: variant === 'network', bodyFails: variant === 'body', redirected: variant === 'redirect',
        contentType: variant === 'html' || variant === 'content-type' ? 'text/html' : 'application/json' },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    const state = preview.snapshot(cart);
    noRawDiagnostics(state, f.marker); // Before any diff could display an original error.
    expect(state).toMatchObject({ cartRevision: revision, state: 'STALE', ready: false, total: null,
      lines: [{ productId: ID_A, name: 'Produto A', quantity: 2, condition: 'READ_FAILED', subtotal: null },
      { productId: ID_B, quantity: 3, condition: 'AVAILABLE', subtotal: 2250n }] });
    unchanged(cart, revision);
  });

  it('US2.9 I07 an unreadable preview is not retried until a deliberate refresh', async () => {
    const f = controlled(context, [
      { id: ID_A, networkFails: true, body: '' },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
      { id: ID_A, body: wire(ID_A, 'Produto A', '12.00') },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'STALE', ready: false, total: null });
    expect(f.calls()).toBe(2);
    // Observation/navigation-like reads of the projection cannot initiate another GET.
    preview.snapshot(cart); preview.snapshot(cart);
    await Promise.resolve();
    expect(f.calls()).toBe(2);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true, total: 4650n });
    expect(f.calls()).toBe(4);
    unchanged(cart, revision);
  });

  it('US2.9 I08 keeps loading perceptible and observations separate from composition', async () => {
    const gate = deferred();
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Produto A', '10.00'), gate },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    const pending = observed(preview.refresh(cart));
    try {
      expect(preview.snapshot(cart)).toMatchObject({ state: 'REFRESHING', ready: false,
        cartRevision: revision, lines: [{ productId: ID_A, quantity: 2 }, { productId: ID_B, quantity: 3 }] });
      unchanged(cart, revision);
    } finally { gate.resolve(); await pending; }
    expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true, total: 4250n });
    unchanged(cart, revision);
  });

  it('US2.9 G01 ignores an older read after the newer read of the same composition succeeds', async () => {
    const oldGate = deferred();
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Preço antigo', '10.00'), gate: oldGate },
      { id: ID_A, body: wire(ID_A, 'Preço atual', '12.00') },
    ]);
    const cart = frozen(add(createCart('f2-race'), A, '2'));
    const preview = createPreview(f.products);
    const old = observed(preview.refresh(cart));
    try {
      await observed(preview.refresh(cart));
      expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true, total: 2400n });
    } finally { oldGate.resolve(); await old; }
    expect(f.settledBodies()).toBe(2); // Both bodies consumed, not a cancelled old request.
    expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true,
      lines: [{ productId: ID_A, name: 'Preço atual', quantity: 2, subtotal: 2400n }], total: 2400n });
  });

  it('US2.9 G02 an older result cannot authorize the newer composition while it is still loading', async () => {
    const oldGate = deferred(); const newGate = deferred();
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Antigo', '10.00'), gate: oldGate },
      { id: ID_A, body: wire(ID_A, 'Atual', '12.00'), gate: newGate },
    ]);
    const before = frozen(add(createCart('f2-revision'), A, '2'));
    const after = frozen(applied(commandCart(before, { kind: 'set-quantity', productId: ID_A, quantity: '3' })));
    const preview = createPreview(f.products);
    const old = observed(preview.refresh(before));
    const current = observed(preview.refresh(after));
    try {
      oldGate.resolve(); await old;
      expect(preview.snapshot(after)).toMatchObject({ state: 'REFRESHING', ready: false,
        cartRevision: after.revision, lines: [{ productId: ID_A, quantity: 3 }] });
    } finally { oldGate.resolve(); newGate.resolve(); await Promise.all([old, current]); }
    expect(preview.snapshot(after)).toMatchObject({ state: 'CURRENT', ready: true,
      cartRevision: after.revision, lines: [{ productId: ID_A, quantity: 3, subtotal: 3600n }], total: 3600n });
    expect(before.lines[0]?.quantity).toBe(2);
    expect(after.revision).toBeGreaterThan(before.revision);
  });

  it('US2.9 G03 a changed composition cannot reuse a previously current preview', async () => {
    const f = controlled(context, [{ id: ID_A, body: wire(ID_A, 'Produto A', '10.00') }]);
    const before = frozen(add(createCart('f2-stale-revision'), A, '2'));
    const preview = createPreview(f.products);
    await observed(preview.refresh(before));
    expect(preview.snapshot(before)).toMatchObject({ state: 'CURRENT', ready: true, total: 2000n });
    const after = frozen(applied(commandCart(before, { kind: 'increment', productId: ID_A })));
    expect(preview.snapshot(after)).toMatchObject({ cartRevision: after.revision, state: 'STALE', ready: false,
      lines: [{ productId: ID_A, quantity: 3 }] });
    expect(f.calls()).toBe(1);
  });

  it('US2.9 G04 invalidation prevents a late read from publishing and leaves composition intact', async () => {
    const gate = deferred();
    const f = controlled(context, [{ id: ID_A, body: wire(ID_A, 'Antigo', '12.00'), gate }]);
    const cart = frozen(add(createCart('f2-invalidate'), A, '2'));
    const preview = createPreview(f.products);
    const pending = observed(preview.refresh(cart));
    preview.invalidate();
    gate.resolve(); await pending;
    expect(f.settledBodies()).toBe(1);
    expect(preview.snapshot(cart).ready).toBe(false);
    expect(preview.snapshot(cart).state).not.toBe('CURRENT');
    expect(cart.lines).toEqual([{ productId: ID_A, name: A.name, quantity: 2, price: A.price }]);
  });

  it('US2.9 G05 an older failed read cannot replace a newer complete preview', async () => {
    const gate = deferred();
    const f = controlled(context, [
      { id: ID_A, body: '', networkFails: true, gate },
      { id: ID_A, body: wire(ID_A, 'Atual', '12.00') },
    ]);
    const cart = frozen(add(createCart('f2-old-failure'), A, '2'));
    const preview = createPreview(f.products);
    const old = observed(preview.refresh(cart));
    try {
      await observed(preview.refresh(cart));
      expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true, total: 2400n });
    } finally { gate.resolve(); await old; }
    const state = preview.snapshot(cart);
    noRawDiagnostics(state, f.marker);
    expect(state).toMatchObject({ state: 'CURRENT', ready: true, total: 2400n,
      lines: [{ productId: ID_A, name: 'Atual', quantity: 2, subtotal: 2400n }] });
  });

  it('US2.9 G06 another cart cannot reuse a current preview merely because its revision matches', async () => {
    const f = controlled(context, [{ id: ID_A, body: wire(ID_A, 'Produto A', '10.00') }]);
    const original = frozen(add(createCart('f2-original-cart'), A, '2'));
    // A distinct-cart fixture with the same composition revision, not a policy
    // that independently created carts must start with the same counter.
    const other: CartState = frozen({ ...original, cartId: 'f2-other-cart' });
    const preview = createPreview(f.products);
    await observed(preview.refresh(original));
    expect(preview.snapshot(original)).toMatchObject({ state: 'CURRENT', ready: true, total: 2000n });
    expect(preview.snapshot(other)).toMatchObject({ cartId: other.cartId, cartRevision: other.revision,
      ready: false, lines: [{ productId: ID_A, quantity: 2 }] });
    expect(preview.snapshot(other).state).not.toBe('CURRENT');
    expect(f.calls()).toBe(1);
  });

  it('US2.8 I09 explicit removal and new refresh can recover without silently dropping another item', async () => {
    const f = controlled(context, [
      { id: ID_A, status: 404, body: missing(context, ID_A) },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
      { id: ID_B, body: wire(ID_B, 'Produto B', '7.50') },
    ]);
    const cart = frozen(pair()); const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null });
    unchanged(cart, revision);
    const after = frozen(applied(commandCart(cart, { kind: 'remove', productId: ID_A })));
    expect(preview.snapshot(after).ready).toBe(false);
    await observed(preview.refresh(after));
    expect(preview.snapshot(after)).toMatchObject({ state: 'CURRENT', ready: true,
      lines: [{ productId: ID_B, quantity: 3, subtotal: 2250n }], total: 2250n });
    expect(after.lines).toEqual([cart.lines[1]]);
    expect(after.revision).toBeGreaterThan(revision);
  });

  it('US2.8 I10 a deliberate reread can correct an invalid price without changing quantities', async () => {
    const f = controlled(context, [
      { id: ID_A, body: wire(ID_A, 'Legado', '0') },
      { id: ID_A, body: wire(ID_A, 'Corrigido', '10.00') },
    ]);
    const cart = frozen(add(createCart('f2-price-recovery'), A, '2'));
    const revision = cart.revision;
    const preview = createPreview(f.products);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'BLOCKED', ready: false, total: null,
      lines: [{ productId: ID_A, condition: 'INVALID_PRICE', quantity: 2 }] });
    expect(f.calls()).toBe(1);
    await observed(preview.refresh(cart));
    expect(preview.snapshot(cart)).toMatchObject({ state: 'CURRENT', ready: true, total: 2000n,
      lines: [{ productId: ID_A, condition: 'AVAILABLE', quantity: 2, subtotal: 2000n }] });
    expect(cart.revision).toBe(revision);
    expect(cart.lines[0]?.quantity).toBe(2);
  });
});
