/** T045: refusal persistence, editability and stale 401 guards. */
import { describe, expect, it } from 'vitest';
import { createCheckout } from '../../src/domain/checkout';
import { createAuthentication } from '../../src/domain/authentication';
import { createLogin } from '../../src/api/login';
import { createProducts } from '../../src/api/products';
import { createHttpClient } from '../../src/api/http';
import { exact } from '../../src/domain/exact';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';
import { decodeEnvelope, encodeEnvelope } from '../../src/session/envelope';

const A = '9007199254740992', B = '9007199254740993', P = '9223372036854775807', now = Date.parse('2026-11-13T00:00:00Z');
function gate<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { resolve, promise }; }
function setup(context: '' | '/api', status: 401 | 403 = 403) {
  let subject = A, failWrite = false, posts = 0, attempts = 0;
  const posted = gate<void>(), response = gate<void>();
  const values = new Map([[SESSION_KEY, JSON.stringify({ schemaVersion: 1, sessionId: 't045-session', revision: 2, recovery: 'READY',
    cart: { cartId: 't045-cart', revision: 1, ownerSub: A, warnings: [], lines: [{ productId: P, quantity: 2, name: 'Consulta', price: { lexeme: '10.00', cents: '1000', eligible: true } }] }, attempts: [] })]]);
  const storage = createSessionStorage({ getStorage: () => ({ getItem: k => values.get(k) ?? null,
    setItem: (k, v) => { if (failWrite) throw Error('T045_STORAGE'); values.set(k, v); }, removeItem: () => { throw Error('T045_NO_REMOVE'); } }) });
  const client = createHttpClient({ origin: 'http://127.0.0.1:5173', context, codec: exact, fetch: async (url, init) => {
    let body: string, responseStatus = 200;
    if (new URL(url).pathname === context + '/login') {
      const candidate = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
        Buffer.from(JSON.stringify({ sub: subject, iat: now / 1000, exp: now / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
      body = JSON.stringify({ accessToken: candidate, tokenType: 'Bearer' });
    } else if (init.method === 'GET') body = '{"id":' + P + ',"name":"Consulta","image":"https://images.invalid/p.png","description":"Detalhe","categories":[],"price":10.00}';
    else {
      posts++; posted.resolve(); await response.promise; responseStatus = status;
      body = JSON.stringify({ status, error: status === 401 ? 'Unauthorized' : 'Forbidden',
        message: status === 401 ? 'Authentication required or invalid' : 'Order registration not permitted', path: context + '/orders' });
    }
    return { status: responseStatus, redirected: false, headers: new Headers({ 'Content-Type': 'application/json' }), text: async () => body,
      json: async () => { throw Error('T045_NO_NATIVE_JSON'); } };
  } });
  if (!client.ok) throw Error('T045_HTTP');
  const http = client.client, authentication = createAuthentication({ login: createLogin(http), now: () => now });
  const session = hydrateSession({ storage, sessionId: 't045-session', documentId: 't045-document-' + context });
  const checkout = createCheckout({ session, storage, authentication, http, products: createProducts(http), newAttemptId: () => 't045-attempt-' + (++attempts) });
  const stored = () => { const r = decodeEnvelope(values.get(SESSION_KEY)!); if (!r.ok) throw Error('T045_STORED'); return r.value; };
  return { checkout, storage, authentication, stored, posted: posted.promise, finish: () => response.resolve(), posts: () => posts,
    external: (value: unknown) => { const encoded = encodeEnvelope(value); if (!encoded.ok) throw Error('T045_EXTERNAL_FIXTURE'); values.set(SESSION_KEY, encoded.value); },
    signIn: () => authentication.login({ name: 'fixture', password: 'fixture' }), subject: (s: string) => { subject = s; }, failWrite: () => { failWrite = true; } };
}

for (const context of ['', '/api'] as const) describe('T045 refusal guards / ' + (context || 'root'), () => {
  it.each([401, 403] as const)('persists %i before exposing rejection, unlocks edits and never resends after login', async status => {
    const h = setup(context, status); await h.signIn();
    const work = h.checkout.confirm(); await h.posted;
    const before = h.stored();
    expect(before.attempts[0]?.state === 'IN_FLIGHT' && h.checkout.snapshot().blocked).toBe(true);
    h.finish(); await work;
    const result = h.checkout.snapshot(), after = h.stored();
    expect(result.knownResult?.kind === 'REJECTED' && result.knownResult.status === status && !result.blocked &&
      after.attempts[0]?.state === 'REJECTED' && after.cart.cartId === before.cart.cartId &&
      after.cart.revision === before.cart.revision && after.cart.lines[0]?.quantity === 2 &&
      JSON.stringify(after.attempts[0]?.snapshot) === JSON.stringify(before.attempts[0]?.snapshot)).toBe(true);
    expect(status === 401 ? h.authentication.snapshot().bearer === null : h.authentication.snapshot().state === 'AUTHENTICATED').toBe(true);
    h.checkout.command({ kind: 'set-quantity', productId: P, quantity: '3' });
    expect(h.stored().cart.lines[0]?.quantity === 3 && !h.checkout.snapshot().blocked).toBe(true);
    await h.signIn(); await Promise.resolve();
    expect(h.posts() === 1 && h.checkout.snapshot().knownResult === null).toBe(true);
    await h.checkout.confirm();
    expect(h.posts() === 2 && h.stored().attempts.length === 2 && h.stored().attempts.every(a => a.state === 'REJECTED')).toBe(true);
  });
  it.each(['logout', 'renew', 'switch', 'cart-revision', 'attempt-id', 'dispose', 'result-storage'] as const)
    ('does not accept or apply stale 401 after %s during POST', async change => {
      const h = setup(context, 401); await h.signIn(); const work = h.checkout.confirm(); await h.posted;
      if (change === 'logout') h.authentication.logout();
      else if (change === 'renew' || change === 'switch') { if (change === 'switch') h.subject(B); await h.signIn(); }
      else if (change === 'dispose') h.checkout.dispose();
      else if (change === 'result-storage') h.failWrite();
      else {
        const old = h.stored();
        h.external({ ...old, revision: old.revision + 1,
          cart: { ...old.cart, revision: old.cart.revision + (change === 'cart-revision' ? 1 : 0) },
          attempts: old.attempts.map(a => ({ ...a, attemptId: change === 'attempt-id' ? 'other-attempt' : a.attemptId })) });
      }
      const auth = h.authentication.snapshot();
      h.finish(); await work;
      expect(h.posts() === 1 && h.stored().cart.lines.length === 1 && h.checkout.snapshot().knownResult === null &&
        h.stored().attempts.every(a => a.state !== 'REJECTED') && h.authentication.snapshot().authEpoch === auth.authEpoch &&
        h.authentication.snapshot().state === auth.state).toBe(true);
      await h.checkout.confirm(); expect(h.posts() === 1).toBe(true);
    });
});
