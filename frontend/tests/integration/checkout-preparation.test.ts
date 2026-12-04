/** T042 coordination only. Controlled I/O does not implement T043 codecs/results. */
import { describe, expect, it, vi } from 'vitest';
import { isDeepStrictEqual } from 'node:util';
import { createCheckout } from '../../src/domain/checkout';
import type { CheckoutOptions } from '../../src/domain/checkout';
import { createAuthentication } from '../../src/domain/authentication';
import { createLogin } from '../../src/api/login';
import { createProducts } from '../../src/api/products';
import { createHttpClient } from '../../src/api/http';
import type { HttpResult } from '../../src/api/http';
import { exact } from '../../src/domain/exact';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';
import { decodeEnvelope } from '../../src/session/envelope';
import type { PreparedAttempt } from '../../src/domain/attempt';

const A = '9007199254740992', B = '9007199254740993', P = '9223372036854775806', Q = '9007199254740993';
const NOW = Date.parse('2026-11-12T12:00:00Z');
function gate<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function detail(id: string, price = '12.00') {
  return '{"id":' + id + ',"name":"Atual","image":"https://images.invalid/t042.png","description":"Detalhe","categories":[],"price":' + price + '}';
}
function setup(context: '' | '/api', dispatch = true) {
  let now = NOW, subject = A, fault: 'none' | 'access' | 'write' = 'none', reads = 0, posts = 0, calls = 0;
  let sent: PreparedAttempt | null = null;
  const events: string[] = [], details = new Map<string, string | Promise<string>>([[P, detail(P)], [Q, detail(Q, '8.00')]]);
  const reply = gate<HttpResult>(), sawPost = gate<void>();
  const values = new Map([[SESSION_KEY, JSON.stringify({ schemaVersion: 1, sessionId: 'session-t042', revision: 2, recovery: 'READY',
    cart: { cartId: 'cart-t042', revision: 3, ownerSub: A, warnings: ['PREVIEW_STALE'], lines: [P, Q].map(id => ({
      productId: id, quantity: 2, name: 'Anterior', price: { lexeme: '10.00', cents: '1000', eligible: true },
    })) }, attempts: [] })]]);
  const port = { getItem: (k: string) => { if (fault === 'access') throw new Error('T042_CONTROLLED_STORAGE'); return values.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (fault === 'write') throw new Error('T042_CONTROLLED_STORAGE'); values.set(k, v);
      const decoded = decodeEnvelope(v); if (!decoded.ok) throw new Error('T042_INVALID_FIXTURE');
      events.push(decoded.value.attempts.at(-1)?.state ?? 'CART'); }, removeItem: () => { throw new Error('T042_REMOVAL_FORBIDDEN'); } };
  const storage = createSessionStorage({ getStorage: () => port });
  const httpResult = createHttpClient({ origin: 'http://127.0.0.1:5173', context, codec: exact, fetch: async (url, init) => {
    const path = new URL(url).pathname;
    let text: string;
    if (path === context + '/login') {
      const bearer = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
        Buffer.from(JSON.stringify({ sub: subject, iat: now / 1000, exp: now / 1000 + 60 })).toString('base64url') + '.Zml4dHVyZQ';
      text = JSON.stringify({ accessToken: bearer, tokenType: 'Bearer' });
    } else if (init.method === 'GET') { reads++; text = await details.get(path.slice(path.lastIndexOf('/') + 1))!; }
    else { posts++; events.push('POST'); sawPost.resolve(); text = '{}'; }
    return { status: 200, redirected: false, headers: new Headers({ 'Content-Type': 'application/json' }), text: async () => text,
      json: async () => { throw new Error('T042_NATIVE_JSON_FORBIDDEN'); } };
  } });
  if (!httpResult.ok) throw new Error('T042_HTTP_FIXTURE');
  const http = httpResult.client, products = createProducts(http), authentication = createAuthentication({ login: createLogin(http), now: () => now });
  const session = hydrateSession({ storage, sessionId: 'session-t042', documentId: 'document-t042-' + context });
  const options: CheckoutOptions = { session, storage, http, products, authentication, newAttemptId: () => 'attempt-t042',
    ...(dispatch ? { sendPrepared: async (attempt, transport) => {
      calls++; sent = attempt;
      // A fixed HTTP fixture exercises sequencing only; it is not an order codec.
      await transport.http.request({ method: 'POST', path: '/orders', body: '{}', accessToken: transport.accessToken });
      return await reply.promise;
    } } : {}) };
  const checkout = createCheckout(options);
  function stored() { const d = decodeEnvelope(values.get(SESSION_KEY)!); if (!d.ok) throw new Error('T042_INVALID_STORED_FIXTURE'); return d.value; }
  return { checkout, options, storage, authentication, details, events, stored, sawPost: sawPost.promise,
    counts: () => ({ reads, posts, calls }), sent: () => sent,
    signIn: () => authentication.login({ name: 'fixture', password: 'fixture' }),
    subject: (v: string) => { subject = v; }, expire: () => { now += 61000; }, fault: (v: typeof fault) => { fault = v; },
    complete: () => reply.resolve({ kind: 'failure', reason: 'invalid-response', status: 201, path: context + '/orders' }),
    other: () => createCheckout({ ...options, storage: createSessionStorage({ getStorage: () => port }) }),
  };
}
for (const context of ['', '/api'] as const) describe('T042 coordination / ' + (context || 'root'), () => {
  it('mount and snapshots have no intent or transport effects', async () => {
    const h = setup(context), before = h.stored(); await h.signIn(); h.checkout.snapshot(); h.checkout.snapshot();
    expect(isDeepStrictEqual(h.stored(), before) && h.events.length === 0 && h.counts().posts === 0).toBe(true);
  });
  it('updates every detail without changing composition revision and persists PREPARED before its one transport call', async () => {
    const h = setup(context); await h.signIn(); const work = h.checkout.confirm(); await h.sawPost;
    const a = h.sent(), saved = h.stored();
    expect(h.events.indexOf('PREPARED') >= 0 && h.events.indexOf('PREPARED') < h.events.indexOf('POST')).toBe(true);
    expect(h.counts().reads === 2 && h.counts().posts === 1 && h.counts().calls === 1).toBe(true);
    expect(saved.cart.revision === 3 && saved.cart.lines[0]?.price.cents === 1200n && saved.cart.lines[1]?.price.cents === 800n).toBe(true);
    expect(a?.cartRevision === 3 && a.authEpoch === h.authentication.snapshot().authEpoch && a.documentId === 'document-t042-' + context &&
      a.snapshot.items[0]?.unitPrice === '12.00' && a.snapshot.items[1]?.unitPrice === '8.00').toBe(true);
    expect(a !== null && Object.isFrozen(a.snapshot.items) && Object.isFrozen(a.snapshot.items[0])).toBe(true);
    h.complete(); await work;
    expect(h.checkout.snapshot().knownResult === null && h.stored().cart.lines.length === 2).toBe(true);
  });
  it('locks every composition edit and same-tick reentry across coordinators during reads and transport', async () => {
    const h = setup(context), pending = gate<string>(); await h.signIn(); h.details.set(P, pending.promise);
    const other = h.other(), before = h.stored().cart;
    const first = h.checkout.confirm(), second = h.checkout.confirm(), competing = other.confirm();
    await vi.waitFor(() => expect(h.counts().reads).toBeGreaterThan(0));
    const commands = [{ kind: 'set-quantity', productId: P, quantity: '9' }, { kind: 'increment', productId: P },
      { kind: 'decrement', productId: P }, { kind: 'remove', productId: Q },
      { kind: 'add', product: { id: before.lines[0]!.productId, name: 'Outro', image: 'https://images.invalid/x', price: before.lines[0]!.price }, quantity: '1' }] as const;
    for (const command of commands) { h.checkout.command(command); other.command(command); expect(isDeepStrictEqual(h.stored().cart, before)).toBe(true); }
    pending.resolve(detail(P)); await h.sawPost;
    const prepared = h.stored();
    for (const command of commands) { h.checkout.command(command); other.command(command); expect(isDeepStrictEqual(h.stored(), prepared)).toBe(true); }
    await other.confirm(); expect(h.counts().posts === 1 && h.stored().attempts.length === 1).toBe(true);
    h.complete(); await Promise.all([first, second, competing]);
    await h.checkout.confirm(); expect(h.counts().posts).toBe(1); // No response validation/settlement in T042.
  });
  it.each(['logout', 'renew', 'switch', 'expire', 'dispose'] as const)('cancels unsent preparation after context change %s', async change => {
    const h = setup(context), pending = gate<string>(); await h.signIn(); h.details.set(P, pending.promise);
    const work = h.checkout.confirm(); await vi.waitFor(() => expect(h.counts().reads).toBeGreaterThan(0));
    if (change === 'logout') h.authentication.logout();
    else if (change === 'renew' || change === 'switch') { if (change === 'switch') h.subject(B); await h.signIn(); }
    else if (change === 'expire') h.expire(); else h.checkout.dispose();
    pending.resolve(detail(P)); await work;
    expect(h.counts().posts === 0 && h.stored().attempts.length === 0).toBe(true);
  });
  it.each(['revision', 'owner', 'cart-id'] as const)('does not overwrite a changed stored context %s', async change => {
    const h = setup(context), pending = gate<string>(); await h.signIn(); h.details.set(P, pending.promise);
    const work = h.checkout.confirm(); await vi.waitFor(() => expect(h.counts().reads).toBeGreaterThan(0));
    const old = h.stored(), cart = { ...old.cart, revision: old.cart.revision + 1,
      ...(change === 'revision' ? { lines: old.cart.lines.map((l, i) => i === 0 ? { ...l, quantity: 1 } : l) } :
        change === 'owner' ? { ownerSub: exact.parseId(B).ok ? B : null } : { cartId: 'external-t042' }) };
    expect(h.storage.write({ ...old, revision: old.revision + 1, cart }).ok).toBe(true);
    const external = h.stored(); pending.resolve(detail(P)); await work;
    expect(h.counts().posts === 0 && isDeepStrictEqual(h.stored(), external)).toBe(true);
  });
  it.each(['access', 'write'] as const)('failed storage %s cannot reach transport or replace the old envelope', async fault => {
    const h = setup(context); await h.signIn(); const before = h.stored(); h.fault(fault);
    await h.checkout.confirm(); h.fault('none');
    expect(h.counts().posts === 0 && isDeepStrictEqual(h.stored(), before) && h.checkout.snapshot().notice !== null).toBe(true);
  });
  it('does not send a subset or create an attempt for unusable updated details', async () => {
    const h = setup(context); await h.signIn(); h.details.set(Q, detail(Q, '0'));
    await h.checkout.confirm(); expect(h.counts().posts === 0 && h.stored().cart.lines.length === 2 && h.stored().attempts.length === 0).toBe(true);
  });
  it('uses the T043 transport when no override is injected and keeps an unusable 200 unconfirmed', async () => {
    const h = setup(context, false); await h.signIn(); await h.checkout.confirm();
    expect(h.counts().posts === 1 && h.stored().attempts[0]?.state === 'UNCERTAIN' &&
      h.stored().cart.lines.length === 2 && h.checkout.snapshot().knownResult === null && h.checkout.snapshot().notice !== null).toBe(true);
  });
  it('refuses a stale conditional write while preserving the newer stored envelope', () => {
    const h = setup(context), old = h.stored(), next = { ...old, revision: old.revision + 1 };
    expect(h.storage.write(next).ok).toBe(true);
    expect(h.storage.writeIfCurrent({ ...old, revision: old.revision + 2 }, old).ok).toBe(false);
    expect(isDeepStrictEqual(h.stored(), next)).toBe(true);
  });
});
