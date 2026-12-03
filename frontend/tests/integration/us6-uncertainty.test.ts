/**
 * T047 authorship only, I US6.1-11 in root and /api. No discovery/execution,
 * functional RED/GREEN, C6, or Java commit proof. B/navigation belongs to T048.
 * Sources: spec US6, validation-matrix, data-model, consumer-behavior and
 * api-consumption (004 registration / 008 own query, no remote correlation).
 * Real checkout/identity/authentication/HTTP/exact/products/storage/hydration.
 * Only clock, FetchPort and StoragePort are controlled; no SUT mock/provider.
 * Existing imperative contract: confirm({acknowledgeDuplicateRisk?:boolean}),
 * snapshot {envelope,blocked,notice,knownResult}, command(), dispose().
 * The false/omitted acknowledgement represents cancelling/not accepting the
 * duplicate-order warning; true is a separate deliberate confirmation. The
 * notice must explain both possible prior creation and another possible order.
 * T050 supplies 30s observation/recovery; T051 the duplicate-risk gate; T052
 * late guards. Absent future behavior/imports is diagnosed only in T049.
 * A transport AbortError is an external interruption, not a server cancellation.
 * React/history/online events and real remote persistence remain B/R proofs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { createCheckout } from '../../src/domain/checkout';
import { createIdentity } from '../../src/domain/identity';
import { createAuthentication } from '../../src/domain/authentication';
import { exact } from '../../src/domain/exact';
import { createHttpClient, type FetchPort } from '../../src/api/http';
import { createProducts } from '../../src/api/products';
import { createLogin } from '../../src/api/login';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';
import { decodeEnvelope } from '../../src/session/envelope';

const A = '9007199254740992', B = '9007199254740993';
const P = '9223372036854775806', Q = '9007199254740993';
const OLD = '9223372036854775805', NEW = '9223372036854775804';
const NOW = Date.parse('2026-11-13T12:00:00Z'), ORIGIN = 'http://127.0.0.1:5173';
const NAME = 'f6-exact-account', PASSWORD = 'f6-memory-only-credential';
const STORAGE_DIAGNOSTIC = 'f6-private-storage-diagnostic';
const contexts = [['root', ''], ['api', '/api']] as const;
const equal = (a: unknown, b: unknown) => isDeepStrictEqual(a, b);
function safe<T>(f: () => T): T { try { return f(); } catch { throw Error('F6_I_UNEXPECTED_EXCEPTION'); } }
async function run<T>(f: () => Promise<T> | T): Promise<T> {
  try { return await f(); } catch { throw Error('F6_I_UNEXPECTED_ASYNC_EXCEPTION'); }
}
function copy<T>(v: T): T { return safe(() => structuredClone(v)); }
function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: Error) => void;
  const promise = new Promise<T>((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject };
}
type Reply = { status: number; body: string; contentType?: string; redirected?: boolean; textFails?: boolean };
const BODY_P = '{"items":[{"productId":' + P + ',"quantity":2}]}';
const BODY_Q = '{"items":[{"productId":' + Q + ',"quantity":1}]}';
function order(owner = A, id = OLD, second = false): Reply {
  return { status: 201, body: '{"id":' + id + ',"accountId":' + owner +
    ',"createdAt":"2026-11-13T12:00:00Z","status":"WAITING_PAYMENT","items":[{"productId":' +
    (second ? Q : P) + ',"quantity":' + (second ? '1' : '2') + ',"unitPrice":"' +
    (second ? '7.50' : '12.00') + '","subtotal":"' + (second ? '7.50' : '24.00') +
    '"}],"total":"' + (second ? '7.50' : '24.00') + '"}' };
}
function prior(state: 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN' = 'UNCERTAIN', id = 'prior-i6') {
  return { attemptId: id, ownerSub: A, cartId: 'original-cart-i6', cartRevision: 1, authEpoch: 0,
    documentId: 'original-document-i6', state, snapshot: { ownerSub: A,
      items: [{ productId: P, quantity: 2, name: 'Produto', unitPrice: '10.00' }] },
    warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [] };
}
function ownDetail(second = false): Reply {
  // 008 query DTO: no accountId; productName is current, not historical metadata.
  return { status: 200, body: '{"id":' + (second ? NEW : OLD) +
    ',"createdAt":"2026-11-13T12:00:00.000Z","status":"WAITING_PAYMENT","total":"' +
    (second ? '7.50' : '24.00') + '","items":[{"productId":' + (second ? Q : P) +
    ',"productName":"Produto consultado","quantity":' + (second ? '1' : '2') +
    ',"unitPrice":"' + (second ? '7.50' : '12.00') + '","subtotal":"' + (second ? '7.50' : '24.00') + '"}]}' };
}
function wire(attempts: unknown[] = [], owner = A, empty = false) {
  return { schemaVersion: 1, sessionId: 'session-i6', revision: 8, recovery: 'READY',
    cart: { cartId: 'cart-i6', revision: 3, ownerSub: owner, warnings: [], lines: empty ? [] : [
      { productId: P, quantity: 2, name: 'Produto', price: { lexeme: '10.00', cents: '1000', eligible: true } },
    ] }, attempts };
}
let ambient = 0, logs = 0, secrets: string[] = [];
let cleanups: (() => Promise<void>)[] = [], checks: (() => void)[] = [];
function clean(value: unknown): boolean {
  try { const text = typeof value === 'string' ? value : JSON.stringify(value, (_k, v) => typeof v === 'bigint' ? String(v) : v);
    return typeof text === 'string' && secrets.every(s => !text.includes(s) && !text.includes(JSON.stringify(s).slice(1, -1)));
  } catch { return false; }
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); ambient = 0; logs = 0; cleanups = []; checks = [];
  secrets = [NAME, PASSWORD, STORAGE_DIAGNOSTIC];
  const forbidden = () => { ambient++; throw Error('F6_I_AMBIENT_EFFECT'); }, logged = () => { logs++; };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, logged])) });
});
afterEach(async () => {
  try { for (const cleanup of cleanups) await cleanup(); checks.forEach(c => c()); expect(ambient === 0 && logs === 0).toBe(true); }
  finally { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); secrets = []; }
});
async function flush() { await vi.advanceTimersByTimeAsync(0); }

function setup(context: string, initial = wire()) {
  let fault: 'none' | 'access' | 'quota' = 'none', removals = 0, unsafe = 0, unexpected = 0, nativeJson = 0;
  let posts = 0, expectedPosts = 0, queries = 0, expectedQueries = 0, logins = 0, aborts = 0, asyncErrors = 0;
  let account = A, issued = '', sequence = 0, documentSequence = 1, cartSequence = 0, preflight = true;
  let afterWrite: (value: ReturnType<typeof stored>) => void = () => {};
  const rejectedWrites: string[] = [];
  let queryReply: Reply | 'network' = { status: 200, body: '{"content":[],"page":0,"size":12,"totalElements":0,"totalPages":0}' };
  const values = new Map([[SESSION_KEY, JSON.stringify(initial)]]), gets: string[] = [], bodies: string[] = [];
  const gates: ReturnType<typeof deferred<Reply>>[] = [], works: Promise<void>[] = [], atPost: ReturnType<typeof stored>[] = [];
  const storage = createSessionStorage({ getStorage: () => {
    if (fault === 'access') throw Error(STORAGE_DIAGNOSTIC);
    return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => {
      if (fault === 'quota') { rejectedWrites.push(v); throw Error(STORAGE_DIAGNOSTIC); }
      values.set(k, v);
      const decoded = decodeEnvelope(v); if (!decoded.ok) { unsafe++; throw Error('F6_I_INVALID_WRITE'); }
      afterWrite(decoded.value);
    }, removeItem: (k: string) => { removals++; values.delete(k); } };
  } });
  function stored() {
    const decoded = safe(() => decodeEnvelope(values.get(SESSION_KEY)!));
    if (!decoded.ok) throw Error('F6_I_STORED_FIXTURE'); return decoded.value;
  }
  const fetch: FetchPort = async (url, init) => {
    const u = new URL(url), headers = new Headers(init.headers), list = u.pathname === context + '/orders';
    const ownQuery = init.method === 'GET' && [context + '/orders', context + '/orders/' + OLD, context + '/orders/' + NEW].includes(u.pathname);
    if (u.origin !== ORIGIN || u.hash || !clean(url) || init.credentials !== 'omit' || init.redirect !== 'error' ||
        headers.has('Cookie') || headers.has('Idempotency-Key') || (ownQuery && list ? u.search !== '?page=0&size=12' : u.search !== '')) unsafe++;
    let reply: Reply;
    if (u.pathname === context + '/login' && init.method === 'POST') {
      logins++; try { const b = JSON.parse(String(init.body)); if (!equal(Object.keys(b).sort(), ['name', 'password']) ||
        b.name !== NAME || b.password !== PASSWORD || headers.has('Authorization')) unsafe++; } catch { unsafe++; }
      issued = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
        Buffer.from(JSON.stringify({ sub: account, iat: Date.now() / 1000, exp: Date.now() / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
      secrets.push(issued); reply = { status: 200, body: JSON.stringify({ accessToken: issued, tokenType: 'Bearer' }) };
    } else if (init.method === 'GET' && [context + '/products/' + P, context + '/products/' + Q].includes(u.pathname)) {
      const id = u.pathname.endsWith('/' + P) ? P : Q; gets.push(id);
      if (headers.has('Authorization') || init.body !== undefined) unsafe++;
      reply = preflight ? { status: 200, body: '{"id":' + id + ',"name":"Produto","image":"https://images.invalid/f6.png",' +
        '"description":"Detalhe","categories":[],"price":' + (id === P ? '10.00' : '7.50') + '}' } : { status: 500, body: '{}' };
    } else if (u.pathname === context + '/orders' && init.method === 'POST') {
      posts++; atPost.push(copy(stored()));
      if (headers.get('Authorization') !== 'Bearer ' + issued || headers.get('Content-Type') !== 'application/json' || init.body !== bodies[posts - 1]) unsafe++;
      if (init.signal?.aborted) aborts++;
      init.signal?.addEventListener('abort', () => { aborts++; });
      const gate = gates[posts - 1]; if (!gate) { unexpected++; throw Error('F6_I_UNPLANNED_POST'); }
      reply = await gate.promise;
    } else if (ownQuery) {
      queries++; if (headers.get('Authorization') !== 'Bearer ' + issued || init.body !== undefined) unsafe++;
      if (queryReply === 'network') throw Error(STORAGE_DIAGNOSTIC); reply = queryReply;
    } else { unexpected++; throw Error('F6_I_UNEXPECTED_ROUTE_OR_COMPENSATION'); }
    return { status: reply.status, redirected: reply.redirected ?? false,
      headers: new Headers({ 'Content-Type': reply.contentType ?? 'application/json' }),
      text: async () => { if (reply.textFails) throw Error(STORAGE_DIAGNOSTIC); return reply.body; },
      json: async () => { nativeJson++; throw Error('F6_I_NATIVE_JSON_FORBIDDEN'); } };
  };
  const client = safe(() => createHttpClient({ origin: ORIGIN, context, fetch, codec: exact }));
  if (!client.ok) throw Error('F6_I_HTTP_FIXTURE');
  const http = client.client, products = createProducts(http);
  function mount(documentId: string, authentication = createAuthentication({ login: createLogin(http), now: () => Date.now() })) {
    const session = safe(() => hydrateSession({ storage, sessionId: 'session-i6', documentId }));
    if (session.kind !== 'ready') throw Error('F6_I_SESSION_FIXTURE');
    return { session, authentication, identity: createIdentity({ session, storage, authentication,
      newCartId: () => 'new-cart-i6-' + (++cartSequence) }), checkout: createCheckout({ session, storage, http, products, authentication,
      newAttemptId: () => 'attempt-i6-' + (++sequence) }) };
  }
  let app = mount('document-i6-1');
  const signIn = async (sub = A) => { account = sub; await run(() => app.authentication.login({ name: NAME, password: PASSWORD })); };
  async function loginIdentity(sub: string) {
    account = sub; await run(() => app.identity.login({ name: NAME, password: PASSWORD }));
  }
  async function switchToB() {
    await loginIdentity(B);
    const notice = app.identity.snapshot().notice;
    expect(notice?.discardCart === true && notice.doesNotUndoSend === true).toBe(true);
    await run(() => app.identity.resolveNotice(true));
  }
  function begin(acknowledgeDuplicateRisk?: boolean, body = BODY_P) {
    const gate = deferred<Reply>(); gates.push(gate); bodies.push(body); let done = false;
    const checkout = app.checkout;
    const work = Promise.resolve().then(() => checkout.confirm(acknowledgeDuplicateRisk === undefined ? undefined : { acknowledgeDuplicateRisk }))
      .then(() => { done = true; }, () => { done = true; asyncErrors++; }); works.push(work);
    return { work, done: () => done, finish: gate.resolve, interrupt: (abort: boolean) => {
      const e = Error(STORAGE_DIAGNOSTIC); if (abort) e.name = 'AbortError'; gate.reject(e);
    } };
  }
  cleanups.push(async () => { gates.forEach(g => g.resolve({ status: 500, body: '{}' })); await flush(); await Promise.all(works); });
  checks.push(() => {
    expect(posts === expectedPosts && queries === expectedQueries && removals === 0 && unsafe === 0 && unexpected === 0 &&
      nativeJson === 0 && aborts === 0 && asyncErrors === 0).toBe(true);
    expect([...values.keys()].every(k => k === SESSION_KEY) && [...values.values()].every(v => clean(v) &&
      !/"(?:password|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(v))).toBe(true);
  });
  return { get checkout() { return app.checkout; }, get identity() { return app.identity; },
    get authentication() { return app.authentication; }, storage, stored, signIn, loginIdentity, switchToB, begin, gets, atPost, rejectedWrites,
    posts: () => posts, queries: () => queries, logins: () => logins, aborts: () => aborts,
    expectPosts: (n: number) => { expectedPosts = n; }, fail: (f: typeof fault) => { fault = f; }, raw: () => values.get(SESSION_KEY),
    failPreflight: () => { preflight = false; },
    onPrepared: (f: () => void) => { afterWrite = value => { if (value.attempts.some(a => a.state === 'PREPARED')) {
      afterWrite = () => {}; f();
    } }; },
    remount: (reload: boolean) => { app.checkout.dispose(); app = mount(reload ? 'document-i6-' + (++documentSequence) : app.session.documentId,
      reload ? undefined : app.authentication); },
    query: async (reply: Reply | 'network', id?: string) => { queryReply = reply; expectedQueries++;
      return run(() => http.request({ method: 'GET', path: id === undefined ? '/orders' : '/orders/' + id,
        ...(id === undefined ? { query: [['page', '0'], ['size', '12']] as const } : {}), accessToken: issued })); },
  };
}
type Harness = ReturnType<typeof setup>;
type Pending = ReturnType<Harness['begin']>;
function state(h: Harness) { return safe(() => h.checkout.snapshot()); }
function attempt(h: Harness, id = 'attempt-i6-1') {
  const a = state(h).envelope.attempts.find(a => a.attemptId === id); if (!a) throw Error('F6_I_ATTEMPT_NOT_REACHED'); return a;
}
function noSuccess(h: Harness) { expect(state(h).knownResult?.kind !== 'CONFIRMED').toBe(true); }
function noKnownOutcome(h: Harness) {
  const kind = state(h).knownResult?.kind;
  expect(kind !== 'CONFIRMED' && kind !== 'REJECTED').toBe(true);
}
function notice(h: Harness) { const n = state(h).notice; expect(typeof n === 'string' && n.length > 0 && clean(n)).toBe(true); }
function riskNotice(h: Harness) {
  const n = state(h).notice; expect(typeof n === 'string' && clean(n) && /anterior/i.test(n) &&
    /pode/i.test(n) && /pedido/i.test(n) && /outro|novo/i.test(n)).toBe(true);
}
async function posted(h: Harness, count = 1) { await flush(); expect(h.posts() === count).toBe(true); }
async function timedOut(h: Harness, p: Pending) {
  await vi.advanceTimersByTimeAsync(30000);
  // Assert settlement before awaiting, so an absent timer fails instead of hanging.
  expect(p.done() && attempt(h).state === 'UNCERTAIN').toBe(true); await p.work; notice(h); noKnownOutcome(h);
}
function product(second = true) {
  const id = exact.parseId(second ? Q : P); if (!id.ok) throw Error('F6_I_ID');
  return { id: id.value, name: 'Produto', image: 'https://images.invalid/f6.png',
    price: { lexeme: second ? '7.50' : '10.00', cents: second ? 750n : 1000n, eligible: true } };
}
async function laterCart(h: Harness) {
  await run(() => h.identity.command({ kind: 'remove', productId: product(false).id }));
  await run(() => h.identity.command({ kind: 'add', product: product(), quantity: '1' }));
  expect(h.stored().cart.lines.length === 1 && h.stored().cart.lines[0]?.productId === Q).toBe(true);
}

for (const [label, context] of contexts) describe('F6-I uncertainty / ' + label, () => {
  it('US6.1 I01 29999ms is still observed and 30000ms ends locally without abort retry or lost snapshot', async () => {
    const h = setup(context); await h.signIn(); h.expectPosts(1); const cart = copy(h.stored().cart), p = h.begin();
    await posted(h); const sent = copy(attempt(h));
    expect(sent.state === 'IN_FLIGHT' && sent.ownerSub === A && sent.cartRevision === 3 && equal(sent.snapshot,
      { ownerSub: A, items: [{ productId: P, quantity: 2, name: 'Produto', unitPrice: '10.00' }] })).toBe(true);
    expect(equal(h.atPost[0]?.attempts.find(a => a.attemptId === sent.attemptId), sent)).toBe(true);
    await vi.advanceTimersByTimeAsync(29999);
    expect(!p.done() && attempt(h).state === 'IN_FLIGHT' && h.posts() === 1 && h.aborts() === 0).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(p.done() && equal(attempt(h), { ...sent, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] }) &&
      equal(h.stored().cart, cart) && h.aborts() === 0).toBe(true);
    notice(h); noKnownOutcome(h);
    await vi.advanceTimersByTimeAsync(120000); expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
  const unusable: readonly [string, Reply | 'network' | 'abort'][] = [
    ['500', { status: 500, body: '{"status":500,"error":"Internal Server Error","message":"unknown","path":"' + context + '/orders"}' }],
    ['gateway', { status: 502, body: '{}' }], ['html', { status: 201, contentType: 'text/html', body: '<p>' + PASSWORD + '</p>' }],
    ['truncated', { status: 201, body: '{"id":' }], ['missing', { ...order(), body: order().body.replace('"status":"WAITING_PAYMENT",', '') }],
    ['owner', order(B)], ['items', { ...order(), body: order().body.replace('"quantity":2', '"quantity":1') }],
    ['arithmetic', { ...order(), body: order().body.replace('"total":"24.00"', '"total":"24.01"') }],
    ['redirect', { ...order(), redirected: true }], ['text-failure', { ...order(), textFails: true }], ['network', 'network'], ['abort', 'abort'],
  ];
  it.each(unusable)('US6.1 US6.2 US6.3 US6.4 I02 unusable %s preserves intention without success retry or compensation', async (_id, reply) => {
    const h = setup(context); await h.signIn(); const cart = copy(h.stored().cart); h.expectPosts(1); const p = h.begin();
    await posted(h); const sent = copy(attempt(h));
    if (reply === 'network' || reply === 'abort') p.interrupt(reply === 'abort'); else p.finish(reply);
    await flush(); expect(p.done()).toBe(true); await p.work;
    expect(equal(attempt(h), { ...sent, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] }) && equal(h.stored().cart, cart)).toBe(true);
    notice(h); noKnownOutcome(h); await vi.advanceTimersByTimeAsync(60000); expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
  it.each(['snapshot', 'remount', 'reload', 'login', 'time'] as const)
    ('US6.5 I03 %s cannot create a new order or an automatic own query', async event => {
      const h = setup(context); await h.signIn(); h.expectPosts(1); const p = h.begin(); await posted(h); await timedOut(h, p);
      const before = copy(attempt(h)), cart = copy(h.stored().cart);
      if (event === 'remount' || event === 'reload') h.remount(event === 'reload');
      else if (event === 'login') await h.signIn();
      else if (event === 'time') await vi.advanceTimersByTimeAsync(120000);
      else { state(h); h.identity.project(); }
      expect(equal(state(h).envelope.attempts.find(a => a.attemptId === before.attemptId), before) &&
        equal(h.stored().cart, cart) && h.posts() === 1 && h.queries() === 0).toBe(true); noSuccess(h);
      if (event === 'reload') expect(h.authentication.snapshot().bearer === null).toBe(true);
    });
  it.each(['PREPARED', 'IN_FLIGHT', 'UNCERTAIN'] as const)
    ('US6.5 I04 recovery of %s keeps the old identity and never submits', async previous => {
      const original = prior(previous), h = setup(context, wire([original]));
      const expected = { ...original, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] };
      expect(equal(state(h).envelope.attempts, [expected]) && h.authentication.snapshot().bearer === null).toBe(true);
      h.remount(true); expect(equal(state(h).envelope.attempts, [expected]) && h.posts() === 0 && h.queries() === 0).toBe(true);
      await h.signIn(); expect(h.posts() === 0 && h.queries() === 0).toBe(true);
    });
  const support: readonly [string, Reply | 'network', string?][] = [
    ['matching', ownDetail(), OLD],
    ['empty', { status: 200, body: '{"content":[],"page":0,"size":12,"totalElements":0,"totalPages":0}' }],
    ['other', ownDetail(true), NEW],
    ['forbidden', { status: 403, body: '{"status":403,"error":"Forbidden","message":"Order query not permitted","path":"' + context + '/orders"}' }],
    ['failed', { status: 500, body: '{"status":500,"error":"Internal Server Error","message":"Order query could not be completed","path":"' + context + '/orders"}' }],
    ['network', 'network'],
  ];
  it.each(support)('US6.6 I05 harness own-query %s cannot establish correlation or change uncertainty', async (_id, reply, id) => {
    const h = setup(context); await h.signIn(); h.expectPosts(1); const p = h.begin(); await posted(h); await timedOut(h, p);
    const before = copy(h.stored()); expect(h.queries() === 0).toBe(true);
    await h.query(reply, id); expect(equal(h.stored(), before) && h.posts() === 1 && h.queries() === 1).toBe(true);
    noSuccess(h); notice(h);
  });
  it.each([undefined, false] as const)('US6.7 I06 unaccepted duplicate warning [%s] preserves the complete record and sends nothing', async acknowledgement => {
    const h = setup(context, wire([prior()])); await h.signIn(); const before = copy(h.stored());
    await run(() => h.checkout.confirm(acknowledgement === undefined ? undefined : { acknowledgeDuplicateRisk: acknowledgement }));
    riskNotice(h);
    expect(equal(h.stored(), before) && h.posts() === 0 && h.queries() === 0).toBe(true); noSuccess(h);
  });
  it('US6.7 US6.8 I07 deliberate acknowledged decision uses a new identity and keeps the earlier uncertainty', async () => {
    const h = setup(context, wire([prior()])); await h.signIn(); const before = copy(state(h).envelope.attempts[0]); h.expectPosts(1);
    await run(() => h.checkout.confirm()); riskNotice(h); expect(h.posts() === 0).toBe(true);
    const p = h.begin(true); await posted(h); expect(h.gets.includes(P) && attempt(h).state === 'IN_FLIGHT' &&
      attempt(h).attemptId !== before?.attemptId && equal(state(h).envelope.attempts[0], before)).toBe(true);
    p.finish(order(A, NEW)); await flush(); await p.work;
    const result = state(h).knownResult;
    expect(result?.kind === 'CONFIRMED' && result.order.id === NEW && h.stored().cart.lines.length === 0 &&
      equal(h.stored().attempts.find(a => a.attemptId === before?.attemptId), before) && h.posts() === 1).toBe(true);
  });
  it.each(['anonymous', 'expired', 'foreign-owner', 'empty', 'preflight'] as const)
    ('US6.7 I08 acknowledgement cannot bypass current %s impediment', async impediment => {
      const h = setup(context, wire([prior()], impediment === 'foreign-owner' ? B : A, impediment === 'empty'));
      await h.signIn(); if (impediment === 'anonymous') h.authentication.logout();
      if (impediment === 'expired') vi.setSystemTime(NOW + 3601000);
      if (impediment === 'preflight') h.failPreflight(); const before = copy(h.stored());
      await run(() => h.checkout.confirm({ acknowledgeDuplicateRisk: true }));
      expect(equal(h.stored(), before) && h.posts() === 0).toBe(true); notice(h); noSuccess(h);
    });
  it('US6.11 I09 usable late response in the untouched original context resolves only that record', async () => {
    const h = setup(context); await h.signIn(); h.expectPosts(1); const p = h.begin(); await posted(h); await timedOut(h, p);
    const identity = copy(attempt(h)); p.finish(order()); await flush();
    const r = attempt(h), result = state(h).knownResult;
    expect(r.state === 'CONFIRMED' && r.attemptId === identity.attemptId && r.ownerSub === A && equal(r.snapshot, identity.snapshot) &&
      equal(r.confirmation.items, [{ productId: P, quantity: 2, unitPrice: '12.00', subtotal: '24.00' }]) &&
      r.confirmation.total === '24.00' && result?.kind === 'CONFIRMED' && result.order.id === OLD && h.posts() === 1).toBe(true);
  });
  it.each(['composition', 'renew', 'remount', 'reload'] as const)
    ('US6.5 US6.11 I10 late response after same-A %s cannot clear the later cart', async change => {
      const h = setup(context); await h.signIn(); h.expectPosts(1); const p = h.begin(); await posted(h); await timedOut(h, p);
      const saved = copy(attempt(h));
      if (change === 'composition') await laterCart(h);
      else if (change === 'renew') await h.signIn();
      else if (change === 'remount') h.remount(false);
      else { h.remount(true); await h.signIn(); }
      const cart = copy(h.stored().cart); p.finish(order()); await flush();
      expect(equal(h.stored().cart, cart) && equal(h.stored().attempts.find(a => a.attemptId === saved.attemptId), saved) &&
        h.posts() === 1).toBe(true); noSuccess(h);
    });
  it('US6.9 US6.10 I11 account switch while observing protects A and cannot start another observation', async () => {
    const h = setup(context); await h.signIn(); h.expectPosts(1); const p = h.begin(); await posted(h);
    const sent = copy(attempt(h)); await h.switchToB();
    await run(() => h.identity.command({ kind: 'add', product: product(), quantity: '1' }));
    const cartB = copy(h.stored().cart); expect(cartB.ownerSub === B).toBe(true);
    const repeated = run(() => h.checkout.confirm({ acknowledgeDuplicateRisk: true }));
    try {
      await flush(); expect(h.posts() === 1 && h.queries() === 0).toBe(true);
    } finally {
      p.finish(order()); await flush(); await Promise.all([p.work, repeated]);
    }
    const view = h.identity.project(), old = h.stored().attempts.find(a => a.attemptId === sent.attemptId);
    expect(equal(h.stored().cart, cartB) && old?.state === 'UNCERTAIN' && old.ownerSub === A && equal(old.snapshot, sent.snapshot) &&
      view.knownResult === null && view.attempts.length === 0).toBe(true); noSuccess(h);
    expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
  for (const owner of [A, B]) it.each(['before-new-result', 'after-new-result'] as const)
    ('US6.8 US6.9 US6.10 US6.11 I12 old response %s with later owner [' + (owner === A ? 'same-A' : 'B') + '] stays isolated', async timing => {
      const h = setup(context); await h.signIn(); h.expectPosts(2); const first = h.begin(); await posted(h); await timedOut(h, first);
      const old = copy(attempt(h)); if (owner === B) await h.switchToB();
      await laterCart(h); await run(() => h.checkout.confirm()); riskNotice(h); expect(h.posts() === 1).toBe(true);
      const second = h.begin(true, BODY_Q); await posted(h, 2);
      const later = copy(h.stored().cart);
      if (timing === 'before-new-result') {
        first.finish(order()); await flush(); expect(equal(h.stored().cart, later) && attempt(h, 'attempt-i6-2').state === 'IN_FLIGHT').toBe(true);
        noSuccess(h);
      }
      second.finish(order(owner, NEW, true)); await flush(); await second.work;
      const receipt = copy(state(h).knownResult);
      expect(receipt?.kind === 'CONFIRMED' && receipt.order.id === NEW && receipt.order.accountId === owner &&
        equal(receipt.order.items, [{ productId: Q, quantity: 1, unitPrice: '7.50', subtotal: '7.50' }]) && receipt.order.total === '7.50').toBe(true);
      await run(() => h.identity.command({ kind: 'add', product: product(false), quantity: '1' }));
      const postPurchase = copy(h.stored().cart);
      if (timing === 'after-new-result') { first.finish(order()); await flush(); }
      expect(equal(h.stored().cart, postPurchase) && equal(state(h).knownResult, receipt) &&
        equal(h.stored().attempts.find(a => a.attemptId === old.attemptId), old) && h.posts() === 2).toBe(true);
      const view = h.identity.project();
      expect(view.knownResult?.kind === 'CONFIRMED' && view.knownResult.order.id === NEW &&
        view.attempts.every(a => a.ownerSub === owner)).toBe(true);
    });
  it.each(['access', 'quota'] as const)('US6.1 US6.5 I13 failed uncertainty persistence [%s] blocks without evicting earlier records', async fault => {
    const h = setup(context, wire([prior()])); await h.signIn(); h.expectPosts(1); const p = h.begin(true); await posted(h);
    const before = h.raw(), priorRecord = copy(h.stored().attempts[0]); h.fail(fault); await vi.advanceTimersByTimeAsync(30000);
    expect(state(h).blocked && h.raw() === before).toBe(true); notice(h);
    const repeated = run(() => h.checkout.confirm({ acknowledgeDuplicateRisk: true }));
    try {
      await flush(); expect(h.posts() === 1 && h.queries() === 0).toBe(true);
    } finally {
      p.finish({ status: 500, body: '{}' }); await flush(); await Promise.all([p.work, repeated]);
    }
    expect(state(h).blocked && h.raw() === before).toBe(true);
    h.fail('none'); h.remount(true);
    expect(equal(state(h).envelope.attempts[0], priorRecord) &&
      state(h).envelope.attempts.some(a => a.attemptId === 'attempt-i6-1' && a.state === 'UNCERTAIN')).toBe(true);
    noKnownOutcome(h);
  });
  it('T050 I17 failed UNCERTAIN write after the first POST preserves the record and blocks checkout', async () => {
    const h = setup(context); await h.signIn(); h.expectPosts(1);
    const pending = h.begin();
    await posted(h);
    const before = h.raw(), sent = h.stored().attempts[0];
    expect(sent?.state === 'IN_FLIGHT' && equal(h.atPost[0]?.attempts, [sent]), 'first POST has a durable attempt').toBe(true);
    h.fail('quota');
    pending.finish({ status: 500, body: '{}' });
    await flush();
    expect(pending.done(), 'observation settled after the response').toBe(true);
    await pending.work;

    expect(h.rejectedWrites.length, 'one write reached the quota fault').toBe(1);
    const rejected = decodeEnvelope(h.rejectedWrites[0]!);
    expect(rejected.ok && equal(rejected.value.attempts, [
      { ...sent, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] },
    ]), 'quota rejected the UNCERTAIN transition for the sent attempt').toBe(true);
    expect(h.raw() === before && equal(h.stored().attempts, [sent]), 'original envelope and record are intact').toBe(true);
    expect(state(h).blocked, 'checkout is blocked').toBe(true);
    notice(h); noKnownOutcome(h);

    h.fail('none');
    const preflightReads = h.gets.length;
    h.checkout.command({ kind: 'remove', productId: product(false).id });
    await run(() => h.checkout.confirm());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state(h).blocked && h.raw() === before, 'checkout stays blocked with storage available').toBe(true);
    expect(h.gets.length === preflightReads && h.posts() === 1 && h.queries() === 0,
      'checkout performs no new preflight, POST or query').toBe(true);
  });
  it.each(['before-send', 'known-result'] as const)
    ('US6.5 US6.8 I14 storage failure %s never clears the original uncertainty', async phase => {
      const h = setup(context, wire([prior()])); await h.signIn(); const priorRecord = copy(h.stored().attempts[0]);
      if (phase === 'before-send') {
        const before = h.raw(); h.fail('quota'); await run(() => h.checkout.confirm({ acknowledgeDuplicateRisk: true }));
        expect(state(h).blocked && h.raw() === before && h.posts() === 0).toBe(true); notice(h); h.fail('none');
      } else {
        h.expectPosts(1); const p = h.begin(true); await posted(h); const before = h.raw(); h.fail('quota');
        p.finish(order(A, NEW)); await flush(); await p.work;
        expect(state(h).blocked && h.raw() === before && h.posts() === 1).toBe(true); notice(h);
        await run(() => h.checkout.confirm({ acknowledgeDuplicateRisk: true })); expect(h.posts() === 1).toBe(true); h.fail('none');
      }
      h.remount(true); expect(equal(state(h).envelope.attempts[0], priorRecord)).toBe(true);
      if (phase === 'known-result') expect(state(h).envelope.attempts.some(a => a.attemptId === 'attempt-i6-1' && a.state === 'UNCERTAIN')).toBe(true);
    });
  it('US6.10 I15 B cannot project A and reauthentication A recovers only its protected record', async () => {
    const h = setup(context, wire([prior()])); await h.signIn(); const saved = copy(state(h).envelope.attempts[0]);
    await h.switchToB(); await run(() => h.identity.command({ kind: 'add', product: product(), quantity: '1' }));
    const cartB = copy(h.stored().cart), viewB = h.identity.project();
    expect(viewB.knownResult === null && viewB.attempts.length === 0 && cartB.ownerSub === B).toBe(true);
    await h.loginIdentity(A); expect(h.identity.snapshot().notice?.discardCart === true).toBe(true);
    await run(() => h.identity.resolveNotice(false));
    expect(equal(h.stored().cart, cartB) && h.identity.project().attempts.length === 0).toBe(true);
    await h.loginIdentity(A); await run(() => h.identity.resolveNotice(true));
    const viewA = h.identity.project();
    expect(viewA.knownResult === null && equal(viewA.attempts, [saved]) &&
      h.authentication.snapshot().ownerSub === A && h.posts() === 0 && h.queries() === 0).toBe(true);
  });
  it('US6.5 I16 reload at the real PREPARED write boundary is conservative even with zero observed POSTs', async () => {
    const h = setup(context); await h.signIn(); const cart = copy(h.stored().cart); let reached = false;
    h.onPrepared(() => { reached = true; h.remount(true); });
    const p = h.begin(); await flush();
    expect(reached && p.done() && h.posts() === 0 && h.atPost.length === 0).toBe(true); await p.work;
    const recovered = attempt(h);
    expect(recovered.state === 'UNCERTAIN' && recovered.documentId === 'document-i6-1' && recovered.ownerSub === A &&
      equal(recovered.snapshot, { ownerSub: A, items: [{ productId: P, quantity: 2, name: 'Produto', unitPrice: '10.00' }] }) &&
      equal(h.stored().cart, cart) && h.authentication.snapshot().bearer === null).toBe(true);
    h.remount(true); expect(equal(attempt(h), recovered) && h.posts() === 0 && h.queries() === 0).toBe(true); noSuccess(h);
  });
});
