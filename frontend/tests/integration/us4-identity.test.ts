/**
 * T031 authorship only, no diagnosis/RED/GREEN. I cells US4.1..12.
 * Sources: spec US4, validation-matrix, data-model, consumer-behavior,
 * api-consumption incl. ASCII grammar/D009-01. Each title has one stage tag.
 * All contexts run through real HttpClient/exact/session/password/login/auth
 * adapters. Only network, clock and storage are controlled ports. No SUT mock,
 * fallback provider, skipped assertion or fabricated implementation.
 *
 * Future T035 protocol already used by F3:
 * createLogin(http); createAuthentication({login,now}) -> login(credentials),
 * snapshot() {state,ownerSub,bearer,expiresAt,authEpoch}. Local clock is UX only.
 * Future T036 createIdentity({session,storage,authentication,newCartId}) ->
 * login({name,password}), submitLogin({name,entry}), command(CartCommand),
 * requestLogout(), resolveNotice(accept), confirm(), snapshot(). Mutators may be async.
 * Focal anonymous confirm() returns {kind:AUTHENTICATION_REQUIRED,route:'/#/login'}
 * as the navigation intent required by US4.1/consumer-behavior/api-consumption;
 * it does not run checkout, call login or send orders. This is the test-first
 * protocol for the future identity coordinator, not a provider supplied by tests.
 * snapshot {envelope,authentication,candidateSub,notice,canSubmit,needsLogin,error}.
 * submitLogin reads the real PasswordEntry, refuses invalid input before HTTP,
 * and clears buffers after use; UI cancel/unmount/focus are T032/T037.
 * login keeps candidate B separate until notice accepted, preserving committed
 * authentication A. Internal candidate preparation/commit is an auth concern;
 * this contract does not authorize a test-side implementation of it.
 * notice {kind:DISCARD_CART,discardCart:true,doesNotUndoSend:boolean}.
 * project() returns public view {cart,attempts,knownResult}; foreign data hidden.
 *
 * cp5/joint6 load T042/T050 checkout only inside those cases, using the F3
 * protocol. A checkout is made from the current identity envelope/authentication;
 * a new identity coordinator is mounted from its result with the same auth.
 * This explicit handoff tests actual 201/recusal, not a fake checkout transition.
 * Full live UI composition is B. Missing future modules mean blocked preparation
 * in T033, never functional RED. Controlled JWTs are unsigned test transport data,
 * not proof of Java login/roles/signature. R/J/M remain separate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { createHttpClient, type FetchPort } from '../../src/api/http';
import { createProducts } from '../../src/api/products';
import { createLogin } from '../../src/api/login';
import { createAuthentication } from '../../src/domain/authentication';
import { createIdentity } from '../../src/domain/identity';
import { createPasswordEntry } from '../../src/domain/passwordEntry';
import { exact } from '../../src/domain/exact';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';

const A = '9007199254740992';
const B = '9007199254740993';
const MAX = '9223372036854775807';
const PRODUCT = '9223372036854775806';
const ORIGIN = 'http://127.0.0.1:5173';
const NOW = Date.parse('2026-11-06T12:00:00Z');
const NAME = '  Conta é\u0301  ';
const PASSWORD = 'public-test-only-sensitive';
const contexts = [['root', ''], ['api', '/api']] as const;

function safe<T>(fn: () => T): T {
  try { return fn(); } catch { throw new Error('F4_I_UNEXPECTED_EXCEPTION'); }
}
async function run<T>(fn: () => Promise<T> | T): Promise<T> {
  try { return await fn(); } catch { throw new Error('F4_I_UNEXPECTED_ASYNC_EXCEPTION'); }
}
function equal(a: unknown, b: unknown): boolean {
  const stringify = (x: unknown) => JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? String(v) : v);
  return stringify(a) === stringify(b);
}
// Detached test oracles: structuredClone preserves bigint and UTF-16 strings.
// No expected value remains an alias of the coordinator's live state.
function independent<T>(value: T): T { return safe(() => structuredClone(value)); }
function assertRenewed(authentication: {
  state: string; ownerSub: string | null; bearer: string | null; expiresAt: number | null;
}, now: number, previousExpiry: number | null): void {
  expect(authentication.state === 'AUTHENTICATED' && authentication.ownerSub === A).toBe(true);
  expect(typeof authentication.bearer === 'string' && authentication.bearer.length > 0).toBe(true);
  expect(typeof authentication.expiresAt === 'number' && Number.isFinite(authentication.expiresAt) &&
    authentication.expiresAt > now && typeof previousExpiry === 'number' &&
    authentication.expiresAt > previousExpiry).toBe(true);
}
function jwt(claims: unknown): string {
  return Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify(claims)).toString('base64url') + '.Zml4dHVyZQ';
}
function token(sub: unknown = A, extra = {}, now = NOW) {
  return jwt({ sub, name: 'Conta igual', iat: now / 1000, exp: now / 1000 + 3600, ...extra });
}
function loginBody(sub: unknown = A, extra = {}) {
  return JSON.stringify({ accessToken: token(sub, extra), tokenType: 'Bearer' });
}
function wire(ownerSub: string | null = null, empty = false) {
  return { schemaVersion: 1, sessionId: 'session-i4', revision: 8, recovery: 'READY',
    cart: { cartId: 'cart-i4', revision: 3, ownerSub,
      lines: empty ? [] : [{ productId: PRODUCT, name: 'Produto', quantity: 2,
        price: { lexeme: '10.00', cents: '1000', eligible: true } }], warnings: ['PREVIEW_STALE'] },
    attempts: [] as ReturnType<typeof attempt>[] };
}
function attempt(state = 'UNCERTAIN') {
  return { attemptId: 'attempt-old', ownerSub: A, cartId: 'cart-i4', cartRevision: 3,
    authEpoch: 1, documentId: 'document-i4', state,
    snapshot: { ownerSub: A, items: [{ productId: PRODUCT, quantity: 2, name: 'Produto', unitPrice: '10.00' }] },
    warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [] };
}
function order(owner = A) {
  return '{"id":9223372036854775805,"accountId":' + owner + ',"createdAt":"2026-11-06T12:00:00Z",' +
    '"status":"WAITING_PAYMENT","items":[{"productId":' + PRODUCT +
    ',"quantity":2,"unitPrice":"10.00","subtotal":"20.00"}],"total":"20.00"}';
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

let ambient = 0;
let logged = 0;
let checks: (() => void)[] = [];
// Secrets stay transiently in memory solely for boolean leak predicates.
let sensitive: string[] = [];
function remember(...values: string[]) { sensitive.push(...values.filter(value => value.length > 0)); }
function clean(value: unknown): boolean {
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value, (_k, v) => typeof v === 'bigint' ? String(v) : v);
    return typeof text === 'string' && sensitive.every(secret => !text.includes(secret) &&
      !text.includes(JSON.stringify(secret).slice(1, -1)));
  } catch { return false; }
}
beforeEach(() => {
  ambient = 0; logged = 0; checks = []; sensitive = [NAME, PASSWORD];
  // Count all logging, rather than retain credentials in a mock call history.
  const log = () => { logged++; };
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, log])) });
  const forbidden = () => { ambient++; throw new Error('F4_I_UNEXPECTED_AMBIENT_EFFECT'); };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
});
afterEach(() => {
  try {
    checks.forEach(check => check());
    expect(ambient === 0 && logged === 0).toBe(true);
  } finally { sensitive = []; vi.unstubAllGlobals(); }
});

function memory(initial = wire()) {
  const values = new Map([[SESSION_KEY, JSON.stringify(initial)]]);
  const writes: string[] = [];
  let removes = 0;
  const storage = createSessionStorage({ getStorage: () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); writes.push(value); },
    removeItem: (key: string) => { removes++; values.delete(key); },
  }) });
  checks.push(() => {
    expect(removes === 0 && [...values.keys()].every(k => k === SESSION_KEY)).toBe(true);
    expect([...writes, ...values.values()].every(text => clean(text) &&
      !/"(?:password|passwordRepresentation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(text))).toBe(true);
  });
  return { storage, raw: () => values.get(SESSION_KEY), writes };
}
type Reply = { status: number; body: string };
function controlled(context: string, clock: () => number) {
  let response: Reply = { status: 200, body: loginBody() };
  let orderResponse: Reply | Promise<Reply> = { status: 201, body: order() };
  let expectedName = NAME;
  let expectedPassword = PASSWORD;
  let expectedBearer = token();
  let logins = 0; let posts = 0; let gets = 0; let unsafe = 0; let unexpected = 0; let nativeJson = 0;
  let ordersAllowed = false;
  const posted = deferred<void>();
  remember(expectedBearer);
  const fetch: FetchPort = async (url, init) => {
    const target = new URL(url); const headers = new Headers(init.headers);
    if (target.origin !== ORIGIN || target.search !== '' || target.hash !== '' || !clean(url) ||
        init.credentials !== 'omit' || init.redirect !== 'error' || headers.has('Cookie') || headers.has('Idempotency-Key')) unsafe++;
    let reply: Reply;
    if (target.pathname === context + '/login' && init.method === 'POST') {
      logins++;
      // Compute booleans before returning, assert outside HTTP catch; retain no body.
      try {
        const body = JSON.parse(String(init.body));
        if (!equal(Object.keys(body).sort(), ['name', 'password']) || body.name !== expectedName ||
            body.password !== expectedPassword || headers.has('Authorization') ||
            headers.get('Content-Type') !== 'application/json') unsafe++;
      } catch { unsafe++; }
      reply = response;
    } else if (target.pathname === context + '/products/' + PRODUCT && init.method === 'GET') {
      gets++;
      if (headers.has('Authorization') || init.body !== undefined) unsafe++;
      reply = { status: 200, body: '{"id":' + PRODUCT + ',"name":"Produto","image":"https://images.invalid/p.png",' +
        '"description":"Descrição","categories":[],"price":10.00}' };
    } else if (target.pathname === context + '/orders' && init.method === 'POST') {
      posts++;
      if (headers.get('Authorization') !== 'Bearer ' + expectedBearer || init.body !==
        '{"items":[{"productId":' + PRODUCT + ',"quantity":2}]}') unsafe++;
      posted.resolve(); reply = await orderResponse;
    } else { unexpected++; throw new Error('F4_I_UNEXPECTED_ROUTE'); }
    return { status: reply.status, redirected: false,
      headers: new Headers({ 'Content-Type': 'application/json' }), text: async () => reply.body,
      json: async () => { nativeJson++; throw new Error('F4_I_NATIVE_JSON_FORBIDDEN'); } };
  };
  const result = safe(() => createHttpClient({ origin: ORIGIN, context, fetch, codec: exact }));
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F4_I_HTTP_CONFIGURATION');
  checks.push(() => {
    expect(unsafe === 0 && unexpected === 0 && nativeJson === 0).toBe(true);
    expect(posts <= (ordersAllowed ? 1 : 0)).toBe(true);
  });
  return { http: result.client, products: createProducts(result.client), posted: posted.promise,
    logins: () => logins, posts: () => posts, gets: () => gets,
    respond: (reply: Reply) => {
      response = reply;
      try {
        const value = JSON.parse(reply.body);
        if (typeof value?.accessToken === 'string') remember(value.accessToken);
      } catch { /* Deliberately malformed response, no diagnostic operands. */ }
    },
    expectCredential: (name: string, password: string) => {
      expectedName = name; expectedPassword = password; remember(password);
    },
    account: (sub: string, extra = {}) => {
      expectedBearer = token(sub, extra, clock()); remember(expectedBearer);
      response = { status: 200, body: JSON.stringify({ accessToken: expectedBearer, tokenType: 'Bearer' }) };
    },
    orderReply: (reply: Reply | Promise<Reply>) => { ordersAllowed = true; orderResponse = reply; },
    allowOrder: () => { ordersAllowed = true; },
  };
}
function setup(context: string, initial = wire()) {
  let now = NOW; let cartSequence = 0;
  const store = memory(initial); const api = controlled(context, () => now);
  const authentication = safe(() => createAuthentication({ login: createLogin(api.http), now: () => now }));
  const session = safe(() => hydrateSession({ storage: store.storage, sessionId: 'session-i4', documentId: 'document-i4' }));
  expect(session.kind === 'ready').toBe(true);
  if (session.kind !== 'ready') throw new Error('F4_I_FIXTURE_NOT_READY');
  const mount = (envelope = session.envelope) => safe(() => createIdentity({
    session: { ...session, envelope }, storage: store.storage, authentication,
    newCartId: () => 'cart-i4-new-' + (++cartSequence),
  }));
  const identity = mount();
  return { store, api, authentication, session, identity, mount,
    now: () => now, expire: () => { now = NOW + 3601000; } };
}
type Harness = ReturnType<typeof setup>;
function snapshot(h: Harness) { return safe(() => h.identity.snapshot()); }
function sameCart(h: Harness, expected: unknown) { expect(equal(snapshot(h).envelope.cart, expected)).toBe(true); }
async function signIn(h: Harness, sub = A) {
  h.api.account(sub);
  await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
}
async function checkout(h: Harness) {
  const { createCheckout } = await run(() => import('../../src/domain/checkout'));
  h.api.allowOrder();
  return safe(() => createCheckout({ session: { ...h.session, envelope: snapshot(h).envelope },
    storage: h.store.storage, http: h.api.http, products: h.api.products,
    authentication: h.authentication, newAttemptId: () => 'attempt-new' }));
}
function neutralError(h: Harness) {
  const s = snapshot(h);
  expect(typeof s.error === 'string' && s.error.length > 0 && clean(s.error)).toBe(true);
  expect(s.canSubmit === false).toBe(true);
}
const productId = exact.parseId(PRODUCT);
if (!productId.ok) throw new Error('F4_I_INVALID_PRODUCT_FIXTURE_ID');
const product = { id: productId.value, name: 'Produto', image: 'https://images.invalid/p.png',
  price: { lexeme: '10.00', cents: 1000n, eligible: true } };

