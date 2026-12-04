/**
 * T031: test authorship only. No providers, execution, RED or GREEN.
 * Oracles: US4.2/4/5/6/7/9/10/11/12, FR-014..019/031, validation-matrix,
 * api-consumption (complete ASCII grammar), consumer-behavior and data-model.
 * US4.1/3/8 have no U cell; their I coverage is in integration/us4-identity.
 * Each title has exactly one stage; cp5/joint6 are reserved for C5/C6.
 *
 * Test-first protocol for future T034:
 * decodePasswordEntry(mode: COMMON|ESCAPED_JSON, input) ->
 *   {ok:true,value:string}|{ok:false,error:string}; fixed error, never parser text.
 * createPasswordEntry() -> setValue(text), switchMode(mode), clear(), snapshot(),
 *   read(); snapshot {mode,literal,representation,notice}; read uses that decoder.
 * clear is used after submit/cancel/unmount; browser wiring belongs to T032/T037.
 *
 * Future T036 pure reduceIdentity(state:unknown,event:unknown) validates its
 * input boundary and returns the next immutable state:
 * state {envelope,authentication,candidate,notice}; authentication has
 * {state,ownerSub,bearer,expiresAt,authEpoch}. Events: LOGIN_CANDIDATE {candidate},
 * EXPIRE, LOSE_TOKEN, REQUEST_LOGOUT, RESOLVE_NOTICE {accept,newCartId},
 * ADD {product,quantity}. Notice {kind:DISCARD_CART,discardCart:true,
 * doesNotUndoSend:boolean}; candidate is transient and must not enter envelope.
 * Empty anonymous state comes from real session hydration in I. Same-ID login
 * commits immediately; B remains a candidate until explicit acceptance. Accept
 * creates an empty cart, advances epoch, preserves attempt records. U does not
 * fabricate a checkout/result transition: cp5 seeds its documented postcondition;
 * the actual 201 -> empty -> new cart chain is I. No verification of JWT signature
 * or server authorization is claimed here. Missing modules block later collection,
 * never constitute functional RED. All sensitive assertions publish booleans only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPasswordEntry, decodePasswordEntry } from '../../src/domain/passwordEntry';
import { reduceIdentity } from '../../src/domain/identity';

const A = '9007199254740992';
const B = '9007199254740993';
const MAX = '9223372036854775807';
const PRODUCT = '9223372036854775806';
const bearerA = 'test-only-sensitive-A';
const bearerB = 'test-only-sensitive-B';
const NOW = 1793966400000;

// Never let a parser/SUT exception publish operands as an uncaught test failure.
function safe<T>(action: () => T): T {
  try { return action(); } catch { throw new Error('F4_U_UNEXPECTED_EXCEPTION'); }
}
function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(left, (_k, v) => typeof v === 'bigint' ? String(v) : v) ===
    JSON.stringify(right, (_k, v) => typeof v === 'bigint' ? String(v) : v);
}
function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen); Object.freeze(value);
  }
  return value;
}
function auth(ownerSub = A, bearer = bearerA) {
  return { state: 'AUTHENTICATED', ownerSub, bearer, expiresAt: NOW + 3600000, authEpoch: 4, name: 'Conta igual' };
}
function cart(ownerSub: string | null = A, empty = false) {
  return { cartId: 'cart-u4', revision: 3, ownerSub,
    lines: empty ? [] : [{ productId: PRODUCT, name: 'Produto', quantity: 2,
      price: { lexeme: '10.00', cents: 1000n, eligible: true } }], warnings: ['PREVIEW_STALE'] };
}
function attempt(state = 'UNCERTAIN') {
  return { attemptId: 'attempt-u4', ownerSub: A, cartId: 'cart-u4', cartRevision: 3,
    authEpoch: 4, documentId: 'document-u4', state,
    snapshot: { ownerSub: A, items: [{ productId: PRODUCT, quantity: 2, name: 'Produto', unitPrice: '10.00' }] },
    warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [] };
}
function initial(ownerSub: string | null = A, empty = false) {
  return { envelope: { schemaVersion: 1, sessionId: 'session-u4', revision: 8, recovery: 'READY',
    cart: cart(ownerSub, empty), attempts: [] as ReturnType<typeof attempt>[] },
  authentication: auth(), candidate: null, notice: null };
}
function step(state: unknown, event: unknown) {
  return safe(() => reduceIdentity(frozen(state), event));
}
const product = { id: PRODUCT, name: 'Produto', image: 'https://images.invalid/p.png',
  price: { lexeme: '10.00', cents: 1000n, eligible: true } };

let effects = 0;
let logs = 0;
beforeEach(() => {
  effects = 0; logs = 0;
  // No spy retains console arguments. Pure domain functions have no log effects.
  const log = () => { logs++; };
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, log])) });
  const forbidden = () => { effects++; throw new Error('F4_U_UNEXPECTED_EFFECT'); };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
});
afterEach(() => {
  try { expect(effects === 0).toBe(true); expect(logs === 0).toBe(true); }
  finally { vi.unstubAllGlobals(); }
});

// Neutral IDs only in titles; never interpolate representation/password operands.
const valid: readonly [string, string, string][] = [
  ['V01', '""', ''], ['V02', '"abc"', 'abc'],
  ['V03', '"\\u0000abc"', '\u0000abc'], ['V04', '"ab\\u0000cd"', 'ab\u0000cd'],
  ['V05', '"abc\\u0000"', 'abc\u0000'], ['V06', '" \\u0000 "', ' \u0000 '],
  ['V07', '"\\r\\n"', '\r\n'], ['V08', '"\\b\\f\\t"', '\b\f\t'],
  ['V09', '"\\u000D\\u000a"', '\r\n'], ['V10', '"  abc  "', '  abc  '],
  ['V11', '"\\u00e9"', '\u00e9'], ['V12', '"e\\u0301"', 'e\u0301'],
  ['V13', '"\\uD83D\\uDE00"', '\uD83D\uDE00'],
  ['V14', '"\\uD800"', '\uD800'], ['V15', '"\\uDC00"', '\uDC00'],
  ['V16', '"\\uDC00\\uD800"', '\uDC00\uD800'],
  ['V17', '"\\\"\\\\\\/"', '"\\/'],
  ['V18', '"\\\\u0000"', '\\u0000'], ['V19', '"\\u005Cu0000"', '\\u0000'],
  ['V20', '"%00+%5Cu0000"', '%00+%5Cu0000'],
  ['V21', '"' + 'a'.repeat(65) + '"', 'a'.repeat(65)],
];
const invalid: readonly [string, string][] = [
  ['X01', ''], ['X02', 'abc'], ['X03', "'abc'"], ['X04', 'null'],
  ['X05', '[]'], ['X06', '{}'], ['X07', 'true'], ['X08', '42'],
  ['X09', ' "abc"'], ['X10', '"abc" '], ['X11', '\t"abc"'],
  ['X12', '"abc"\r\n'], ['X13', '\uFEFF"abc"'], ['X14', '"abc"\uFEFF'],
  ['X15', '"a""b"'], ['X16', '"a"x'], ['X17', '"a'], ['X18', '"a\\'],
  ['X19', '"\\x00"'], ['X20', '"\\v"'], ['X21', '"\\0"'],
  ['X22', '"\\u000"'], ['X23', '"\\u00G0"'], ['X24', '"\\U0000"'],
  ['X25', '"\\u{0000}"'], ['X26', '"a"\u0000'], ['X27', '"a\u0000b"'],
  ['X28', '"a\rb"'], ['X29', '"a\nb"'], ['X30', '"a\tb"'],
  ['X31', '"é"'], ['X32', '"😀"'], ['X33', '"\uD800"'], ['X34', '"\uDC00"'],
  ['X35', '"\\u"'], ['X36', '"\\u12"'], ['X37', '"\\u123"'],
  ['X38', '"a"/*x*/'], ['X39', '\n"a"'],
];

