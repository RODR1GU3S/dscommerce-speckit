/** T043: a response can settle only its sending handle and current context. */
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
function setup(context: '' | '/api') {
  let subject = A, failWrite = false, posts = 0;
  const posted = gate<void>(), response = gate<void>();
  const values = new Map([[SESSION_KEY, JSON.stringify({ schemaVersion: 1, sessionId: 't043-session', revision: 2, recovery: 'READY',
    cart: { cartId: 't043-cart', revision: 1, ownerSub: A, warnings: [], lines: [{ productId: P, quantity: 2, name: 'Consulta', price: { lexeme: '10.00', cents: '1000', eligible: true } }] }, attempts: [] })]]);
  const storage = createSessionStorage({ getStorage: () => ({ getItem: k => values.get(k) ?? null,
    setItem: (k, v) => { if (failWrite) throw Error('T043_STORAGE'); values.set(k, v); }, removeItem: () => { throw Error('T043_NO_REMOVE'); } }) });
  const client = createHttpClient({ origin: 'http://127.0.0.1:5173', context, codec: exact, fetch: async (url, init) => {
    let body: string, status = 200;
    if (new URL(url).pathname === context + '/login') {
      const candidate = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
        Buffer.from(JSON.stringify({ sub: subject, iat: now / 1000, exp: now / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
      body = JSON.stringify({ accessToken: candidate, tokenType: 'Bearer' });
    } else if (init.method === 'GET') body = '{"id":' + P + ',"name":"Consulta","image":"https://images.invalid/p.png","description":"Detalhe","categories":[],"price":10.00}';
    else {
      posts++; posted.resolve(); await response.promise; status = 201;
      body = '{"id":2,"accountId":' + A + ',"createdAt":"2026-11-13T00:00:00Z","status":"WAITING_PAYMENT","items":[{"productId":' + P + ',"quantity":2,"unitPrice":"12.00","subtotal":"24.00"}],"total":"24.00"}';
    }
    return { status, redirected: false, headers: new Headers({ 'Content-Type': 'application/json' }), text: async () => body,
      json: async () => { throw Error('T043_NO_NATIVE_JSON'); } };
  } });
  if (!client.ok) throw Error('T043_HTTP');
  const http = client.client, authentication = createAuthentication({ login: createLogin(http), now: () => now });
  const session = hydrateSession({ storage, sessionId: 't043-session', documentId: 't043-document-' + context });
  const checkout = createCheckout({ session, storage, authentication, http, products: createProducts(http), newAttemptId: () => 't043-attempt' });
  const stored = () => { const r = decodeEnvelope(values.get(SESSION_KEY)!); if (!r.ok) throw Error('T043_STORED'); return r.value; };
  return { checkout, storage, authentication, stored, posted: posted.promise, finish: () => response.resolve(), posts: () => posts,
    external: (value: unknown) => { const encoded = encodeEnvelope(value); if (!encoded.ok) throw Error('T043_EXTERNAL_FIXTURE'); values.set(SESSION_KEY, encoded.value); },
    signIn: () => authentication.login({ name: 'fixture', password: 'fixture' }), subject: (s: string) => { subject = s; }, failWrite: () => { failWrite = true; } };
}
for (const context of ['', '/api'] as const) describe('T043 confirmation guards / ' + (context || 'root'), () => {
  it.each(['logout', 'renew', 'switch', 'cart-revision', 'cart-id', 'attempt-id', 'attempt-snapshot', 'dispose', 'result-storage'] as const)
    ('preserves the cart and suppresses success after %s during POST', async change => {
      const h = setup(context); await h.signIn(); const work = h.checkout.confirm(); await h.posted;
      if (change === 'logout') h.authentication.logout();
      else if (change === 'renew' || change === 'switch') { if (change === 'switch') h.subject(B); await h.signIn(); }
      else if (change === 'dispose') h.checkout.dispose();
      else if (change === 'result-storage') h.failWrite();
      else {
        const old = h.stored();
        const cart = { ...old.cart, ...(change === 'cart-revision' ? { revision: old.cart.revision + 1 } : change === 'cart-id' ? { cartId: 'new-cart' } : {}) };
        const attempts = old.attempts.map(a => ({ ...a, ...(change === 'attempt-id' ? { attemptId: 'other-attempt' } :
          change === 'attempt-snapshot' ? { snapshot: { ...a.snapshot, items: a.snapshot.items.map(i => ({ ...i, name: 'Changed' })) } } : {}) }));
        // Model external replacement through the read port, including edits that
        // the write adapter itself correctly refuses as lost attempt identity.
        h.external({ ...old, revision: old.revision + 1, cart, attempts });
      }
      h.finish(); await work;
      expect(h.posts() === 1 && h.stored().cart.lines.length === 1 && h.checkout.snapshot().knownResult === null &&
        h.stored().attempts.every(a => a.state !== 'CONFIRMED')).toBe(true);
      await h.checkout.confirm(); expect(h.posts() === 1).toBe(true);
    });
  it('hides an accepted result after a different authentication context takes over', async () => {
    const h = setup(context); await h.signIn(); const work = h.checkout.confirm(); await h.posted; h.finish(); await work;
    expect(h.checkout.snapshot().knownResult?.kind === 'CONFIRMED').toBe(true);
    h.subject(B); await h.signIn(); expect(h.checkout.snapshot().knownResult === null).toBe(true);
    expect(h.stored().attempts[0]?.state === 'CONFIRMED').toBe(true);
  });
});
