/**
 * T025: authorship only, no execution or functional RED/GREEN.
 * Sources: 010 data-model, consumer-behavior and validation-matrix.
 * U @focus: technical codec complements of FR-012 / US3.1; acceptance of
 * reload itself is I/B/R, not a pure-codec proof. U US3.4/5 is @joint6.
 * US3.2/3/6 have no U/I cell: tabs/closure/server effects remain B/R/M.
 *
 * Expected future T028 protocol, following the test-first convention of F1/F2:
 *   encodeEnvelope(domain: unknown) -> { ok: true, value: string } | { ok: false }
 *   decodeEnvelope(text: string) -> { ok: true, value: TabSessionEnvelope } | { ok: false }
 * The v1 fixture below makes the local serialization boundary explicit: IDs
 * and price cents are strings on storage; quantities/revisions remain bounded
 * numbers. Domain price.cents is bigint|null. warnings are sanitized codes,
 * separate from credentials. Encode validates too; no silent JSON omissions.
 * Expected T050 pure export (loaded only in joint cases):
 *   resumeAttempt(attempt, newDocumentId) -> immutable OrderAttempt;
 *   PREPARED/IN_FLIGHT become UNCERTAIN, preserving the initiating identity,
 *   documentId and snapshot. UNCERTAIN stays UNCERTAIN with OUTCOME_UNKNOWN.
 * New document generation belongs to the hydrator, not to the original record.
 * No shim, mock, fallback implementation or skipped assertion for future modules.
 * Missing imports at diagnosis mean preparation blocked, never functional RED.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exact, type ExactResult } from '../../src/domain/exact';
import { decodeEnvelope, encodeEnvelope } from '../../src/session/envelope';

const OWNER = '9223372036854775807';
const PRODUCT = '9007199254740993';
const OTHER = '9007199254740992';
const resumable = [['US3.5', 'PREPARED'], ['US3.5', 'IN_FLIGHT'], ['US3.4', 'UNCERTAIN']] as const;

// Literal wire oracle, independent of the production encoder/decoder.
function wire() {
  return {
    schemaVersion: 1, sessionId: 'session-u', revision: 7, recovery: 'READY',
    cart: {
      cartId: 'cart-u', revision: 3, ownerSub: OWNER,
      lines: [
        { productId: PRODUCT, name: 'Produto A', quantity: 2,
          price: { lexeme: '10.00', cents: '1000', eligible: true } },
        { productId: OTHER, name: 'Produto B', quantity: 3,
          price: { lexeme: '7.50', cents: '750', eligible: true } },
      ], warnings: ['PREVIEW_STALE'],
    }, attempts: [] as ReturnType<typeof attempt>[],
  };
}
function attempt(state: 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN' = 'UNCERTAIN') {
  const warnings: 'OUTCOME_UNKNOWN'[] = state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [];
  return {
    attemptId: 'attempt-u', ownerSub: OWNER, cartId: 'cart-u', cartRevision: 3,
    authEpoch: 4, documentId: 'document-old', state,
    snapshot: {
      ownerSub: OWNER,
      items: [
        { productId: PRODUCT, quantity: 2, name: 'Produto A', unitPrice: '10.00' },
        { productId: OTHER, quantity: 3, name: 'Produto B', unitPrice: '7.50' },
      ],
    }, warnings,
  };
}
function fixtureValue<T>(result: ExactResult<T>): T {
  if (!result.ok) throw new Error('F3_U_INVALID_ATTEMPT_FIXTURE');
  return result.value;
}
function domainAttempt(state?: Parameters<typeof attempt>[0]) {
  const source = attempt(state);
  const ownerSub = fixtureValue(exact.parseId(source.ownerSub));
  return { ...source, ownerSub, snapshot: {
    ownerSub,
    items: source.snapshot.items.map(item => ({ ...item,
      productId: fixtureValue(exact.parseId(item.productId)),
      quantity: fixtureValue(exact.parseQuantity(String(item.quantity))),
    })),
  } };
}
function domain() {
  const value = wire();
  return { ...value, cart: { ...value.cart, lines: [
    { ...value.cart.lines[0]!, price: { lexeme: '10.00', cents: 1000n, eligible: true } },
    { ...value.cart.lines[1]!, price: { lexeme: '7.50', cents: 750n, eligible: true } },
  ] } };
}
function decoded(text: string) {
  const result = decodeEnvelope(text);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F3_U_EXPECTED_VALID_ENVELOPE');
  return result.value;
}
function encoded(value: unknown): string {
  const result = encodeEnvelope(value);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F3_U_EXPECTED_SERIALIZABLE_ENVELOPE');
  return result.value;
}
function frozen<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) frozen(child);
    Object.freeze(value);
  }
  return value;
}

let calls = 0;
let secretLogs = 0;
beforeEach(() => {
  calls = 0; secretLogs = 0;
  // Retain only a counter, never console arguments in a spy/report.
  const inspectLog = (...args: unknown[]) => {
    try {
      const text = JSON.stringify(args, (_key, value: unknown) => typeof value === 'bigint' ? String(value) : value) ?? '';
      if (text.includes('synthetic-sensitive-value')) secretLogs++;
    } catch { secretLogs++; }
  };
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table'].map((method) => [method, inspectLog])) });
  const forbidden = () => { calls++; throw new Error('F3_U_UNEXPECTED_EFFECT'); };
  vi.stubGlobal('fetch', forbidden);
  for (const name of ['sessionStorage', 'localStorage']) {
    vi.stubGlobal(name, { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
  }
});
afterEach(() => {
  try { expect(calls).toBe(0); expect(secretLogs).toBe(0); } finally { vi.unstubAllGlobals(); }
});

describe('F3-U envelope codec technical complements', () => {
  it('US3.1 @focus C01 writes one versioned complete envelope with exact IDs and string cents', () => {
    const source = frozen(domain());
    const text = encoded(source);
    expect(JSON.parse(text)).toEqual(wire());
    expect(decoded(text)).toEqual(source);
    expect(source).toEqual(domain());
  });

  it('US3.1 @focus C02 keeps adjacent unsafe-integer IDs distinct and Long-max owner exact', () => {
    const restored = decoded(JSON.stringify(wire()));
    expect(restored.cart.ownerSub).toBe(OWNER);
    expect(restored.cart.lines.map((line: { productId: string }) => line.productId)).toEqual([PRODUCT, OTHER]);
    expect(restored.cart.lines.map((line: { quantity: number }) => line.quantity)).toEqual([2, 3]);
    expect(restored.cart.warnings).toEqual(['PREVIEW_STALE']);
  });

  it('US3.1 @focus C03 serializes decimal19,2 maximum without floating point or BigInt JSON failure', () => {
    const source = domain();
    source.cart.lines[0]!.quantity = 1;
    source.cart.lines[0]!.price = { lexeme: '99999999999999999.99', cents: 9999999999999999999n, eligible: true };
    const text = encoded(source);
    const stored = JSON.parse(text);
    expect(stored.cart.lines[0].price.cents).toBe('9999999999999999999');
    expect(decoded(text).cart.lines[0]!.price.cents).toBe(9999999999999999999n);
  });

  it('US3.1 @focus C04 retains unavailable legacy price and warnings without inventing a price', () => {
    const source = wire();
    source.cart.lines[0]!.price = { lexeme: '0', cents: '0', eligible: false };
    source.cart.warnings.push('ITEM_UNAVAILABLE');
    const result = decoded(JSON.stringify(source));
    expect(result.cart.lines[0]!.price).toEqual({ lexeme: '0', cents: 0n, eligible: false });
    expect(result.cart.lines[0]!.quantity).toBe(2);
    expect(result.cart.warnings).toEqual(['PREVIEW_STALE', 'ITEM_UNAVAILABLE']);
    expect(JSON.parse(encoded(result))).toEqual(source);
  });

  it('US3.1 @focus C05 accepts an anonymous empty cart without inventing an owner', () => {
    const source = { ...wire(), cart: { ...wire().cart, ownerSub: null, lines: [], warnings: [] } };
    expect(decoded(JSON.stringify(source)).cart).toEqual(source.cart);
  });

  it('US3.1 @focus C06 preserves maximum quantity and an uncalculable legacy observation', () => {
    const source = { ...wire(), cart: { ...wire().cart, lines: [
      { productId: PRODUCT, name: 'Produto legado', quantity: 2147483647,
        price: { lexeme: '0.001', cents: null, eligible: false } },
    ] } };
    const result = decoded(JSON.stringify(source));
    expect(result.cart.lines[0]).toEqual(source.cart.lines[0]);
    expect(JSON.parse(encoded(result))).toEqual(source);
  });

  const invalid: readonly [string, (source: ReturnType<typeof wire>) => unknown][] = [
    ['missing-version', ({ schemaVersion: _version, ...rest }) => rest],
    ['string-version', (s) => ({ ...s, schemaVersion: '1' })],
    ['future-version', (s) => ({ ...s, schemaVersion: 2 })],
    ['empty-session', (s) => ({ ...s, sessionId: '' })],
    ['negative-revision', (s) => ({ ...s, revision: -1 })],
    ['unsafe-revision', (s) => ({ ...s, revision: 9007199254740992 })],
    ['unknown-recovery', (s) => ({ ...s, recovery: 'ASSUME_NOT_SENT' })],
    ['missing-cart', ({ cart: _cart, ...rest }) => rest],
    ['array-cart', (s) => ({ ...s, cart: [] })],
    ['empty-cart-id', (s) => ({ ...s, cart: { ...s.cart, cartId: '' } })],
    ['fractional-cart-revision', (s) => ({ ...s, cart: { ...s.cart, revision: 1.5 } })],
    ['numeric-owner', (s) => ({ ...s, cart: { ...s.cart, ownerSub: 42 } })],
    ['zero-owner', (s) => ({ ...s, cart: { ...s.cart, ownerSub: '0' } })],
    ['long-overflow-owner', (s) => ({ ...s, cart: { ...s.cart, ownerSub: '9223372036854775808' } })],
    ['noncanonical-owner', (s) => ({ ...s, cart: { ...s.cart, ownerSub: '01' } })],
    ['lines-object', (s) => ({ ...s, cart: { ...s.cart, lines: {} } })],
    ['duplicate-product', (s) => ({ ...s, cart: { ...s.cart, lines: [s.cart.lines[0], s.cart.lines[0]] } })],
    ['numeric-product', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0], productId: 42 }] } })],
    ['overflow-product', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0], productId: '9223372036854775808' }] } })],
    ['partial-id', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0], productId: PRODUCT + 'x' }] } })],
    ...['', '0', '-1', '01', '1.0', '1e1'].map((productId): [string, (s: ReturnType<typeof wire>) => unknown] =>
      ['product-' + productId, (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0], productId }] } })]),
    ...[0, -1, 1.5, 2147483648, '2x', '2', null].map((quantity): [string, (s: ReturnType<typeof wire>) => unknown] =>
      ['quantity-' + String(quantity), (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0], quantity }] } })]),
    ['numeric-cents', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0],
      price: { lexeme: '10.00', cents: 1000, eligible: true } }] } })],
    ['partial-cents', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0],
      price: { lexeme: '10.00', cents: '1000x', eligible: true } }] } })],
    ['inconsistent-price', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0],
      price: { lexeme: '10.00', cents: '999', eligible: true } }] } })],
    ['eligible-zero', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0],
      price: { lexeme: '0', cents: '0', eligible: true } }] } })],
    ['eligible-overflow', (s) => ({ ...s, cart: { ...s.cart, lines: [{ ...s.cart.lines[0],
      price: { lexeme: '100000000000000000.00', cents: '10000000000000000000', eligible: true } }] } })],
    ['missing-warning-list', (s) => ({ ...s, cart: { ...s.cart, warnings: null } })],
    ['invalid-warning', (s) => ({ ...s, cart: { ...s.cart, warnings: [{}] } })],
    ['attempts-object', (s) => ({ ...s, attempts: {} })],
  ];
  it.each(invalid)('US3.1 @focus V01 rejects entire envelope: %s, without partial salvage', (_id, change) => {
    const text = JSON.stringify(change(wire()));
    expect(decodeEnvelope(text)).toEqual({ ok: false });
  });

  it.each(['', '{', 'null', '[]', '{}', JSON.stringify(wire()) + 'x',
    JSON.stringify(wire()).replace('"schemaVersion":1', '"schemaVersion":1,"schemaVersion":1'),
    JSON.stringify(wire()).replace('"quantity":2', '"quantity":2,"quantity":3'),
  ])('US3.1 @focus V02 rejects malformed, incomplete or duplicate-key document %#', (text) => {
    expect(decodeEnvelope(text)).toEqual({ ok: false });
  });

  const invalidDomain: readonly [string, (source: ReturnType<typeof domain>) => void][] = [
    ['zero-product', (s) => { s.cart.lines[0]!.productId = '0'; }],
    ['zero-quantity', (s) => { s.cart.lines[0]!.quantity = 0; }],
    ['inconsistent-price', (s) => { s.cart.lines[0]!.price.cents = 999n; }],
  ];
  it.each(invalidDomain)('US3.1 @focus V03 rejects invalid domain on encode: %s', (_id, change) => {
    const source = domain();
    change(source);
    expect(encodeEnvelope(frozen(source))).toEqual({ ok: false });
  });

  it.each(['bearer', 'password', 'passwordRepresentation', 'authorization', 'headers', 'loginPayload'])
    ('US3.1 @focus S01 refuses secret-bearing field [%s] instead of serializing it', (field) => {
      const marker = 'synthetic-sensitive-value'; // Boolean assertions never print the candidate.
      const input = { ...domain(), [field]: marker };
      const result = encodeEnvelope(input);
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result).includes(marker)).toBe(false);
      expect(decodeEnvelope(JSON.stringify({ ...wire(), [field]: marker })).ok).toBe(false);
    });

  it('US3.1 @focus S02 refuses nested secrets, undefined and nonfinite values without omission/coercion', () => {
    const source = domain();
    const values = [
      { ...source, cart: { ...source.cart, bearer: 'synthetic-sensitive-value' } },
      { ...source, revision: NaN }, { ...source, revision: Infinity },
      { ...source, sessionId: undefined },
    ];
    for (const value of values) expect(encodeEnvelope(value).ok).toBe(false);
  });
});

describe('F3-U retained attempts', () => {
  it.each(resumable)
    ('%s @joint6 A01 round-trips %s with original owner, generation and immutable snapshot', (_scenario, state) => {
      const source = domain();
      source.attempts.push(attempt(state));
      const before = frozen(source);
      const result = decoded(encoded(before));
      expect(result).toEqual(before);
      expect(result.attempts[0]!.snapshot.items.map((item: { productId: string }) => item.productId)).toEqual([PRODUCT, OTHER]);
      expect(JSON.parse(encoded(before)).attempts[0]).toEqual(attempt(state));
    });

  const invalidAttempts: readonly [string, (a: ReturnType<typeof attempt>) => unknown][] = [
    ['no-owner', (a) => ({ ...a, ownerSub: null })],
    ['numeric-owner', (a) => ({ ...a, ownerSub: 42 })],
    ['empty-id', (a) => ({ ...a, attemptId: '' })],
    ['unknown-state', (a) => ({ ...a, state: 'NOT_SENT' })],
    ['negative-epoch', (a) => ({ ...a, authEpoch: -1 })],
    ['missing-generation', ({ documentId: _document, ...rest }) => rest],
    ['future-cart-revision', (a) => ({ ...a, cartRevision: 4 })],
    ['snapshot-owner-mismatch', (a) => ({ ...a, snapshot: { ...a.snapshot, ownerSub: OTHER } })],
    ['empty-snapshot', (a) => ({ ...a, snapshot: { ...a.snapshot, items: [] } })],
    ['duplicate-snapshot-product', (a) => ({ ...a, snapshot: { ...a.snapshot, items: [a.snapshot.items[0], a.snapshot.items[0]] } })],
    ['bad-snapshot-quantity', (a) => ({ ...a, snapshot: { ...a.snapshot, items: [{ ...a.snapshot.items[0], quantity: 0 }] } })],
    ['bad-snapshot-price', (a) => ({ ...a, snapshot: { ...a.snapshot, items: [{ ...a.snapshot.items[0], unitPrice: '10.0x' }] } })],
    ['secret-in-attempt', (a) => ({ ...a, bearer: 'synthetic-sensitive-value' })],
    ['secret-in-snapshot', (a) => ({ ...a, snapshot: { ...a.snapshot, password: 'synthetic-sensitive-value' } })],
  ];
  it.each(invalidAttempts)('US3.4 @joint6 A02 rejects invalid attempt/reference %s as a whole', (_id, change) => {
    expect(decodeEnvelope(JSON.stringify({ ...wire(), attempts: [change(attempt())] }))).toEqual({ ok: false });
  });

  it('US3.4 @joint6 A03 rejects duplicate attempt identities without dropping either record', () => {
    expect(decodeEnvelope(JSON.stringify({ ...wire(), attempts: [attempt(), attempt()] }))).toEqual({ ok: false });
  });

  it('US3.4 @joint6 A04 retains multiple uncertainties after their original cart was discarded', () => {
    const first = attempt();
    const second = { ...attempt(), attemptId: 'attempt-older', cartId: 'discarded-cart',
      cartRevision: 99, ownerSub: OTHER, snapshot: { ...attempt().snapshot, ownerSub: OTHER } };
    const source = { ...wire(), cart: { ...wire().cart, cartId: 'new-cart', revision: 0,
      ownerSub: null, lines: [], warnings: [] }, attempts: [first, second] };
    const restored = decoded(JSON.stringify(source));
    expect(restored.attempts).toEqual([first, second]);
    expect(JSON.parse(encoded(restored))).toEqual(source);
  });

  it.each(resumable)
    ('%s @joint6 A05 resumes %s conservatively, never as not-sent or confirmed', async (_scenario, state) => {
      const { resumeAttempt } = await import('../../src/domain/attempt');
      const original = frozen(domainAttempt(state));
      const resumed = resumeAttempt(original, 'document-new');
      expect(resumed).toEqual({ ...original, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] });
      expect(resumed.snapshot).toEqual(original.snapshot);
      expect(original).toEqual(attempt(state));
      expect(resumed.documentId).toBe('document-old');
    });

  it('US3.4 @joint6 A06 resumed snapshot is detached from mutable source and deeply protected', async () => {
    const { resumeAttempt } = await import('../../src/domain/attempt');
    const original = domainAttempt();
    const expected = attempt();
    const resumed = resumeAttempt(original, 'document-new');
    expect(Object.isFrozen(original.snapshot)).toBe(false);
    expect(Object.isFrozen(original.snapshot.items[0])).toBe(false);
    expect(Object.isFrozen(original.warnings)).toBe(false);
    original.snapshot.ownerSub = fixtureValue(exact.parseId(OTHER));
    original.snapshot.items[0]!.quantity = fixtureValue(exact.parseQuantity('99'));
    original.snapshot.items[0]!.unitPrice = '99.00';
    original.warnings.length = 0;
    expect(resumed.snapshot).toEqual(expected.snapshot);
    expect(resumed.ownerSub).toBe(OWNER);
    expect(resumed.warnings).toEqual(['OUTCOME_UNKNOWN']);
    expect(Object.isFrozen(resumed.snapshot)).toBe(true);
    expect(Object.isFrozen(resumed.snapshot.items)).toBe(true);
    expect(Object.isFrozen(resumed.snapshot.items[0])).toBe(true);
  });
});
