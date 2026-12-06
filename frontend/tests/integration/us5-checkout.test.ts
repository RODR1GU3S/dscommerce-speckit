/**
 * T039 authorship only: I / US5.1–9, root and /api. No discovery/execution/RED/GREEN.
 * Real HTTP/exact/products/login/authentication/session adapters; only their I/O
 * ports are controlled. No vi.mock of checkout, response decoder or identity.
 * T042 createCheckout({session,storage,http,products,authentication,newAttemptId})
 * retains the F3/F4 protocol: confirm(), snapshot() {envelope,blocked,notice,
 * knownResult:null|{kind:CONFIRMED,order}|{kind:REJECTED,status,...}}.
 * T039 adds command(CartCommand) as the imperative composition entry point:
 * while preflight or a POST is active, composition commands must be refused.
 * It reuses the real cart/identity rules, never a test-side state machine.
 * notice is fixed nonempty sanitized text for a pre-send impediment.
 * Confirmation DTO excludes invented productName; rendering its consultation
 * label/accessibility is B/T040. Controlled 201/recusal is not Java commit proof.
 * F5 has no stage tags and runs in full only in T041 after T040 authorship.
 * Timeout/reload/late-result/duplicate-risk US6 and cp5/joint6 crossings remain
 * in their authored suites/stages, not falsely approved by these tests.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { createCheckout } from '../../src/domain/checkout';
import { exact } from '../../src/domain/exact';
import { createHttpClient, type FetchPort } from '../../src/api/http';
import { createProducts } from '../../src/api/products';
import { createLogin } from '../../src/api/login';
import { createAuthentication } from '../../src/domain/authentication';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';
import { decodeEnvelope } from '../../src/session/envelope';

const A = '9007199254740992', B = '9007199254740993';
const P = '9223372036854775806', Q = '9007199254740993', ORDER = '9223372036854775805';
const ORIGIN = 'http://127.0.0.1:5173', NOW = Date.parse('2026-11-12T12:00:00Z');
const NAME = 'f5-exact-account', PASSWORD = 'f5-memory-only-credential';
const STORAGE_DIAGNOSTIC = 'f5-private-storage-diagnostic';
const contexts = [['root', ''], ['api', '/api']] as const;
const equal = (a: unknown, b: unknown) => isDeepStrictEqual(a, b);
function safe<T>(action: () => T): T { try { return action(); } catch { throw new Error('F5_I_UNEXPECTED_EXCEPTION'); } }
async function run<T>(action: () => Promise<T> | T): Promise<T> {
  try { return await action(); } catch { throw new Error('F5_I_UNEXPECTED_ASYNC_EXCEPTION'); }
}
function copy<T>(value: T): T { return safe(() => structuredClone(value)); }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
type Reply = { status: number; body: string; contentType?: string };
function token(sub = A) {
  return Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ sub, name: 'Mesmo rótulo', iat: NOW / 1000, exp: NOW / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
}
function wire(single = false) {
  return { schemaVersion: 1, sessionId: 'session-i5', revision: 8, recovery: 'READY',
    cart: { cartId: 'cart-i5', revision: 3, ownerSub: A, warnings: ['PREVIEW_STALE'], lines: [
      { productId: P, quantity: 2, name: 'Consulta A', price: { lexeme: '10.00', cents: '1000', eligible: true } },
      ...(single ? [] : [{ productId: Q, quantity: 3, name: 'Consulta B', price: { lexeme: '7.50', cents: '750', eligible: true } }]),
    ] }, attempts: [] };
}
function detail(id: string, price = id === P ? '10.00' : '7.50', name = 'Consulta atual') {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"image":"https://images.invalid/f5.png",' +
    '"description":"Descrição","categories":[],"price":' + price + '}';
}
function order(single = false) {
  return '{"id":' + ORDER + ',"accountId":' + A + ',"createdAt":"2026-11-12T12:00:00.123Z",' +
    '"status":"WAITING_PAYMENT","items":[{"productId":' + P + ',"quantity":2,"unitPrice":"12.00","subtotal":"24.00"}' +
    (single ? '' : ',{"productId":' + Q + ',"quantity":3,"unitPrice":"7.50","subtotal":"22.50"}') +
    '],"total":"' + (single ? '24.00' : '46.50') + '"}';
}
function expectedOrder(single = false) {
  return { id: ORDER, accountId: A, createdAt: '2026-11-12T12:00:00.123Z', status: 'WAITING_PAYMENT', items: [
    { productId: P, quantity: 2, unitPrice: '12.00', subtotal: '24.00' },
    ...(single ? [] : [{ productId: Q, quantity: 3, unitPrice: '7.50', subtotal: '22.50' }]),
  ], total: single ? '24.00' : '46.50' };
}
function requestBody(single = false) {
  return '{"items":[{"productId":' + P + ',"quantity":2}' + (single ? '' : ',{"productId":' + Q + ',"quantity":3}') + ']}';
}
let ambient = 0, logged = 0, sensitive: string[] = [], checks: (() => void)[] = [];
function clean(value: unknown): boolean {
  try { const text = typeof value === 'string' ? value : JSON.stringify(value, (_k, v) => typeof v === 'bigint' ? String(v) : v);
    return typeof text === 'string' && sensitive.every(s => !text.includes(s) && !text.includes(JSON.stringify(s).slice(1, -1)));
  } catch { return false; }
}
beforeEach(() => {
  ambient = 0; logged = 0; checks = []; sensitive = [NAME, PASSWORD, STORAGE_DIAGNOSTIC, token(A), token(B)];
  const forbidden = () => { ambient++; throw new Error('F5_I_AMBIENT_EFFECT'); }, countLog = () => { logged++; };
  vi.stubGlobal('fetch', forbidden);
  for (const key of ['localStorage', 'sessionStorage']) vi.stubGlobal(key,
    { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden });
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table', 'dir', 'dirxml', 'assert',
      'group', 'groupCollapsed', 'groupEnd', 'timeLog', 'timeEnd', 'count', 'countReset'].map(k => [k, countLog])) });
});
afterEach(() => { try { checks.forEach(c => c()); expect(ambient === 0 && logged === 0).toBe(true); }
  finally { sensitive = []; vi.unstubAllGlobals(); } });

function setup(context: string, single = false) {
  let now = NOW, fault: 'none' | 'access' | 'quota' = 'none', removes = 0, writes = 0;
  let posts = 0, logins = 0, unsafe = 0, unexpected = 0, nativeJson = 0, ids = 0;
  let expectedPosts = 0, expectedBearer = token(A), expectedBody = requestBody(single);
  let answer: Reply | Promise<Reply> = { status: 201, body: order(single) };
  const values = new Map([[SESSION_KEY, JSON.stringify(wire(single))]]), timeline: string[] = [], gets: string[] = [];
  const details = new Map<string, Reply | Promise<Reply>>([P, Q].map(id => [id, { status: 200, body: detail(id) }] as [string, Reply]));
  const failedReads = new Set<string>();
  const posted = deferred<void>(); let onPost: () => void = () => {};
  const storage = createSessionStorage({ getStorage: () => {
    if (fault === 'access') throw new Error(STORAGE_DIAGNOSTIC);
    return { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, text: string) => {
        if (fault === 'quota') throw new Error(STORAGE_DIAGNOSTIC);
        values.set(key, text); writes++;
        const decoded = decodeEnvelope(text); if (!decoded.ok) throw new Error('F5_I_INVALID_PERSISTED_ENVELOPE');
        if (decoded.value.attempts.some(a => a.state === 'PREPARED')) timeline.push('PREPARED');
      }, removeItem: (key: string) => { removes++; values.delete(key); } };
  } });
  const fetch: FetchPort = async (url, init) => {
    const u = new URL(url), headers = new Headers(init.headers);
    if (u.origin !== ORIGIN || u.search !== '' || u.hash !== '' || !clean(url) ||
        init.credentials !== 'omit' || init.redirect !== 'error' || headers.has('Cookie') || headers.has('Idempotency-Key')) unsafe++;
    let reply: Reply;
    if (u.pathname === context + '/login' && init.method === 'POST') {
      logins++; try { const v = JSON.parse(String(init.body)); if (!equal(Object.keys(v).sort(), ['name', 'password']) ||
        v.name !== NAME || v.password !== PASSWORD || headers.has('Authorization')) unsafe++; } catch { unsafe++; }
      reply = { status: 200, body: JSON.stringify({ accessToken: expectedBearer, tokenType: 'Bearer' }) };
    } else if (init.method === 'GET' && (u.pathname === context + '/products/' + P || u.pathname === context + '/products/' + Q)) {
      const id = u.pathname.slice(u.pathname.lastIndexOf('/') + 1); gets.push(id);
      if (headers.has('Authorization') || init.body !== undefined) unsafe++;
      if (failedReads.has(id)) throw new Error('F5_I_CONTROLLED_READ_FAILURE');
      reply = await details.get(id)!;
    } else if (u.pathname === context + '/orders' && init.method === 'POST') {
      posts++; timeline.push('POST');
      if (headers.get('Authorization') !== 'Bearer ' + expectedBearer || headers.get('Content-Type') !== 'application/json' || init.body !== expectedBody) unsafe++;
      onPost(); posted.resolve(); reply = await answer;
    } else { unexpected++; throw new Error('F5_I_UNEXPECTED_ROUTE_OR_MUTATION'); }
    return { status: reply.status, redirected: false, headers: new Headers({ 'Content-Type': reply.contentType ?? 'application/json' }),
      text: async () => reply.body, json: async () => { nativeJson++; throw new Error('F5_I_NATIVE_JSON_FORBIDDEN'); } };
  };
  const client = safe(() => createHttpClient({ origin: ORIGIN, context, fetch, codec: exact }));
  expect(client.ok).toBe(true); if (!client.ok) throw new Error('F5_I_HTTP_CONFIGURATION');
  const http = client.client, products = createProducts(http), authentication = createAuthentication({ login: createLogin(http), now: () => now });
  const session = safe(() => hydrateSession({ storage, sessionId: 'session-i5', documentId: 'document-i5' }));
  expect(session.kind).toBe('ready'); if (session.kind !== 'ready') throw new Error('F5_I_FIXTURE_NOT_READY');
  const checkout = safe(() => createCheckout({ session, storage, http, products, authentication, newAttemptId: () => 'attempt-i5-' + (++ids) }));
  const stored = () => {
    const decoded = safe(() => decodeEnvelope(values.get(SESSION_KEY)!)); expect(decoded.ok).toBe(true);
    if (!decoded.ok) throw new Error('F5_I_INVALID_STORED_STATE'); return decoded.value;
  };
  checks.push(() => {
    expect(posts === expectedPosts && unexpected === 0 && nativeJson === 0 && unsafe === 0 && removes === 0).toBe(true);
    expect([...values.keys()].every(k => k === SESSION_KEY)).toBe(true);
    expect([...values.values()].every(s => clean(s) && !/"(?:password|bearer|authorization|headers|accessToken|loginPayload)"\s*:/i.test(s))).toBe(true);
  });
  return { checkout, authentication, products, storage, stored, timeline, gets, posted: posted.promise,
    posts: () => posts, logins: () => logins, writes: () => writes,
    expectPosts: (n: number) => { expectedPosts = n; }, reply: (v: Reply | Promise<Reply>) => { answer = v; },
    detail: (id: string, v: Reply | Promise<Reply>) => { details.set(id, v); },
    failDetail: (id: string) => { failedReads.add(id); },
    account: (sub: string) => { expectedBearer = token(sub); },
    fail: (v: typeof fault) => { fault = v; }, expire: () => { now = NOW + 3601000; },
    onPost: (f: () => void) => { onPost = f; },
    signIn: () => run(() => authentication.login({ name: NAME, password: PASSWORD })),
    expectedRequest: (body: string) => { expectedBody = body; },
  };
}
type Harness = ReturnType<typeof setup>;
function state(h: Harness) { return safe(() => h.checkout.snapshot()); }
function intention(h: Harness) { return copy(h.stored().cart.lines.map(l => ({ productId: l.productId, quantity: l.quantity }))); }
function noSuccess(h: Harness) { expect(state(h).knownResult === null || state(h).knownResult?.kind !== 'CONFIRMED').toBe(true); }
function neutralNotice(h: Harness) {
  const notice = state(h).notice; expect(typeof notice === 'string' && notice.trim().length > 0 && clean(notice)).toBe(true);
}
async function confirm(h: Harness) { h.expectPosts(1); await run(() => h.checkout.confirm()); }

for (const [label, context] of contexts) describe('F5-I checkout / ' + label, () => {
  it('US5.1 I01 mount reads do not create intent or send orders', async () => {
    const h = setup(context), before = copy(h.stored()); await h.signIn(); state(h); state(h);
    await Promise.resolve(); expect(equal(h.stored(), before) && h.posts() === 0 && h.writes() === 0).toBe(true);
  });
  it('US5.1 I02 reads every detail and persists detached PREPARED before the exact sole POST', async () => {
    const h = setup(context); await h.signIn(); const before = copy(h.stored().cart), auth = h.authentication.snapshot();
    let preparedBeforeNetwork = false;
    h.onPost(() => {
      const a = h.stored().attempts.find(a => a.attemptId === 'attempt-i5-1');
      preparedBeforeNetwork = h.timeline.indexOf('PREPARED') >= 0 && h.timeline.indexOf('PREPARED') < h.timeline.indexOf('POST') &&
        a?.ownerSub === A && a.cartId === before.cartId && a.cartRevision === before.revision &&
        a.authEpoch === auth.authEpoch && a.documentId === 'document-i5' &&
        a.snapshot.ownerSub === A && a.snapshot.items[0]?.unitPrice === '10.00' && a.snapshot.items[1]?.unitPrice === '7.50' &&
        equal(a.snapshot.items.map(l => ({ productId: l.productId, quantity: l.quantity })), before.lines.map(l => ({ productId: l.productId, quantity: l.quantity })));
    });
    await confirm(h); expect(preparedBeforeNetwork && equal([...h.gets].sort(), [P, Q].sort())).toBe(true);
    expect(state(h).knownResult?.kind === 'CONFIRMED' && h.stored().cart.lines.length === 0).toBe(true);
  });
  it.each(['anonymous', 'expired'] as const)('US5.1 I03 unusable authentication %s never submits', async mode => {
    const h = setup(context), before = intention(h); if (mode === 'expired') { await h.signIn(); h.expire(); }
    await run(() => h.checkout.confirm()); expect(equal(intention(h), before) && h.posts() === 0).toBe(true); noSuccess(h);
  });
  const failedDetails: readonly [string, Reply][] = [
    ['P01', { status: 404, body: '{"status":404,"error":"Not Found","message":"Product not found","path":"' + context + '/products/' + Q + '"}' }],
    ['P02', { status: 200, body: detail(Q, '0') }], ['P03', { status: 200, body: detail(Q, '-1') }],
    ['P04', { status: 200, body: detail(Q, '1.001') }], ['P05', { status: 500, body: '{}' }],
    ['P06', { status: 200, body: '{' }], ['P07', { status: 200, body: detail(Q, '99999999999999999.99') }],
  ];
  it.each(failedDetails)('US5.2 I04 detail impediment %s keeps every line and blocks orders', async (_id, reply) => {
    const h = setup(context); await h.signIn(); const before = intention(h); h.detail(Q, reply);
    await run(() => h.checkout.confirm()); expect(equal(intention(h), before) && h.stored().cart.lines.length === 2).toBe(true);
    expect(h.posts()).toBe(0); neutralNotice(h); noSuccess(h);
  });
  it.each(['transport', 'gateway'] as const)('US5.2 I05 preflight failure %s cannot submit a subset', async mode => {
    const h = setup(context); await h.signIn(); const before = intention(h);
    if (mode === 'transport') h.failDetail(Q);
    else h.detail(Q, { status: 502, body: '<html>unavailable</html>', contentType: 'text/html' });
    await run(() => h.checkout.confirm());
    expect(equal(intention(h), before) && h.posts() === 0).toBe(true); neutralNotice(h); noSuccess(h);
  });
  it.each(['logout', 'renew', 'switch'] as const)('US5.1 I06 changed auth context during preflight %s cancels unsent preparation', async action => {
    const h = setup(context); await h.signIn(); const before = intention(h), gate = deferred<Reply>(); h.detail(P, gate.promise);
    const work = run(() => h.checkout.confirm());
    await vi.waitFor(() => expect(h.gets.includes(P)).toBe(true));
    if (action === 'logout') h.authentication.logout();
    else { h.account(action === 'renew' ? A : B); await h.signIn(); }
    gate.resolve({ status: 200, body: detail(P) }); await work;
    expect(h.posts() === 0 && equal(intention(h), before) && h.stored().attempts.length === 0).toBe(true); noSuccess(h);
  });
  it.each(['revision', 'cart-id', 'owner'] as const)('US5.1 I07 changed stored composition context %s invalidates preflight', async change => {
    const h = setup(context); await h.signIn(); const gate = deferred<Reply>(); h.detail(P, gate.promise);
    const work = run(() => h.checkout.confirm());
    try {
      await vi.waitFor(() => expect(h.gets.includes(P)).toBe(true));
      const next = copy(h.stored());
      const cart = { ...next.cart, ...(change === 'revision' ? { revision: next.cart.revision + 1,
        lines: next.cart.lines.map((l, i) => i === 0 ? { ...l, quantity: 1 } : l) } :
        change === 'cart-id' ? { cartId: 'cart-external-i5' } : { ownerSub: B, revision: next.cart.revision + 1 }) };
      expect(h.storage.write({ ...next, revision: next.revision + 1, cart }).ok).toBe(true);
      const external = copy(h.stored().cart); gate.resolve({ status: 200, body: detail(P) }); await work;
      expect(h.posts() === 0 && equal(h.stored().cart, external)).toBe(true); noSuccess(h);
    } finally {
      // Release even when preparation fails, so the active observation cannot
      // leak into the next case. Normal execution releases only after the write.
      gate.resolve({ status: 200, body: detail(P) }); await work;
    }
  });
  it.each(['access', 'quota'] as const)('US5.1 I08 failed intent storage %s prevents all order transport', async fault => {
    const h = setup(context); await h.signIn(); const before = copy(h.stored()); h.fail(fault);
    await run(() => h.checkout.confirm()); h.fail('none');
    expect(h.posts() === 0 && equal(h.stored(), before)).toBe(true); neutralNotice(h); noSuccess(h);
  });
  it('US5.3 I09 same-tick double confirmation and edits lock during preflight and POST', async () => {
    const h = setup(context); await h.signIn(); const before = intention(h), detailGate = deferred<Reply>(), replyGate = deferred<Reply>();
    h.detail(P, detailGate.promise); h.reply(replyGate.promise); h.expectPosts(1);
    const first = run(() => h.checkout.confirm()), second = run(() => h.checkout.confirm());
    await vi.waitFor(() => expect(h.gets.includes(P)).toBe(true));
    const line = h.stored().cart.lines[0]!;
    const commands = [{ kind: 'set-quantity', productId: P, quantity: '9' }, { kind: 'remove', productId: Q },
      { kind: 'increment', productId: P }, { kind: 'decrement', productId: P },
      { kind: 'add', product: { id: line.productId, name: line.name, image: 'https://images.invalid/f5.png', price: line.price }, quantity: '1' }] as const;
    const preflightComposition = copy(h.stored().cart);
    for (const command of commands) {
      await run(() => h.checkout.command(command));
      expect(equal(h.stored().cart, preflightComposition)).toBe(true);
    }
    expect(equal(intention(h), before)).toBe(true);
    detailGate.resolve({ status: 200, body: detail(P) }); await h.posted;
    const immutable = () => h.stored().attempts.map(a => ({ attemptId: a.attemptId, ownerSub: a.ownerSub,
      cartId: a.cartId, cartRevision: a.cartRevision, authEpoch: a.authEpoch, documentId: a.documentId, snapshot: a.snapshot }));
    const prepared = copy(immutable());
    expect(prepared.length).toBe(1);
    const postComposition = copy(h.stored().cart);
    for (const command of commands) {
      await run(() => h.checkout.command(command));
      expect(equal(h.stored().cart, postComposition) && equal(immutable(), prepared)).toBe(true);
    }
    const third = run(() => h.checkout.confirm());
    expect(h.posts() === 1 && h.stored().attempts.length === 1 && equal(intention(h), before) && equal(immutable(), prepared)).toBe(true);
    expect(h.gets.filter(id => id === P).length === 1 && h.gets.filter(id => id === Q).length === 1).toBe(true);
    replyGate.resolve({ status: 201, body: order() }); await Promise.all([first, second, third]);
    expect(state(h).knownResult?.kind === 'CONFIRMED').toBe(true);
  });
  it('US5.4 I10 preview ten does not override returned twelve times two equals twenty four', async () => {
    const h = setup(context, true); await h.signIn(); await confirm(h);
    const known = state(h).knownResult;
    expect(known?.kind === 'CONFIRMED' && equal(known.order, expectedOrder(true))).toBe(true);
    expect(equal(h.gets, [P])).toBe(true);
    expect(h.stored().cart.lines.length === 0).toBe(true);
  });
  it('US5.5 US5.6 I11 complete 201 needs neither Location nor historical product name', async () => {
    const h = setup(context); await h.signIn(); await confirm(h); const s = state(h), a = h.stored().attempts[0];
    expect(s.knownResult?.kind === 'CONFIRMED' && equal(s.knownResult.order, expectedOrder()) &&
      a?.state === 'CONFIRMED' && equal(a.confirmation, expectedOrder())).toBe(true);
    expect(s.knownResult?.kind === 'CONFIRMED' && equal(Object.keys(s.knownResult.order).sort(), ['id', 'accountId', 'createdAt', 'status', 'items', 'total'].sort())).toBe(true);
    expect(h.stored().cart.lines.length === 0 && h.authentication.snapshot().ownerSub === A && h.logins() === 1).toBe(true);
  });
  it.each([['D01', '"accountId":' + A, '"accountId":' + B], ['D02', '"total":"46.50"', '"total":"46.51"'],
    ['D03', '"quantity":2', '"quantity":1'], ['D04', '"status":"WAITING_PAYMENT",', ''],
    ['D05', '"productId":' + Q, '"productId":' + P], ['D06', '"subtotal":"24.00"', '"subtotal":"23.99"'],
    ['D07', '"id":' + ORDER, '"id":' + ORDER + ',"id":' + ORDER], ['D08', order(), PASSWORD],
    ['D09', order(), order(true)], ['D10', '2026-11-12T12:00:00.123Z', '2026-02-29T12:00:00Z']] as const)
    ('US5.5 I12 unusable 201 %s never clears or fabricates a confirmation', async (_id, from, to) => {
      const h = setup(context); await h.signIn(); const before = intention(h); h.reply({ status: 201, body: order().replace(from, to) });
      await confirm(h); expect(equal(intention(h), before)).toBe(true); noSuccess(h);
      expect(clean({ notice: state(h).notice, knownResult: state(h).knownResult })).toBe(true);
    });
  const refusals = [
    ['E01', 400, 'Bad Request', 'Invalid order data'], ['E02', 401, 'Unauthorized', 'Authentication required or invalid'],
    ['E03', 403, 'Forbidden', 'Order registration not permitted'], ['E04', 404, 'Not Found', 'Product not found'],
    ['E05', 422, 'Unprocessable Entity', 'Duplicate product in order'], ['E06', 422, 'Unprocessable Entity', 'Product price is not valid for order'],
    ['E07', 422, 'Unprocessable Entity', 'Order value cannot be represented'],
  ] as const;
  it.each(refusals)('US5.7 US5.8 I13 usable integral recusal %s preserves intent with no automatic retry', async (_id, status, error, message) => {
    const h = setup(context); await h.signIn(); const before = intention(h);
    h.reply({ status, body: JSON.stringify({ status, error, message, path: context + '/orders' }) }); await confirm(h);
    const known = state(h).knownResult;
    expect(known?.kind === 'REJECTED' && known.status === status && equal(intention(h), before)).toBe(true);
    expect(h.stored().attempts[0]?.state === 'REJECTED').toBe(true);
    const oldBearer = h.authentication.snapshot();
    expect(status === 401 ? oldBearer.bearer === null : oldBearer.bearer === token(A)).toBe(true);
    await run(() => h.checkout.command({ kind: 'set-quantity', productId: P, quantity: '1' }));
    h.account(A); await h.signIn(); state(h); await Promise.resolve();
    expect(h.posts() === 1 && h.stored().cart.lines.length === 2).toBe(true); noSuccess(h);
  });
  it.each(['wrong-path', 'wrong-status', 'unknown-category', 'private-message', 'html', 'server-error'] as const)
    ('US5.7 I14 observation %s is not contractual recusal or success', async mode => {
      const h = setup(context); await h.signIn(); const before = intention(h);
      const body = { status: mode === 'wrong-status' ? 403 : 400, error: mode === 'unknown-category' ? 'Unknown' : 'Bad Request',
        message: mode === 'private-message' ? PASSWORD : 'Invalid order data', path: mode === 'wrong-path' ? '/wrong/orders' : context + '/orders' };
      h.reply(mode === 'html' ? { status: 400, body: '<html>error</html>', contentType: 'text/html' } :
        mode === 'server-error' ? { status: 500, body: JSON.stringify({ status: 500, error: 'Internal Server Error',
          message: 'Order registration could not be completed', path: context + '/orders' }) } :
          { status: 400, body: JSON.stringify(body) });
      await confirm(h); const kind = state(h).knownResult?.kind;
      expect(kind !== 'CONFIRMED' && kind !== 'REJECTED' && equal(intention(h), before)).toBe(true);
      expect(clean({ notice: state(h).notice, knownResult: state(h).knownResult })).toBe(true);
    });
  it('US5.9 I15 changed catalogue and new local cart never recalculate the stored confirmed order', async () => {
    const h = setup(context); await h.signIn(); await confirm(h); const before = copy(expectedOrder()), record = copy(h.stored().attempts[0]);
    const known = state(h).knownResult;
    expect(known?.kind === 'CONFIRMED' && equal(known.order, before)).toBe(true);
    h.detail(P, { status: 200, body: detail(P, '999.00', 'Nome atual diferente') });
    const read = await run(() => h.products.detail(P)); expect(read.kind).toBe('product');
    if (read.kind !== 'product') throw new Error('F5_I_EXPECTED_CURRENT_PRODUCT');
    await run(() => h.checkout.command({ kind: 'add', product: read.product, quantity: '1' }));
    expect(h.stored().cart.lines.length === 1 && h.stored().cart.lines[0]?.price.lexeme === '999.00').toBe(true);
    const retained = h.stored().attempts[0];
    expect(retained?.state === 'CONFIRMED' && equal(retained.confirmation, before) && equal(retained, record)).toBe(true);
    expect(h.posts() === 1 && h.logins() === 1).toBe(true); // All other write routes are rejected by the port.
  });
});