const vectors: readonly [string, string, string][] = [
  ['V01', '"\\u0000ab"', '\u0000ab'], ['V02', '"ab\\u0000cd"', 'ab\u0000cd'],
  ['V03', '"ab\\u0000"', 'ab\u0000'], ['V04', '" \\u0000 "', ' \u0000 '],
  ['V05', '"\\r\\n\\t\\b\\f"', '\r\n\t\b\f'],
  ['V06', '"\\u00E9"', 'é'], ['V07', '"e\\u0301"', 'e\u0301'],
  ['V08', '"\\uD83D\\uDE00"', '😀'], ['V09', '"\\uD800"', '\uD800'],
  ['V10', '"\\uDC00"', '\uDC00'], ['V11', '"\\\"\\\\\\/"', '"\\/'],
  ['V12', '"\\\\u0000"', '\\u0000'], ['V13', '"\\u005Cu0000"', '\\u0000'],
  ['V14', '"%00+%5Cu0000"', '%00+%5Cu0000'],
  ['V15', '"' + 'a'.repeat(65) + '"', 'a'.repeat(65)],
  ['V16', '"abc"', 'abc'], ['V17', '""', ''],
];
const invalid: readonly [string, string][] = [
  ['X01', 'abc'], ['X02', 'null'], ['X03', '42'], ['X04', 'true'], ['X05', '[]'], ['X06', '{}'],
  ['X07', ' "a"'], ['X08', '"a" '], ['X09', '\uFEFF"a"'], ['X10', '"a"\uFEFF'],
  ['X11', '\t"a"'], ['X12', '"a"\r\n'], ['X13', '"a""b"'], ['X14', '"a"x'],
  ['X15', '"\\x00"'], ['X16', '"\\v"'], ['X17', '"\\0"'], ['X18', '"\\u000"'],
  ['X19', '"\\u00G0"'], ['X20', '"\\U0000"'], ['X21', '"a'], ['X22', '"a\\'],
  ['X23', '"\u0000"'], ['X24', '"\r"'], ['X25', '"\n"'], ['X26', '"\t"'],
  ['X27', '"é"'], ['X28', '"😀"'], ['X29', '"\uD800"'], ['X30', '"\uDC00"'],
  ['X31', ''], ['X32', "'a'"], ['X33', '"\\u{0000}"'], ['X34', '"a"\u0000'],
];