describe('F4-U password entry', () => {
  it.each(valid)('US4.4 @focus P01 accepts complete representation vector %s once', (_id, input, expected) => {
    const result = safe(() => decodePasswordEntry('ESCAPED_JSON', input));
    expect(result.ok).toBe(true);
    expect(result.ok && result.value === expected).toBe(true);
  });
  it.each(invalid)('US4.4 @focus P02 rejects whole representation vector %s with one fixed error', (_id, input) => {
    const result = safe(() => decodePasswordEntry('ESCAPED_JSON', input));
    const reference = safe(() => decodePasswordEntry('ESCAPED_JSON', 'not-a-string'));
    expect(result.ok).toBe(false);
    expect(!result.ok && !reference.ok && typeof result.error === 'string' &&
      result.error.length > 0 && result.error === reference.error).toBe(true);
    expect(!('value' in result)).toBe(true);
  });
  it.each(Array.from({ length: 128 }, (_, code) => [code] as const))
    ('US4.4 @focus P03 checks every literal ASCII grammar position vector %i', (code) => {
      const input = '"' + String.fromCharCode(code) + '"';
      const result = safe(() => decodePasswordEntry('ESCAPED_JSON', input));
      const allowed = code >= 0x20 && code <= 0x7e && code !== 0x22 && code !== 0x5c;
      expect(result.ok === allowed).toBe(true);
      if (allowed) expect(result.ok && result.value === String.fromCharCode(code)).toBe(true);
    });
  it('US4.4 @focus P07 checks every ASCII escape discriminator and all four hexadecimal positions', () => {
    const escapes: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
    for (let code = 0; code < 128; code++) {
      const char = String.fromCharCode(code);
      const result = safe(() => decodePasswordEntry('ESCAPED_JSON', '"\\' + char + '"'));
      const allowed = Object.hasOwn(escapes, char);
      expect(result.ok === allowed).toBe(true);
      if (allowed) expect(result.ok && result.value === escapes[char]).toBe(true);
      for (let position = 0; position < 4; position++) {
        const digits = '0000'.split(''); digits[position] = char;
        const hex = digits.join('');
        const decoded = safe(() => decodePasswordEntry('ESCAPED_JSON', '"\\u' + hex + '"'));
        const isHex = /^[0-9A-Fa-f]$/.test(char);
        expect(decoded.ok === isHex).toBe(true);
        if (isHex) expect(decoded.ok && decoded.value === String.fromCharCode(Number.parseInt(hex, 16))).toBe(true);
      }
    }
  });
  it.each([...valid.map(([id, _input, value]) => [id, value] as const),
    ['L01', '\\u0000'], ['L02', '"\\u0000"'], ['L03', 'é\u0000\r\n\\/  ']] as const)
    ('US4.4 @focus P04 common entry is literal with no normalization or retroactive limits vector %s', (_id, value) => {
      const result = safe(() => decodePasswordEntry('COMMON', value));
      expect(result.ok && result.value === value).toBe(true);
    });
  it.each(['COMMON', 'ESCAPED_JSON'] as const)
    ('US4.4 @focus P05 mode change clears both buffers with notice from %s', (mode) => {
      const entry = safe(() => createPasswordEntry());
      safe(() => entry.switchMode(mode)); safe(() => entry.setValue('sensitive-test-buffer'));
      safe(() => entry.switchMode(mode === 'COMMON' ? 'ESCAPED_JSON' : 'COMMON'));
      const s = safe(() => entry.snapshot());
      expect(s.literal === '' && s.representation === '').toBe(true);
      expect(typeof s.notice === 'string' && s.notice.length > 0 && !s.notice.includes('sensitive-test-buffer')).toBe(true);
    });
  it.each(['COMMON', 'ESCAPED_JSON'] as const)
    ('US4.4 @focus P06 explicit clear removes transient buffers in %s', (mode) => {
      const entry = safe(() => createPasswordEntry()); safe(() => entry.switchMode(mode));
      safe(() => entry.setValue(mode === 'COMMON' ? 'test-buffer' : '"test-buffer"'));
      expect(safe(() => entry.read()).ok).toBe(true);
      safe(() => entry.clear());
      const s = safe(() => entry.snapshot());
      expect(s.literal === '' && s.representation === '').toBe(true);
    });
});

