/**
 * T039 authorship only. No collection, execution, RED/GREEN or C5 acceptance.
 * U cells: US5.1/2/3/7; response-codec cases are technical FR-021/022/024/032
 * complements, not a substitute for the US5.4/5/6/8/9 integration cells.
 * Sources: spec US5, matrix, data-model, consumption and contract 004.
 *
 * Test-first pure ports for T042/T043/T045 (no implementation supplied here):
 * prepareAttempt({cart,authentication,attemptId,documentId,now}) -> {ok,value?};
 *   value is a detached PREPARED OrderAttempt, with immutable snapshot identity.
 *   The coordinator, not this pure factory, performs preflight/persistence/network.
 * encodeOrderItems(snapshot.items) -> {ok,value?:string}; local name/unitPrice
 *   metadata is projected out; only canonical IDs and integer quantities go out.
 * decodeConfirmation(losslessValue,snapshot) -> {ok,value?:ConfirmedOrder};
 * classifyOrderResult(HttpResult,snapshot,expectedExternalPath) ->
 *   {kind:CONFIRMED,order}|{kind:REJECTED,status,...}|{kind:UNCERTAIN,...}.
 * Classification guards below do not claim timers/reload/late-result US6 proofs.
 * Missing future imports block preparation in T041, never establish functional RED.
 * No stage tags: F5 is selected in full, only after T040 authorship is available.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { exact } from '../../src/domain/exact';
import { prepareAttempt } from '../../src/domain/attempt';
import { encodeOrderItems } from '../../src/api/orders';
import { decodeConfirmation } from '../../src/domain/confirmation';
import { classifyOrderResult } from '../../src/api/orderResult';

const A = '9007199254740992', B = '9007199254740993';
const P = '9223372036854775806', Q = '9007199254740993', ORDER = '9223372036854775805';
const NOW = Date.parse('2026-11-12T12:00:00Z');
const TOKEN = 'f5-unit-memory-only-canary';
const equal = (a: unknown, b: unknown) => isDeepStrictEqual(a, b);
function safe<T>(action: () => T): T {
  try { return action(); } catch { throw new Error('F5_U_UNEXPECTED_EXCEPTION'); }
}
function detached<T>(value: T): T { return safe(() => structuredClone(value)); }
function source() {
  return { attemptId: 'attempt-u5', documentId: 'document-u5', now: NOW,
    authentication: { state: 'AUTHENTICATED', ownerSub: A, bearer: TOKEN, authEpoch: 4, expiresAt: NOW + 3600000 },
    cart: { cartId: 'cart-u5', revision: 3, ownerSub: A, warnings: [] as string[], lines: [
      { productId: P, quantity: 2, name: 'Consultado A', price: { lexeme: '10.00', cents: 1000n, eligible: true } },
      { productId: Q, quantity: 3, name: 'Consultado B', price: { lexeme: '7.50', cents: 750n, eligible: true } },
    ] } };
}
function snapshot() {
  return { ownerSub: A, items: [
    { productId: P, quantity: 2, name: 'Consultado A', unitPrice: '10.00' },
    { productId: Q, quantity: 3, name: 'Consultado B', unitPrice: '7.50' },
  ] };
}
const BODY = '{"items":[{"productId":' + P + ',"quantity":2},{"productId":' + Q + ',"quantity":3}]}';
function order() {
  return '{"id":' + ORDER + ',"accountId":' + A + ',"createdAt":"2026-11-12T12:00:00.123Z",' +
    '"status":"WAITING_PAYMENT","items":[{"productId":' + P + ',"quantity":2,"unitPrice":"10.00","subtotal":"20.00"},' +
    '{"productId":' + Q + ',"quantity":3,"unitPrice":"7.50","subtotal":"22.50"}],"total":"42.50"}';
}
function parsed(text: string): unknown {
  const result = safe(() => exact.parseJson(text)); expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F5_U_INVALID_FIXTURE_JSON'); return result.value;
}
function expectedOrder() {
  return { id: ORDER, accountId: A, createdAt: '2026-11-12T12:00:00.123Z', status: 'WAITING_PAYMENT', items: [
    { productId: P, quantity: 2, unitPrice: '10.00', subtotal: '20.00' },
    { productId: Q, quantity: 3, unitPrice: '7.50', subtotal: '22.50' },
  ], total: '42.50' };
}
let effects = 0;
beforeEach(() => {
  effects = 0;
  const forbidden = () => { effects++; throw new Error('F5_U_AMBIENT_EFFECT'); };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, forbidden])) });
});
afterEach(() => { try { expect(effects).toBe(0); } finally { vi.unstubAllGlobals(); } });

describe('F5-U preparation and immutable intent', () => {
  it('US5.1 U01 prepares exact owner cart revision epoch and document without credential', () => {
    const input = source(), before = detached(input), result = safe(() => prepareAttempt(input));
    expect(result.ok).toBe(true); if (!result.ok) throw new Error('F5_U_EXPECTED_PREPARED');
    const attempt = result.value;
    expect(attempt.state === 'PREPARED' && attempt.attemptId === input.attemptId && attempt.ownerSub === A &&
      attempt.cartId === input.cart.cartId && attempt.cartRevision === 3 && attempt.authEpoch === 4 &&
      attempt.documentId === input.documentId && equal(attempt.snapshot, snapshot())).toBe(true);
    expect(equal(input, before)).toBe(true);
    const text = safe(() => JSON.stringify(attempt));
    expect(!text.includes(TOKEN) && !/"(?:bearer|password|authorization|headers|accessToken)"\s*:/i.test(text)).toBe(true);
  });
  it('US5.3 U02 snapshot does not alias later source composition names or prices', () => {
    const input = source(), result = safe(() => prepareAttempt(input));
    expect(result.ok).toBe(true); if (!result.ok) throw new Error('F5_U_EXPECTED_PREPARED');
    const before = detached(result.value.snapshot);
    Reflect.set(input.cart.lines[0]!, 'quantity', 9); Reflect.set(input.cart.lines[0]!, 'name', 'Posterior');
    Reflect.set(input.cart.lines[0]!.price, 'lexeme', '999.00'); input.cart.lines.push(detached(input.cart.lines[0]!));
    expect(!Object.is(result.value.snapshot.items, input.cart.lines) && equal(result.value.snapshot, before)).toBe(true);
    const encoded = safe(() => encodeOrderItems(result.value.snapshot.items));
    expect(encoded.ok && encoded.value === BODY).toBe(true);
  });
  const invalid: readonly [string, (s: ReturnType<typeof source>) => void][] = [
    ['G01', s => { s.cart.lines = []; }],
    ['G02', s => { Object.assign(s.cart, { ownerSub: null }); }],
    ['G03', s => { s.authentication.ownerSub = B; }],
    ['G04', s => { s.authentication.state = 'ANONYMOUS'; }],
    ['G05', s => { s.authentication.state = 'EXPIRED'; }],
    ['G06', s => { s.authentication.bearer = ''; }],
    ['G07', s => { s.authentication.expiresAt = NOW; }],
    ['G08', s => { s.cart.lines[0]!.price.eligible = false; }],
    ['G09', s => { s.cart.lines.push(detached(s.cart.lines[0]!)); }],
    ['G10', s => { s.cart.lines[0]!.quantity = 0; }],
    ['G11', s => { s.cart.revision = -1; }],
    ['G12', s => { s.attemptId = ''; }], ['G13', s => { s.documentId = ''; }],
  ];
  it.each(invalid)('US5.1 US5.2 U03 refuses unusable preparation %s without effects or source mutation', (_id, change) => {
    const input = source(); change(input); const before = detached(input);
    expect(safe(() => prepareAttempt(input)).ok).toBe(false); expect(equal(input, before)).toBe(true);
  });
});

describe('F5-U exact request boundary', () => {
  it('US5.1 U04 encodes only ordered integer IDs and quantities without local metadata', () => {
    const items = snapshot().items, before = detached(items), result = safe(() => encodeOrderItems(items));
    expect(result.ok && result.value === BODY && equal(items, before)).toBe(true);
  });
  const invalid: readonly [string, unknown][] = [
    ['W01', []], ['W02', null], ['W03', [{ productId: P, quantity: 2 }, { productId: P, quantity: 3 }]],
    ...['0', '-1', '01', '1.0', '1e0', '9223372036854775808', '', ' 1'].map((id, i): [string, unknown] =>
      ['ID' + i, [{ productId: id, quantity: 1 }]]),
    ...[0, -1, 1.5, 2147483648, NaN, Infinity, '2', null, true].map((q, i): [string, unknown] =>
      ['Q' + i, [{ productId: P, quantity: q }]]),
    ['W04', [{ productId: 9007199254740992, quantity: 1 }]],
  ];
  it.each(invalid)('US5.1 U05 rejects malformed or duplicate domain lines %s without partial serialization', (_id, items) => {
    expect(safe(() => encodeOrderItems(items)).ok).toBe(false);
  });
  it('US5.1 U06 preserves Long and quantity maxima without imposing a line cap', () => {
    const lines = Array.from({ length: 101 }, (_, i) => ({ productId: String(9007199254740992n + BigInt(i)), quantity: 1 }));
    lines[0] = { productId: '9223372036854775807', quantity: 2147483647 };
    const expected = '{"items":[' + lines.map(l => '{"productId":' + l.productId + ',"quantity":' + l.quantity + '}').join(',') + ']}';
    const result = safe(() => encodeOrderItems(lines)); expect(result.ok && result.value === expected).toBe(true);
  });
});

describe('F5-U technical confirmation boundary FR-021 FR-022', () => {
  it('FR-022 U07 validates complete response without Location or productName', () => {
    const result = safe(() => decodeConfirmation(parsed(order()), snapshot()));
    expect(result.ok && equal(result.value, expectedOrder())).toBe(true);
  });
  const invalid: readonly [string, (text: string) => string][] = [
    ['C01', s => s.replace('"id":' + ORDER, '"id":0')],
    ['C02', s => s.replace('"id":' + ORDER, '"id":"' + ORDER + '"')],
    ['C03', s => s.replace('"accountId":' + A, '"accountId":' + B)],
    ['C04', s => s.replace('"accountId":' + A, '"accountId":"' + A + '"')],
    ['C05', s => s.replace('"WAITING_PAYMENT"', '"PAID"')],
    ['C06', s => s.replace('2026-11-12T12:00:00.123Z', '2026-02-29T12:00:00Z')],
    ['C07', s => s.replace('2026-11-12T12:00:00.123Z', '2026-11-12T12:00:00+03:00')],
    ['C08', s => s.replace('"quantity":2', '"quantity":1')],
    ['C09', s => s.replace('"quantity":2', '"quantity":2.5')],
    ['C10', s => s.replace('"productId":' + Q, '"productId":' + P)],
    ['C11', s => s.replace('"productId":' + P, '"productId":9223372036854775807')],
    ['C12', s => s.replace('"unitPrice":"10.00"', '"unitPrice":10.00')],
    ['C13', s => s.replace('"unitPrice":"10.00"', '"unitPrice":"0.00"')],
    ['C14', s => s.replace('"subtotal":"20.00"', '"subtotal":"19.99"')],
    ['C15', s => s.replace('"total":"42.50"', '"total":"42.51"')],
    ['C16', s => s.replace('"total":"42.50"', '"total":"42.500"')],
    ['C17', s => s.replace('"total":"42.50"', '"total":"4.25e1"')],
    ['C18', s => s.replace('"total":"42.50"', '"total":"100000000000000000.00"')],
    ['C19', s => s.replace('"total":"42.50"', '"total":null')],
    ['C20', s => s.replace('"status":"WAITING_PAYMENT",', '')],
    ['C21', s => s.replace('"items":[', '"unexpected":true,"items":[')],
    ['C22', s => s.replace('"quantity":2', '"quantity":"2"')],
    ['C23', s => s.replace('"unitPrice":"10.00"', '"unitPrice":"-10.00"')],
  ];
  it.each(invalid)('FR-022 U08 refuses unusable response %s rather than fabricating a confirmation', (_id, change) => {
    expect(safe(() => decodeConfirmation(parsed(change(order())), snapshot())).ok).toBe(false);
  });
  it('FR-022 U09 requires every item in snapshot order, never set-only equality', () => {
    const reverse = snapshot(); reverse.items.reverse();
    expect(safe(() => decodeConfirmation(parsed(order()), reverse)).ok).toBe(false);
    const fewer = snapshot(); fewer.items.pop();
    expect(safe(() => decodeConfirmation(parsed(order()), fewer)).ok).toBe(false);
    expect(safe(() => decodeConfirmation(parsed(order()), { ownerSub: A, items: [] })).ok).toBe(false);
  });
  it.each([['M01', '90071992547409.93'], ['M02', '99999999999999999.99']] as const)
    ('FR-022 U10 retains exact large financial strings %s without float conversion', (_id, amount) => {
      const text = '{"id":' + ORDER + ',"accountId":' + A + ',"createdAt":"2026-11-12T12:00:00Z",' +
        '"status":"WAITING_PAYMENT","items":[{"productId":' + P + ',"quantity":1,"unitPrice":"' + amount +
        '","subtotal":"' + amount + '"}],"total":"' + amount + '"}';
      const original = { ownerSub: A, items: [{ productId: P, quantity: 1, name: 'Consulta', unitPrice: '10.00' }] };
      const result = safe(() => decodeConfirmation(parsed(text), original));
      expect(result.ok && result.value.total === amount && result.value.items[0]?.unitPrice === amount).toBe(true);
    });
});

describe('F5-U usable refusal boundary', () => {
  const refusals = [
    ['E01', 400, 'Bad Request', 'Invalid order data'],
    ['E02', 401, 'Unauthorized', 'Authentication required or invalid'],
    ['E03', 403, 'Forbidden', 'Order registration not permitted'],
    ['E04', 404, 'Not Found', 'Product not found'],
    ['E05', 422, 'Unprocessable Entity', 'Duplicate product in order'],
    ['E06', 422, 'Unprocessable Entity', 'Product price is not valid for order'],
    ['E07', 422, 'Unprocessable Entity', 'Order value cannot be represented'],
  ] as const;
  for (const context of ['', '/api']) {
    it.each(refusals)('US5.7 U11 validates contractual refusal %s in context ' + (context || 'root'), (_id, status, error, message) => {
      const path = context + '/orders', reply = { kind: 'json' as const, status, path, value: parsed(JSON.stringify({ status, error, message, path })) };
      const result = safe(() => classifyOrderResult(reply, snapshot(), path));
      expect(result.kind === 'REJECTED' && result.status === status).toBe(true);
    });
  }
  const invalid: readonly [string, unknown][] = [
    ['R01', { status: 403, error: 'Forbidden', message: 'Order registration not permitted', path: '/orders' }],
    ['R02', { status: 400, error: 'Unknown', message: 'Invalid order data', path: '/api/orders' }],
    ['R03', { status: 400, error: 'Bad Request', message: TOKEN, path: '/api/orders' }],
    ['R04', { status: 400, error: 'Bad Request', message: 'Invalid order data', path: '/orders' }],
    ['R05', { status: 400, error: 'Bad Request', message: 'Invalid order data', path: '/api/orders', extra: true }],
    ['R06', { status: 500, error: 'Internal Server Error', message: 'Order registration could not be completed', path: '/api/orders' }],
    ['R07', { status: '400', error: 'Bad Request', message: 'Invalid order data', path: '/api/orders' }],
  ];
  it.each(invalid)('US5.7 U12 does not treat unusable envelope %s as known rejection or success', (_id, body) => {
    const result = safe(() => classifyOrderResult({ kind: 'json', status: 400, path: '/api/orders', value: parsed(JSON.stringify(body)) }, snapshot(), '/api/orders'));
    expect(result.kind !== 'REJECTED' && result.kind !== 'CONFIRMED').toBe(true);
    const text = safe(() => JSON.stringify(result)); expect(!text.includes(TOKEN)).toBe(true);
  });
  it.each([200, 202, 204, 405, 406, 415, 500, 502])('US5.7 U13 status outside usable success or recusal is not proof %i', status => {
    const result = safe(() => classifyOrderResult({ kind: 'json', status, path: '/orders', value: parsed(order()) }, snapshot(), '/orders'));
    expect(result.kind !== 'REJECTED' && result.kind !== 'CONFIRMED').toBe(true);
  });
});