describe.each(contexts)('F4-I identity and exact login / %s', (_label, context) => {
  it('US4.1 @focus I01 anonymous confirm requests the login route without losing items or sending', async () => {
    const h = setup(context); const before = independent(snapshot(h).envelope.cart);
    const intent = await run(() => h.identity.confirm());
    expect(intent.kind === 'AUTHENTICATION_REQUIRED' && intent.route === '/#/login').toBe(true);
    expect(snapshot(h).canSubmit === false && snapshot(h).needsLogin === true).toBe(true);
    sameCart(h, before);
    expect(h.api.logins() === 0 && h.api.posts() === 0).toBe(true);
  });
  it('US4.1 @cp5 I02 actual anonymous confirm is blocked before orders and preserves composition', async () => {
    const h = setup(context); const before = independent(snapshot(h).envelope.cart);
    const c = await checkout(h); await run(() => c.confirm());
    expect(equal(c.snapshot().envelope.cart, before)).toBe(true);
    // US4.1/FR-019: refusal is observable without making the operational
    // checkout lock an authentication/eligibility flag.
    const refused = safe(() => c.snapshot()), intent = await run(() => h.identity.confirm());
    expect(intent.kind === 'AUTHENTICATION_REQUIRED' && intent.route === '/#/login' &&
      snapshot(h).needsLogin === true && snapshot(h).canSubmit === false).toBe(true);
    expect(typeof refused.notice === 'string' && refused.notice.length > 0 && clean(refused.notice) &&
      refused.knownResult === null && refused.envelope.attempts.length === 0).toBe(true);
    expect(h.api.posts() === 0 && h.api.logins() === 0 && h.api.gets() === 0).toBe(true);
  });
  it.each([A, B, MAX])('US4.2 @focus I03 usable login binds exact Long [%s] without automatic order', async (sub) => {
    const h = setup(context); const before = independent(snapshot(h).envelope.cart);
    await signIn(h, sub); const s = snapshot(h);
    expect(s.authentication.ownerSub === sub && s.envelope.cart.ownerSub === sub).toBe(true);
    expect(equal(s.envelope.cart.lines, before.lines) && equal(s.envelope.cart.warnings, before.warnings)).toBe(true);
    expect(h.api.logins() === 1 && h.api.posts() === 0 && h.api.gets() === 0).toBe(true);
  });
  it.each(vectors)('US4.4 @focus I04 alternative input arrives as exact decoded JSON password vector %s', async (_id, input, expected) => {
    const h = setup(context); h.api.expectCredential(NAME, expected); remember(input);
    const entry = safe(() => createPasswordEntry()); safe(() => entry.switchMode('ESCAPED_JSON'));
    safe(() => entry.setValue(input));
    await run(() => h.identity.submitLogin({ name: NAME, entry }));
    expect(snapshot(h).authentication.ownerSub === A && h.api.logins() === 1 && h.api.posts() === 0).toBe(true);
    const s = safe(() => entry.snapshot()); expect(s.literal === '' && s.representation === '').toBe(true);
  });
  it.each(vectors)('US4.4 @focus I05 common input is transported literally vector %s', async (_id, input) => {
    const h = setup(context); h.api.expectCredential(NAME, input);
    const entry = safe(() => createPasswordEntry()); safe(() => entry.setValue(input));
    await run(() => h.identity.submitLogin({ name: NAME, entry }));
    expect(h.api.logins() === 1 && h.api.posts() === 0 && snapshot(h).authentication.ownerSub === A).toBe(true);
    const s = safe(() => entry.snapshot()); expect(s.literal === '' && s.representation === '').toBe(true);
  });
  it.each(vectors)('US4.4 @focus I17 common raw UTF-16 input survives JSON transport vector %s', async (_id, _input, expected) => {
    const h = setup(context); h.api.expectCredential(NAME, expected);
    const entry = safe(() => createPasswordEntry()); safe(() => entry.setValue(expected));
    await run(() => h.identity.submitLogin({ name: NAME, entry }));
    expect(h.api.logins() === 1 && h.api.posts() === 0 && snapshot(h).authentication.ownerSub === A).toBe(true);
    const s = safe(() => entry.snapshot()); expect(s.literal === '' && s.representation === '').toBe(true);
  });
  it.each(invalid)('US4.4 @focus I06 invalid representation makes zero login and orders vector %s', async (_id, input) => {
    const h = setup(context, wire(A)); const before = independent(snapshot(h).envelope);
    const entry = safe(() => createPasswordEntry()); safe(() => entry.switchMode('ESCAPED_JSON'));
    safe(() => entry.setValue(input));
    // Invalid operands are not registered as leak markers when they are short
    // punctuation/whitespace: the fixed error is compared across vectors by U P02.
    await run(() => h.identity.submitLogin({ name: NAME, entry }));
    neutralError(h);
    const error = snapshot(h).error;
    const reference = safe(() => createPasswordEntry()); safe(() => reference.switchMode('ESCAPED_JSON'));
    safe(() => reference.setValue('not-a-string'));
    await run(() => h.identity.submitLogin({ name: NAME, entry: reference }));
    expect(snapshot(h).error === error).toBe(true);
    expect(equal(snapshot(h).envelope, before) && h.api.logins() === 0 && h.api.posts() === 0).toBe(true);
  });
  it('US4.4 @focus I07 switching mode clears buffers without changing cart or making requests', async () => {
    const h = setup(context, wire(A)); const before = independent(snapshot(h).envelope);
    const entry = safe(() => createPasswordEntry()); safe(() => entry.setValue(PASSWORD));
    safe(() => entry.switchMode('ESCAPED_JSON'));
    const s = safe(() => entry.snapshot());
    expect(s.literal === '' && s.representation === '' && typeof s.notice === 'string' && clean(s.notice)).toBe(true);
    expect(equal(snapshot(h).envelope, before) && h.api.logins() === 0 && h.api.posts() === 0).toBe(true);
  });

  const unusable: readonly [string, () => Reply][] = [
    ['R01', () => ({ status: 400, body: '{"status":400,"error":"Bad Request","message":"' + PASSWORD + '","path":"' + context + '/login"}' })],
    ['R02', () => ({ status: 401, body: '{"status":401,"error":"Unauthorized","message":"Rejected","path":"' + context + '/login"}' })],
    ['R03', () => ({ status: 403, body: '{"status":403,"error":"Forbidden","message":"Rejected","path":"' + context + '/login"}' })],
    ['R04', () => ({ status: 500, body: PASSWORD })], ['R05', () => ({ status: 200, body: '{' })],
    ['R06', () => ({ status: 200, body: '{}' })], ['R07', () => ({ status: 201, body: loginBody() })],
    ['R08', () => ({ status: 200, body: JSON.stringify({ accessToken: token(), tokenType: 'Basic' }) })],
    ['R09', () => ({ status: 200, body: JSON.stringify({ accessToken: '', tokenType: 'Bearer' }) })],
    ['R10', () => ({ status: 200, body: JSON.stringify({ accessToken: 'unreadable', tokenType: 'Bearer' }) })],
    ...[null, 42, '', '0', '-1', '01', '1.0', '1e1', ' 1', '1 ', '9223372036854775808'].map((sub, i): [string, () => Reply] =>
      ['S' + String(i + 1).padStart(2, '0'), () => ({ status: 200, body: loginBody(sub) })]),
    ['T01', () => ({ status: 200, body: loginBody(A, { exp: NOW / 1000 - 1 }) })],
    ['T02', () => ({ status: 200, body: loginBody(A, { exp: 'future' }) })],
    ['T03', () => ({ status: 200, body: loginBody(A, { exp: null }) })],
    ['T04', () => ({ status: 200, body: loginBody(A, { iat: NOW / 1000 + 7200 }) })],
    ['T05', () => ({ status: 200, body: loginBody(A, { iat: 'past' }) })],
    ['T06', () => ({ status: 200, body: JSON.stringify({ accessToken: jwt({ sub: A }), tokenType: 'Bearer' }) })],
  ];
  it.each(unusable)('US4.4 @focus I08 unusable login preserves bound cart and exposes neutral error vector %s', async (_id, reply) => {
    const h = setup(context, wire(A)); const before = independent(snapshot(h).envelope);
    h.api.respond(reply()); await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
    neutralError(h);
    expect(equal(snapshot(h).envelope, before) && snapshot(h).authentication.bearer === null).toBe(true);
    expect(h.api.logins() === 1 && h.api.posts() === 0).toBe(true);
  });
  it('US4.5 @focus I09 reload has no token but retains owner and same-A renewal preserves warnings', async () => {
    const h = setup(context, wire(A)); const before = independent(snapshot(h).envelope.cart);
    expect(snapshot(h).authentication.bearer === null && snapshot(h).canSubmit === false).toBe(true);
    await signIn(h); sameCart(h, before);
    expect(snapshot(h).notice === null && h.api.posts() === 0).toBe(true);
    const reloaded = safe(() => hydrateSession({ storage: h.store.storage, sessionId: 'session-i4', documentId: 'reload-i4' }));
    expect(reloaded.kind === 'ready' && reloaded.envelope.cart.ownerSub === A && reloaded.authentication.bearer === null).toBe(true);
  });
  it.each(['logout', 'switch'] as const)
    ('US4.6 @focus I10 %s keeps A until discard decision and cancellation preserves A', async (action) => {
      const h = setup(context, wire(A)); await signIn(h);
      const before = independent(snapshot(h));
      if (action === 'logout') await run(() => h.identity.requestLogout()); else await signIn(h, B);
      const pending = snapshot(h);
      expect(pending.notice?.discardCart === true && pending.authentication.ownerSub === A).toBe(true);
      expect(equal(pending.envelope, before.envelope) && equal(pending.authentication, before.authentication)).toBe(true);
      expect(action !== 'switch' || pending.candidateSub === B).toBe(true);
      await run(() => h.identity.resolveNotice(false));
      expect(equal(snapshot(h).envelope, before.envelope) && equal(snapshot(h).authentication, before.authentication)).toBe(true);
      expect(snapshot(h).candidateSub === null && snapshot(h).notice === null && h.api.posts() === 0).toBe(true);
    });
  it.each(['logout', 'switch'] as const)
    ('US4.6 @focus I11 accepting %s discards items without transferring or anonymizing them', async (action) => {
      const h = setup(context, wire(A)); await signIn(h); const epoch = snapshot(h).authentication.authEpoch;
      if (action === 'logout') await run(() => h.identity.requestLogout()); else await signIn(h, B);
      expect(snapshot(h).notice?.discardCart === true && snapshot(h).envelope.cart.lines.length === 1).toBe(true);
      await run(() => h.identity.resolveNotice(true)); const s = snapshot(h);
      expect(s.envelope.cart.lines.length === 0 && s.envelope.cart.cartId !== 'cart-i4').toBe(true);
      expect(s.authentication.ownerSub === (action === 'logout' ? null : B) && s.authentication.authEpoch > epoch).toBe(true);
      expect(s.candidateSub === null && h.api.posts() === 0).toBe(true);
    });
  it('US4.6 @focus I12 failed B login leaves committed A credentials and items unchanged', async () => {
    const h = setup(context, wire(A)); await signIn(h); const before = independent(snapshot(h));
    h.api.respond({ status: 401, body: '{}' });
    await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
    expect(equal(snapshot(h).authentication, before.authentication) && equal(snapshot(h).envelope, before.envelope)).toBe(true);
    expect(snapshot(h).candidateSub === null && h.api.posts() === 0).toBe(true);
  });
  it('US4.7 @focus I13 same labels with adjacent unsafe-integer subjects require account change', async () => {
    const h = setup(context, wire(A)); await signIn(h); await signIn(h, B);
    expect(snapshot(h).authentication.ownerSub === A && snapshot(h).candidateSub === B &&
      snapshot(h).notice?.discardCart === true && h.api.posts() === 0).toBe(true);
  });
  it('US4.7 @focus I14 changed label with same subject is renewal', async () => {
    const h = setup(context, wire(A)); await signIn(h); const before = independent(snapshot(h).envelope.cart);
    h.api.account(A, { name: 'Rótulo diferente' });
    await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
    sameCart(h, before); expect(snapshot(h).notice === null && snapshot(h).authentication.ownerSub === A).toBe(true);
  });
  it('US4.10 @focus I15 first item with A authenticated binds without another login then logout discards', async () => {
    const h = setup(context, wire(null, true)); await signIn(h);
    await run(() => h.identity.command({ kind: 'add', product, quantity: '1' }));
    expect(snapshot(h).envelope.cart.ownerSub === A && h.api.logins() === 1).toBe(true);
    await run(() => h.identity.requestLogout()); expect(snapshot(h).notice?.discardCart === true).toBe(true);
    await run(() => h.identity.resolveNotice(true));
    expect(snapshot(h).envelope.cart.lines.length === 0 && snapshot(h).authentication.bearer === null && h.api.posts() === 0).toBe(true);
  });
  it.each(['renew', 'switch'] as const)
    ('US4.12 @focus I16 first-item cart expires then %s follows original owner', async (action) => {
      const h = setup(context, wire(null, true)); await signIn(h);
      await run(() => h.identity.command({ kind: 'add', product, quantity: '1' }));
      const before = independent(snapshot(h).envelope.cart);
      const previousExpiry = snapshot(h).authentication.expiresAt; h.expire();
      expect(snapshot(h).canSubmit === false && snapshot(h).authentication.bearer === null).toBe(true);
      sameCart(h, before); await signIn(h, action === 'renew' ? A : B);
      sameCart(h, before);
      expect(action === 'renew' ? snapshot(h).notice === null : snapshot(h).notice?.discardCart === true).toBe(true);
      if (action === 'renew') {
        assertRenewed(snapshot(h).authentication, h.now(), previousExpiry);
        assertRenewed(safe(() => h.authentication.snapshot()), h.now(), previousExpiry);
      }
      if (action === 'switch') {
        await run(() => h.identity.resolveNotice(true));
        expect(snapshot(h).envelope.cart.lines.length === 0 && snapshot(h).authentication.ownerSub === B).toBe(true);
      }
      expect(h.api.posts() === 0).toBe(true);
    });

  it('US4.3 @cp5 C01 ADMIN-only fixture can deliberately purchase for its own exact subject', async () => {
    const h = setup(context); h.api.account(MAX, { roles: ['ADMIN'] });
    await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
    expect(snapshot(h).envelope.cart.ownerSub === MAX && h.api.posts() === 0).toBe(true);
    h.api.orderReply({ status: 201, body: order(MAX) });
    const c = await checkout(h); await run(() => c.confirm());
    const result = safe(() => c.snapshot());
    expect(result.knownResult?.kind === 'CONFIRMED' && result.knownResult.order.accountId === MAX).toBe(true);
    expect(result.envelope.cart.lines.length === 0 && h.api.posts() === 1).toBe(true);
  });
  it.each([['no-roles', 403], ['revoked', 403], ['invalidated', 401]] as const)
    ('US4.8 @cp5 C02 backend recusal for %s status %i preserves all items without retry', async (profile, status) => {
    const h = setup(context); h.api.account(A, { roles: profile === 'no-roles' ? [] : ['CLIENT'] });
    await run(() => h.identity.login({ name: NAME, password: PASSWORD }));
    const before = independent(snapshot(h).envelope.cart);
    h.api.orderReply({ status, body: JSON.stringify({ status,
      error: status === 401 ? 'Unauthorized' : 'Forbidden', message: status === 401 ?
        'Authentication required or invalid' : 'Order registration not permitted', path: context + '/orders' }) });
    const c = await checkout(h); await run(() => c.confirm());
    const result = safe(() => c.snapshot());
    expect(result.knownResult?.kind === 'REJECTED' && equal(result.envelope.cart, before) && h.api.posts() === 1).toBe(true);
    const authentication = safe(() => h.authentication.snapshot());
    expect(status === 401 ? authentication.bearer === null : authentication.bearer === token(A, {
      roles: profile === 'no-roles' ? [] : ['CLIENT'] })).toBe(true);
    const next = h.mount(result.envelope); h.api.account(A);
    await run(() => next.login({ name: NAME, password: PASSWORD }));
    expect(h.api.posts() === 1 && equal(next.snapshot().envelope.cart, before)).toBe(true);
    expect(h.authentication.snapshot().ownerSub === A).toBe(true);
  });
  it.each(['switch', 'renew', 'expire-switch'] as const)
    ('US4.11 US4.12 @cp5 C03 controlled 201 then new first item and %s preserve original order', async (action) => {
      const h = setup(context); await signIn(h); const c = await checkout(h);
      await run(() => c.confirm()); const confirmed = safe(() => c.snapshot());
      expect(confirmed.knownResult?.kind === 'CONFIRMED' && confirmed.envelope.cart.lines.length === 0).toBe(true);
      const saved = independent(confirmed.knownResult);
      // Literal domain oracle: no native JSON.parse of wire Long identifiers.
      const expectedOrder = {
        id: '9223372036854775805', accountId: A, createdAt: '2026-11-06T12:00:00Z',
        status: 'WAITING_PAYMENT', items: [{ productId: PRODUCT, quantity: 2,
          unitPrice: '10.00', subtotal: '20.00' }], total: '20.00',
      };
      const expectedAttempt = independent(confirmed.envelope.attempts.find(
        (a: { attemptId: string }) => a.attemptId === 'attempt-new'));
      expect(expectedAttempt?.state === 'CONFIRMED' && expectedAttempt.ownerSub === A &&
        isDeepStrictEqual(expectedAttempt.confirmation, expectedOrder)).toBe(true);
      const next = h.mount(confirmed.envelope);
      await run(() => next.command({ kind: 'add', product, quantity: '1' }));
      const before = independent(safe(() => next.snapshot()).envelope.cart);
      const previousExpiry = safe(() => next.snapshot()).authentication.expiresAt;
      expect(before.ownerSub === A && h.api.logins() === 1).toBe(true);
      if (action !== 'switch') {
        h.expire(); expect(next.snapshot().authentication.bearer === null && next.snapshot().canSubmit === false).toBe(true);
        expect(equal(next.snapshot().envelope.cart, before)).toBe(true);
      }
      h.api.account(action === 'renew' ? A : B);
      await run(() => next.login({ name: NAME, password: PASSWORD }));
      expect(equal(next.snapshot().envelope.cart, before)).toBe(true);
      if (action === 'renew') {
        expect(next.snapshot().notice === null).toBe(true);
        assertRenewed(safe(() => next.snapshot()).authentication, h.now(), previousExpiry);
        assertRenewed(safe(() => h.authentication.snapshot()), h.now(), previousExpiry);
        // data-model: the same owner may return to its protected projection.
        const publicA = safe(() => next.project());
        expect(isDeepStrictEqual(publicA.knownResult, saved) && publicA.attempts.length === 1 &&
          publicA.attempts.every(a => a.ownerSub === A)).toBe(true);
      }
      else {
        expect(next.snapshot().notice?.discardCart === true).toBe(true);
        await run(() => next.resolveNotice(true));
        expect(next.snapshot().envelope.cart.lines.length === 0 && next.snapshot().authentication.ownerSub === B).toBe(true);
        const publicB = safe(() => next.project());
        // B has made no purchase: no attempt/confirmation from A may be exposed,
        // even if an erroneous projection relabels that record as belonging to B.
        expect(publicB.knownResult === null && publicB.attempts.length === 0).toBe(true);
      }
      // Preserve the captured confirmation; a coordinator from an old authEpoch
      // cannot expose it as a current result. Storage immutability is checked below.
      expect(isDeepStrictEqual(confirmed.knownResult, saved) && c.snapshot().knownResult === null &&
        h.api.posts() === 1).toBe(true);
      const retained = safe(() => next.snapshot()).envelope.attempts.find(
        (a: { attemptId: string }) => a.attemptId === 'attempt-new');
      expect(retained?.state === 'CONFIRMED' && retained.ownerSub === A &&
        isDeepStrictEqual(retained, expectedAttempt) && isDeepStrictEqual(retained.confirmation, expectedOrder)).toBe(true);
      const stored = safe(() => h.store.storage.read());
      expect(stored.kind === 'ready' && stored.envelope.attempts.some(a =>
        a.attemptId === 'attempt-new' && a.state === 'CONFIRMED' && a.ownerSub === A &&
        isDeepStrictEqual(a, expectedAttempt) && isDeepStrictEqual(a.confirmation, expectedOrder))).toBe(true);
    });
  it.each(['logout', 'switch'] as const)
    ('US4.9 @joint6 J01 uncertain attempt survives %s and remains invisible to B', async (action) => {
      const initial = wire(A); initial.attempts.push(attempt());
      const h = setup(context, initial); await signIn(h); const before = independent(snapshot(h).envelope.attempts);
      if (action === 'logout') await run(() => h.identity.requestLogout()); else await signIn(h, B);
      expect(snapshot(h).notice?.doesNotUndoSend === true && snapshot(h).notice?.discardCart === true).toBe(true);
      await run(() => h.identity.resolveNotice(false));
      expect(equal(snapshot(h).envelope.attempts, before) && snapshot(h).envelope.cart.ownerSub === A).toBe(true);
      if (action === 'logout') await run(() => h.identity.requestLogout()); else await signIn(h, B);
      await run(() => h.identity.resolveNotice(true));
      if (action === 'logout') await signIn(h, B);
      expect(equal(snapshot(h).envelope.attempts, before)).toBe(true);
      const view = safe(() => h.identity.project());
      expect(view.attempts.length === 0 && view.knownResult === null).toBe(true);
      await signIn(h); if (snapshot(h).notice) await run(() => h.identity.resolveNotice(true));
      expect(equal(snapshot(h).envelope.attempts, before)).toBe(true);
      expect(safe(() => h.identity.project()).attempts.some((a: { ownerSub: string }) => a.ownerSub === A)).toBe(true);
      expect(h.api.posts() === 0).toBe(true);
    });
  it('US4.9 @joint6 J02 changing account during in-flight POST protects A from late result in B context', async () => {
    const h = setup(context); await signIn(h);
    const reply = deferred<Reply>(); h.api.orderReply(reply.promise);
    const c = await checkout(h); const pending = run(() => c.confirm());
    expect(await Promise.race([h.api.posted.then(() => true), pending.then(() => false)])).toBe(true);
    const inFlight = safe(() => c.snapshot());
    const next = h.mount(inFlight.envelope); h.api.account(B);
    await run(() => next.login({ name: NAME, password: PASSWORD }));
    expect(next.snapshot().notice?.doesNotUndoSend === true).toBe(true);
    await run(() => next.resolveNotice(true));
    await run(() => next.command({ kind: 'add', product, quantity: '1' }));
    const before = independent(safe(() => next.snapshot()).envelope.cart);
    reply.resolve({ status: 201, body: order(A) }); await pending;
    // Both projections must be owner-protected; shared storage must retain B.
    expect(equal(next.snapshot().envelope.cart, before) && before.ownerSub === B).toBe(true);
    expect(next.project().knownResult === null && next.project().attempts.every((a: { ownerSub: string }) => a.ownerSub !== A)).toBe(true);
    const restored = safe(() => hydrateSession({ storage: h.store.storage, sessionId: 'session-i4', documentId: 'after-late' }));
    expect(restored.kind === 'ready' && equal(restored.envelope.cart, before) && restored.envelope.cart.ownerSub === B &&
      restored.envelope.cart.lines[0]?.quantity === 1 && restored.envelope.attempts.some(
        (a: { ownerSub: string; state: string }) => a.ownerSub === A && a.state === 'UNCERTAIN')).toBe(true);
    expect(h.api.posts() === 1).toBe(true);
  });
});