describe('F4-U identity transitions', () => {
  it.each([A, MAX])('US4.2 @focus O01 login binds anonymous items by exact subject [%s]', (sub) => {
    const source = initial(null); const before = cart(null);
    const next = step(source, { type: 'LOGIN_CANDIDATE', candidate: auth(sub) });
    expect(next.envelope.cart.ownerSub === sub).toBe(true);
    expect(equal(next.envelope.cart.lines, before.lines) && equal(next.envelope.cart.warnings, before.warnings)).toBe(true);
    expect(next.envelope.cart.revision > before.revision).toBe(true);
    expect(equal(source.envelope.cart, before)).toBe(true);
  });
  it.each(['EXPIRE', 'LOSE_TOKEN'])('US4.5 @focus O02 credential loss preserves bound cart for event %s', (type) => {
    const source = initial(); const next = step(source, { type });
    expect(equal(next.envelope.cart, source.envelope.cart)).toBe(true);
    expect(next.authentication.bearer === null).toBe(true);
    expect(next.notice === null && next.candidate === null).toBe(true);
  });
  it('US4.5 @focus O03 same subject renewal preserves all cart warnings and composition', () => {
    const source = step(initial(), { type: 'EXPIRE' });
    const next = step(source, { type: 'LOGIN_CANDIDATE', candidate: auth(A, 'test-only-renewal') });
    expect(equal(next.envelope.cart, source.envelope.cart)).toBe(true);
    expect(next.notice === null && next.candidate === null).toBe(true);
    expect(next.authentication.ownerSub === A && next.authentication.authEpoch > source.authentication.authEpoch).toBe(true);
  });
  it.each(['logout', 'switch'] as const)
    ('US4.6 @focus O04 cancellation and acceptance of %s require prior discard notice', (action) => {
      const source = initial();
      const pending = step(source, action === 'logout' ? { type: 'REQUEST_LOGOUT' } :
        { type: 'LOGIN_CANDIDATE', candidate: auth(B, bearerB) });
      expect(equal(pending.envelope, source.envelope) && equal(pending.authentication, source.authentication)).toBe(true);
      expect(pending.notice?.kind === 'DISCARD_CART' && pending.notice.discardCart === true).toBe(true);
      expect(action !== 'switch' || pending.candidate?.ownerSub === B).toBe(true);
      const cancelled = step(pending, { type: 'RESOLVE_NOTICE', accept: false, newCartId: 'unused' });
      expect(equal(cancelled.envelope, source.envelope) && equal(cancelled.authentication, source.authentication)).toBe(true);
      expect(cancelled.candidate === null && cancelled.notice === null).toBe(true);
      const accepted = step(pending, { type: 'RESOLVE_NOTICE', accept: true, newCartId: 'cart-new' });
      expect(accepted.envelope.cart.lines.length === 0 && accepted.envelope.cart.cartId === 'cart-new').toBe(true);
      expect(accepted.authentication.ownerSub === (action === 'logout' ? null : B)).toBe(true);
      expect(accepted.authentication.authEpoch > source.authentication.authEpoch && accepted.candidate === null).toBe(true);
      expect(equal(source, initial())).toBe(true);
    });
  it('US4.7 @focus O05 adjacent Long subjects remain different despite equal presentation labels', () => {
    const source = initial();
    const next = step(source, { type: 'LOGIN_CANDIDATE', candidate: { ...auth(B, bearerB), name: 'Conta igual' } });
    expect(next.envelope.cart.ownerSub === A && next.authentication.ownerSub === A).toBe(true);
    expect(next.candidate?.ownerSub === B && next.notice?.discardCart === true).toBe(true);
  });
  it.each([['N01', null], ['N02', 42], ['N03', '0'], ['N04', '9223372036854775808']] as const)
    ('US4.7 @focus O11 unreadable candidate identity cannot replace original owner vector %s', (_id, sub) => {
      const source = step(initial(), { type: 'LOSE_TOKEN' });
      const next = step(source, { type: 'LOGIN_CANDIDATE', candidate: { ...auth(), ownerSub: sub } });
      expect(equal(next.envelope, source.envelope) && next.authentication.bearer === null).toBe(true);
      expect(next.candidate === null).toBe(true);
    });
  it('US4.10 @focus O06 first authenticated item binds immediately and logout discards it', () => {
    const source = initial(null, true);
    const added = step(source, { type: 'ADD', product, quantity: '1' });
    expect(added.envelope.cart.ownerSub === A && added.envelope.cart.lines.length === 1).toBe(true);
    const pending = step(added, { type: 'REQUEST_LOGOUT' });
    expect(pending.notice?.discardCart === true && pending.envelope.cart.ownerSub === A).toBe(true);
    const next = step(pending, { type: 'RESOLVE_NOTICE', accept: true, newCartId: 'cart-empty' });
    expect(next.envelope.cart.lines.length === 0 && next.authentication.bearer === null).toBe(true);
  });
  it('US4.10 @focus O07 genuinely anonymous first item remains anonymous', () => {
    const source = { ...initial(null, true), authentication: {
      state: 'ANONYMOUS', ownerSub: null, bearer: null, expiresAt: null, authEpoch: 0 } };
    const next = safe(() => reduceIdentity(frozen(source), { type: 'ADD', product, quantity: '1' }));
    expect(next.envelope.cart.ownerSub === null && next.envelope.cart.lines.length === 1).toBe(true);
  });
  it.each(['renew', 'switch'] as const)
    ('US4.12 @focus O08 first-item cart survives expiration then %s follows owner policy', (action) => {
      const first = step(initial(null, true), { type: 'ADD', product, quantity: '1' });
      const expired = step(first, { type: 'EXPIRE' });
      const next = step(expired, { type: 'LOGIN_CANDIDATE', candidate: auth(action === 'renew' ? A : B) });
      expect(equal(next.envelope.cart, first.envelope.cart)).toBe(true);
      expect(action === 'renew' ? next.notice === null : next.notice?.discardCart === true).toBe(true);
      if (action === 'switch') {
        const accepted = step(next, { type: 'RESOLVE_NOTICE', accept: true, newCartId: 'cart-b' });
        expect(accepted.envelope.cart.lines.length === 0 && accepted.authentication.ownerSub === B).toBe(true);
      }
    });
  it.each(['switch', 'renew', 'expire-switch'] as const)
    ('US4.11 US4.12 @cp5 O09 post-purchase first item then %s retains owner policy', (action) => {
    const source = initial(null, true); // Documented successful-checkout postcondition, not a simulated 201.
    const next = step(source, { type: 'ADD', product, quantity: '1' });
    expect(next.envelope.cart.ownerSub === A && next.authentication.authEpoch === source.authentication.authEpoch).toBe(true);
    const current = action === 'switch' ? next : step(next, { type: 'EXPIRE' });
    const pending = step(current, { type: 'LOGIN_CANDIDATE', candidate: auth(action === 'renew' ? A : B, bearerB) });
    expect(equal(pending.envelope.cart, next.envelope.cart)).toBe(true);
    if (action === 'renew') expect(pending.notice === null && pending.authentication.ownerSub === A).toBe(true);
    else {
      expect(pending.notice?.discardCart === true && pending.envelope.cart.ownerSub === A).toBe(true);
      const accepted = step(pending, { type: 'RESOLVE_NOTICE', accept: true, newCartId: 'cart-b' });
      expect(accepted.envelope.cart.lines.length === 0 && accepted.authentication.ownerSub === B).toBe(true);
    }
  });
  it.each([['IN_FLIGHT', 'switch'], ['UNCERTAIN', 'switch'], ['IN_FLIGHT', 'logout'], ['UNCERTAIN', 'logout']] as const)
    ('US4.9 @joint6 O10 protects original attempt in state %s during %s', (state, action) => {
      const source = initial(); source.envelope.attempts.push(attempt(state));
      const pending = step(source, action === 'logout' ? { type: 'REQUEST_LOGOUT' } :
        { type: 'LOGIN_CANDIDATE', candidate: auth(B, bearerB) });
      expect(pending.notice?.discardCart === true && pending.notice.doesNotUndoSend === true).toBe(true);
      const cancelled = step(pending, { type: 'RESOLVE_NOTICE', accept: false, newCartId: 'unused' });
      expect(equal(cancelled.envelope, source.envelope)).toBe(true);
      const next = step(pending, { type: 'RESOLVE_NOTICE', accept: true, newCartId: 'cart-b' });
      expect(equal(next.envelope.attempts, source.envelope.attempts) && next.envelope.cart.lines.length === 0).toBe(true);
      expect(next.envelope.attempts[0]?.ownerSub === A && next.authentication.ownerSub === (action === 'logout' ? null : B)).toBe(true);
    });
});
