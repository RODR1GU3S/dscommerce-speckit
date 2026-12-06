/**
 * T047 authorship only. No discovery/execution/RED/GREEN or C6 acceptance.
 * Matrix U cells: US6.3/5/7/8/9/10/11; classifier cases additionally complement
 * FR-025 technically, without claiming I/B proofs of timeout or remote commit.
 * Sources: spec US6, data-model transitions/late guards, consumer-behavior,
 * api-consumption outcome table/own-query limits, validation-matrix.
 *
 * Existing real factories/codecs are used directly. Future pure ports:
 * T050 resumeAttempt(record,newDocumentId), already authored by US3: return a
 * detached immutable UNCERTAIN record for PREPARED/IN_FLIGHT/UNCERTAIN; retain
 * initiating owner/cart/revision/authEpoch/documentId/snapshot, OUTCOME_UNKNOWN.
 * T052 canApplyResult(record,currentContext) -> boolean, from resultGuards.ts;
 * currentContext has attemptId/ownerSub/cartId/cartRevision/authEpoch/documentId.
 * This predicate checks record identities; live disposal/generation guards are
 * also exercised on the real coordinator in I. Only a current context may affect cart/UI. This positive guard
 * is not permission to infer a result from a query, or to replay a POST.
 * Missing future exports/modules are preparation blockers in T049, never RED.
 * No local SUT provider, fallback, skipped assertion or implementation shim.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { exact } from '../../src/domain/exact';
import { prepareAttempt } from '../../src/domain/attempt';
import { classifyOrderResult } from '../../src/api/orderResult';
import { decodeEnvelope, encodeEnvelope } from '../../src/session/envelope';
import type { OrderAttempt } from '../../src/session/envelope';

const A = '9007199254740992', B = '9007199254740993', P = '9223372036854775806';
const NOW = Date.parse('2026-11-13T12:00:00Z'), TOKEN = 'f6-unit-memory-only-canary';
const equal = (a: unknown, b: unknown) => isDeepStrictEqual(a, b);
function safe<T>(f: () => T): T { try { return f(); } catch { throw Error('F6_U_UNEXPECTED_EXCEPTION'); } }
function copy<T>(v: T): T { return safe(() => structuredClone(v)); }
function record(state: 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN' = 'UNCERTAIN'): OrderAttempt {
  const value = decodeEnvelope(JSON.stringify({ schemaVersion: 1, sessionId: 'session-u6', revision: 8,
    recovery: 'READY', cart: { cartId: 'cart-u6', revision: 3, ownerSub: A, warnings: [], lines: [
      { productId: P, quantity: 2, name: 'Produto', price: { lexeme: '10.00', cents: '1000', eligible: true } },
    ] },
    attempts: [{ attemptId: 'old-u6', ownerSub: A, cartId: 'cart-u6', cartRevision: 3, authEpoch: 4,
      documentId: 'document-u6', state, snapshot: { ownerSub: A,
        items: [{ productId: P, quantity: 2, name: 'Produto', unitPrice: '10.00' }] },
      warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [] }] }));
  if (!value.ok || !value.value.attempts[0]) throw Error('F6_U_FIXTURE');
  return value.value.attempts[0];
}
function input() {
  return { attemptId: 'new-u6', documentId: 'document-u6', now: NOW,
    authentication: { state: 'AUTHENTICATED', ownerSub: A, bearer: TOKEN, authEpoch: 4, expiresAt: NOW + 3600000 },
    cart: { cartId: 'cart-u6', revision: 3, ownerSub: A, warnings: [], lines: [
      { productId: P, quantity: 2, name: 'Produto', price: { lexeme: '10.00', cents: 1000n, eligible: true } },
    ] } };
}
function context() { return { attemptId: 'old-u6', ownerSub: A, cartId: 'cart-u6', cartRevision: 3,
  authEpoch: 4, documentId: 'document-u6' }; }
function json(text: string): unknown {
  const p = exact.parseJson(text); if (!p.ok) throw Error('F6_U_FIXTURE_JSON'); return p.value;
}
let effects = 0;
beforeEach(() => {
  effects = 0;
  const forbidden = () => { effects++; throw Error('F6_U_AMBIENT_EFFECT'); };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, forbidden])) });
});
afterEach(() => { try { expect(effects === 0).toBe(true); } finally { vi.unstubAllGlobals(); } });

describe('F6-U conservative outcome and original identity', () => {
  it.each([500, 502, 503])('US6.3 U01 server status %i cannot prove rejection or rollback', status => {
    const result = safe(() => classifyOrderResult({ kind: 'json', status, path: '/api/orders',
      value: json('{"status":' + status + ',"error":"Internal Server Error","message":"' + TOKEN +
        '","path":"/api/orders"}') }, record().snapshot, '/api/orders'));
    expect(result.kind === 'UNCERTAIN' && !JSON.stringify(result).includes(TOKEN)).toBe(true);
  });
  it.each(['transport', 'invalid-response'] as const)
    ('FR-025 U02 %s is not proof of non-submission or cancellation', reason => {
      const result = safe(() => classifyOrderResult({ kind: 'failure', reason, status: null,
        path: '/orders' }, record().snapshot, '/orders'));
      expect(result.kind === 'UNCERTAIN').toBe(true);
    });
  it.each(['PREPARED', 'IN_FLIGHT', 'UNCERTAIN'] as const)
    ('US6.5 U03 resume %s preserves initiating identity and snapshot', async state => {
      const { resumeAttempt } = await import('../../src/domain/attempt');
      const source = copy(record(state)), before = copy(source), restored = safe(() => resumeAttempt(source, 'new-document-u6'));
      expect(equal(restored, { ...before, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] }) &&
        equal(source, before) && restored.documentId === 'document-u6').toBe(true);
      expect(!Object.is(restored, source) && !Object.is(restored.snapshot, source.snapshot) &&
        !Object.is(restored.snapshot.items, source.snapshot.items)).toBe(true);
    });
  it('US6.5 U04 recovered snapshot remains detached and deeply immutable', async () => {
    const { resumeAttempt } = await import('../../src/domain/attempt');
    const source = copy(record()), before = copy(source.snapshot), resumed = safe(() => resumeAttempt(source, 'new-document-u6'));
    Reflect.set(source.snapshot.items[0]!, 'quantity', 9);
    expect(equal(resumed.snapshot, before) && Object.isFrozen(resumed) && Object.isFrozen(resumed.snapshot) &&
      Object.isFrozen(resumed.snapshot.items) && Object.isFrozen(resumed.snapshot.items[0])).toBe(true);
  });
  it('US6.7 US6.8 U05 equivalent composition can have a fresh identity without modifying the uncertain record', () => {
    const prior = record(), before = copy(prior), source = input(), prepared = safe(() => prepareAttempt(source));
    expect(prepared.ok).toBe(true); if (!prepared.ok) throw Error('F6_U_EXPECTED_PREPARED');
    expect(prepared.value.attemptId === 'new-u6' && prepared.value.attemptId !== prior.attemptId &&
      equal(prepared.value.snapshot, prior.snapshot) && !Object.is(prepared.value.snapshot, prior.snapshot) &&
      equal(prior, before) && prepared.value.state === 'PREPARED').toBe(true);
    expect(!JSON.stringify(prepared.value).includes(TOKEN)).toBe(true);
  });
  const invalid: readonly [string, (x: ReturnType<typeof input>) => void][] = [
    ['anonymous', x => { x.authentication.state = 'ANONYMOUS'; x.authentication.bearer = ''; }],
    ['expired', x => { x.authentication.expiresAt = NOW; }],
    ['foreign-owner', x => { x.authentication.ownerSub = B; }],
    ['empty', x => { x.cart.lines = []; }],
  ];
  it.each(invalid)('US6.7 U06 explicit risk acceptance cannot bypass current eligibility %s', (_id, change) => {
    const source = input(); change(source); const before = copy(source);
    expect(safe(() => prepareAttempt(source)).ok === false && equal(source, before)).toBe(true);
  });
  it('US6.10 U07 storage round-trip retains original A even with B as current cart owner', () => {
    const original = record(), before = copy(original);
    const encoded = safe(() => encodeEnvelope({ schemaVersion: 1, sessionId: 'session-u6', revision: 9,
      recovery: 'READY', cart: { ...input().cart, ownerSub: B, revision: 4 }, attempts: [original] }));
    expect(encoded.ok).toBe(true); if (!encoded.ok) throw Error('F6_U_ENCODE');
    const decoded = safe(() => decodeEnvelope(encoded.value));
    expect(decoded.ok && decoded.value.cart.ownerSub === B && equal(decoded.value.attempts, [before]) &&
      !encoded.value.includes(TOKEN)).toBe(true);
    // Public owner filtering is an I proof; a raw storage envelope is not B's UI.
  });
});

describe('F6-U late result context guards', () => {
  it.each(['IN_FLIGHT', 'UNCERTAIN'] as const)
    ('US6.11 U08 permits only the still-current original %s context', async state => {
      const { canApplyResult } = await import('../../src/domain/resultGuards');
      const source = record(state), before = copy(source), current = context(), oldContext = copy(current);
      expect(safe(() => canApplyResult(source, current)) === true && equal(source, before) && equal(current, oldContext)).toBe(true);
    });
  const changed: readonly [string, Partial<ReturnType<typeof context>>][] = [
    ['attempt', { attemptId: 'later-attempt-u6' }], ['owner', { ownerSub: B }],
    ['cart', { cartId: 'later-cart-u6' }], ['revision', { cartRevision: 4 }],
    ['epoch', { authEpoch: 5 }], ['document', { documentId: 'new-document-u6' }],
  ];
  it.each(changed)('US6.9 US6.11 U09 refuses a changed %s without rebasing original identity', async (_id, patch) => {
    const { canApplyResult } = await import('../../src/domain/resultGuards');
    const source = record(), before = copy(source), current = { ...context(), ...patch }, previous = copy(current);
    expect(safe(() => canApplyResult(source, current)) === false && equal(source, before) && equal(current, previous)).toBe(true);
  });
  it('US6.8 US6.11 U10 newer same-A attempt owns the context', async () => {
    const { canApplyResult } = await import('../../src/domain/resultGuards');
    // Result timing cannot defeat attempt identity, even if the cart and owner match.
    expect(safe(() => canApplyResult(record(), { ...context(), attemptId: 'new-u6' }))).toBe(false);
  });
});
