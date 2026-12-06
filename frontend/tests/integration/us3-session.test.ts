/**
 * T025 authorship only. I cells: US3.1/4/5/7; no execution or RED/GREEN.
 * US3.2/3/6 are reserved to B/R/M, including noopener, real session closure,
 * restore/duplication limits and independent observation of a committed order.
 * This Map is an I/O port, never a browser/session-lifecycle implementation.
 *
 * Expected future interfaces, with no local provider or mock of the SUT:
 * T028 createSessionStorage({ getStorage: () => StoragePort }) exports SESSION_KEY;
 *   read() -> { kind: 'ready', envelope } | { kind: 'empty' } |
 *             { kind: 'blocked', message }; write(envelope) -> { ok, message? }.
 *   StoragePort is getItem/setItem/removeItem; getStorage may throw as browsers do.
 * T029 hydrateSession({ storage, sessionId, documentId }) ->
 *   { kind: 'ready', envelope, documentId, authentication: { state: 'ANONYMOUS',
 *     bearer: null, password: null }, previewState: 'UNCHECKED', canSubmit: false }
 *   | { kind: 'blocked', message }. Restored generations must not be reused.
 * The envelope wire/domain protocol is documented in unit/us3-session.test.ts.
 * T035 createLogin(http); createAuthentication({ login, now }) ->
 *   { login({name,password}): Promise<void>, snapshot() }; memory-only identity.
 * T042/T050 createCheckout({ session, storage, http, products, authentication,
 *   newAttemptId }) -> { confirm({ acknowledgeDuplicateRisk?: boolean }?): Promise<void>, snapshot() }.
 * snapshot exposes envelope, blocked, notice and knownResult (null or result
 * {kind: CONFIRMED|REJECTED,...}). confirm is an explicit user decision, not mount.
 * Real production adapters must compose through the controlled HTTP/storage ports.
 * Only joint cases load authentication/checkout; none of their logic is emulated.
 * Missing future modules are preparation blocks, not functional test failures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeEnvelope } from '../../src/session/envelope';
import { createSessionStorage, SESSION_KEY } from '../../src/session/storage';
import { hydrateSession } from '../../src/session/hydrate';
import { createHttpClient } from '../../src/api/http';
import { createProducts } from '../../src/api/products';
import { exact } from '../../src/domain/exact';
import type { FetchPort } from '../../src/api/http';

const OWNER = '9223372036854775807';
const PRODUCT = '9007199254740993';
const OTHER = '9007199254740992';
const ORIGIN = 'http://127.0.0.1:5173';
const NOW = Date.parse('2026-11-05T12:00:00Z');
const PASSWORD = 'public-test-only-password';
// A public synthetic token, not Java authentication proof; no secret/signing key.
const TOKEN = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
  Buffer.from(JSON.stringify({ sub: OWNER, iat: NOW / 1000, exp: NOW / 1000 + 3600 })).toString('base64url') + '.fixture';
const contexts = [['root', ''], ['api', '/api']] as const;
const resumable = [['US3.5', 'PREPARED'], ['US3.5', 'IN_FLIGHT'], ['US3.4', 'UNCERTAIN']] as const;
function wire() {
  return {
    schemaVersion: 1, sessionId: 'session-i', revision: 7, recovery: 'READY',
    cart: { cartId: 'cart-i', revision: 3, ownerSub: OWNER, lines: [
      { productId: PRODUCT, name: 'Produto A', quantity: 2,
        price: { lexeme: '10.00', cents: '1000', eligible: true } },
      { productId: OTHER, name: 'Produto B', quantity: 3,
        price: { lexeme: '7.50', cents: '750', eligible: true } },
    ], warnings: ['PREVIEW_STALE'] }, attempts: [] as ReturnType<typeof attempt>[],
  };
}
function attempt(state: 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN' = 'UNCERTAIN') {
  return {
    attemptId: 'attempt-old', ownerSub: OWNER, cartId: 'cart-i', cartRevision: 3,
    authEpoch: 4, documentId: 'document-old', state,
    snapshot: { ownerSub: OWNER, items: [
      { productId: PRODUCT, quantity: 2, name: 'Produto A', unitPrice: '10.00' },
      { productId: OTHER, quantity: 3, name: 'Produto B', unitPrice: '7.50' },
    ] }, warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [],
  };
}
function domain(text: string) {
  const result = decodeEnvelope(text);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error('F3_I_EXPECTED_VALID_FIXTURE');
  return result.value;
}
function intention(cart: ReturnType<typeof domain>['cart']) {
  return { ownerSub: cart.ownerSub,
    items: cart.lines.map((line: { productId: string; quantity: number }) =>
      ({ productId: line.productId, quantity: line.quantity })) };
}
function neutral(message: unknown): void {
  expect(typeof message === 'string' && message.length > 0).toBe(true);
  expect(typeof message === 'string' && [PASSWORD, TOKEN, 'private-storage-diagnostic'].some((s) => message.includes(s))).toBe(false);
}

let ambientCalls = 0;
let localWrites = 0;
let secretLogs = 0;
let checks: (() => void)[] = [];
beforeEach(() => {
  ambientCalls = 0; localWrites = 0; secretLogs = 0; checks = [];
  // Keep only a boolean/counter; console spies must not retain credential arguments.
  const inspectLog = (...args: unknown[]) => {
    try {
      const text = JSON.stringify(args, (_key, value: unknown) => typeof value === 'bigint' ? String(value) : value) ?? '';
      if (text.includes(PASSWORD) || text.includes(TOKEN)) secretLogs++;
    } catch { secretLogs++; }
  };
  vi.stubGlobal('console', { ...console, ...Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug', 'trace', 'table'].map((method) => [method, inspectLog])) });
  vi.stubGlobal('fetch', () => { ambientCalls++; throw new Error('F3_I_UNEXPECTED_AMBIENT_FETCH'); });
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { localWrites++; throw new Error('F3_I_DURABLE_STORAGE_FORBIDDEN'); },
    removeItem: () => { localWrites++; throw new Error('F3_I_DURABLE_STORAGE_FORBIDDEN'); },
    clear: () => { localWrites++; throw new Error('F3_I_DURABLE_STORAGE_FORBIDDEN'); },
  });
});
afterEach(() => {
  try {
    for (const check of checks) check();
    expect(ambientCalls).toBe(0);
    expect(localWrites).toBe(0);
    expect(secretLogs).toBe(0);
  } finally { vi.unstubAllGlobals(); }
});

// Browser-like exception timing: acquisition, read and writes can fail independently.
// No schema validation, hydration or attempt transition is implemented by this port.
function memory(initial: string | null = JSON.stringify(wire())) {
  const values = new Map<string, string>();
  if (initial !== null) values.set(SESSION_KEY, initial);
  const events: string[] = [];
  const writes: string[] = [];
  let fault: 'none' | 'access' | 'read' | 'quota' | 'write' = 'none';
  let removes = 0;
  let failures = 0;
  const port = {
    getItem(key: string): string | null {
      events.push('read');
      if (fault === 'read' || fault === 'access') { failures++; throw new Error('private-storage-diagnostic'); }
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      events.push('write-attempt');
      if (fault === 'quota' || fault === 'write' || fault === 'access') {
        failures++;
        const error = new Error('private-storage-diagnostic');
        error.name = fault === 'quota' ? 'QuotaExceededError' : 'SecurityError';
        throw error;
      }
      values.set(key, value); writes.push(value); events.push('write-committed');
    },
    removeItem(key: string): void { removes++; values.delete(key); },
  };
  const getStorage = () => {
    if (fault === 'access') { failures++; throw new Error('private-storage-diagnostic'); }
    return port;
  };
  const storage = createSessionStorage({ getStorage });
  checks.push(() => {
    expect(removes).toBe(0);
    expect([...values.keys()].every((key) => key === SESSION_KEY)).toBe(true);
    expect(writes.every((text) => !text.includes(PASSWORD) && !text.includes(TOKEN) &&
      !/"(?:bearer|password|passwordRepresentation|authorization|headers|loginPayload)"\s*:/i.test(text))).toBe(true);
  });
  return { storage, values, events, writes, reopen: () => createSessionStorage({ getStorage }),
    fail: (value: typeof fault) => { fault = value; }, failures: () => failures,
    raw: () => values.get(SESSION_KEY) ?? null };
}
function restore(store: ReturnType<typeof memory>, documentId = 'document-new') {
  return hydrateSession({ storage: store.reopen(), sessionId: 'session-i', documentId });
}
function ready(store: ReturnType<typeof memory>, documentId = 'document-new') {
  const result = restore(store, documentId);
  expect(result.kind).toBe('ready');
  if (result.kind !== 'ready') throw new Error('F3_I_EXPECTED_HYDRATED_SESSION');
  return result;
}
function stored(store: ReturnType<typeof memory>) {
  const raw = store.raw();
  expect(raw === null).toBe(false);
  if (raw === null) throw new Error('F3_I_EXPECTED_DURABLE_ENVELOPE');
  return domain(raw);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const SUCCESS = '{"id":9223372036854775806,"accountId":9223372036854775807,' +
  '"createdAt":"2026-11-05T12:00:00Z","status":"WAITING_PAYMENT","items":[' +
  '{"productId":9007199254740993,"quantity":2,"unitPrice":"12.00","subtotal":"24.00"},' +
  '{"productId":9007199254740992,"quantity":3,"unitPrice":"7.50","subtotal":"22.50"}],"total":"46.50"}';

// All HTTP goes through the existing real HttpClient/exact/products adapters.
// No actual socket, timer, backend, browser context or production coordinator stub.
function controlled(context: string, store: ReturnType<typeof memory>) {
  const requests: string[] = [];
  const posted = deferred<void>();
  const answer = deferred<{ status: number; body: string }>();
  let unexpected = 0;
  let orderPosts = 0;
  let logins = 0;
  let gets = 0;
  let nativeJson = 0;
  let preflightFails = false;
  type Boundary = { raw: string | null; writes: readonly string[]; events: readonly string[] };
  let inspectPost = (_boundary: Boundary) => {};
  let unsafe = 0;
  const fetch: FetchPort = async (url, init) => {
    const target = new URL(url);
    const headers = new Headers(init.headers);
    requests.push(String(init.method) + ' ' + target.pathname);
    if (target.origin !== ORIGIN || target.search !== '' || target.hash !== '' ||
      url.includes(PASSWORD) || url.includes(TOKEN) || init.credentials !== 'omit' || init.redirect !== 'error' ||
      headers.has('Cookie') || headers.has('Idempotency-Key')) unsafe++;
    let response: { status: number; body: string };
    if (target.pathname === context + '/login' && init.method === 'POST') {
      logins++;
      // Keep only boolean/counter diagnostics; never retain login arguments.
      if (headers.has('Authorization') || init.body !== JSON.stringify({ name: 'Conta A', password: PASSWORD })) unsafe++;
      response = { status: 200, body: JSON.stringify({ accessToken: TOKEN, tokenType: 'Bearer' }) };
    } else if (init.method === 'GET' && [context + '/products/' + PRODUCT, context + '/products/' + OTHER].includes(target.pathname)) {
      gets++;
      if (headers.has('Authorization') || init.body !== undefined) unsafe++;
      const first = target.pathname.endsWith('/' + PRODUCT);
      response = preflightFails
        ? { status: 500, body: '{"status":500,"error":"Internal Server Error"}' }
        : { status: 200, body: '{"id":' + (first ? PRODUCT : OTHER) + ',"name":"Produto ' + (first ? 'A' : 'B') +
          '","image":"https://images.invalid/product.png","description":"Descrição conhecida.","categories":[],"price":' +
          (first ? '12.00' : '7.50') + '}' };
    } else if (target.pathname === context + '/orders' && init.method === 'POST') {
      orderPosts++; store.events.push('POST');
      if (headers.get('Authorization') !== 'Bearer ' + TOKEN ||
        init.body !== '{"items":[{"productId":9007199254740993,"quantity":2},{"productId":9007199254740992,"quantity":3}]}') unsafe++;
      // Capture before the response. Assert later, outside HttpClient's catch.
      const boundary: Boundary = { raw: store.raw(), writes: [...store.writes], events: [...store.events] };
      checks.push(() => {
        expect(boundary.raw === null).toBe(false);
        if (boundary.raw === null) throw new Error('F3_I_POST_WITHOUT_PRESERVATION');
        const durable = domain(boundary.raw);
        expect(durable.attempts.some((a: { attemptId: string; state: string }) => a.attemptId === 'attempt-new' &&
          ['PREPARED', 'IN_FLIGHT'].includes(a.state))).toBe(true);
        inspectPost(boundary);
      });
      posted.resolve(); response = await answer.promise;
    } else {
      unexpected++; throw new Error('F3_I_UNEXPECTED_REQUEST');
    }
    return { status: response.status, redirected: false,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: async () => response.body,
      json: async () => { nativeJson++; throw new Error('F3_I_NATIVE_JSON_FORBIDDEN'); } };
  };
  const created = createHttpClient({ origin: ORIGIN, context, fetch, codec: exact });
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error('F3_I_HTTP_CONFIGURATION');
  checks.push(() => { expect(unexpected).toBe(0); expect(nativeJson).toBe(0);
    expect(unsafe).toBe(0); expect(orderPosts <= 1).toBe(true); });
  return { http: created.client, products: createProducts(created.client), requests, posted: posted.promise,
    respond: answer.resolve, posts: () => orderPosts, logins: () => logins, gets: () => gets,
    failPreflight: () => { preflightFails = true; }, onPost: (inspect: (boundary: Boundary) => void) => { inspectPost = inspect; } };
}

async function reachedPost(pending: Promise<void>, api: ReturnType<typeof controlled>): Promise<void> {
  // A premature completed confirm fails immediately instead of waiting for a timer.
  expect(await Promise.race([api.posted.then(() => true), pending.then(() => false)])).toBe(true);
}

async function checkout(store: ReturnType<typeof memory>, api: ReturnType<typeof controlled>) {
  const [{ createCheckout }, { createLogin }, { createAuthentication }] = await Promise.all([
    import('../../src/domain/checkout'), import('../../src/api/login'), import('../../src/domain/authentication'),
  ]);
  const authentication = createAuthentication({ login: createLogin(api.http), now: () => NOW });
  const session = ready(store);
  const coordinator = createCheckout({ session, storage: store.storage, http: api.http,
    products: api.products, authentication, newAttemptId: () => 'attempt-new' });
  return { coordinator, authentication };
}

describe.each(contexts)('F3-I same-tab persistence / %s', (_label, context) => {
  it('US3.1 @focus H01 restores lines, quantities, seeded owner and warnings without credentials or POST', () => {
    const store = memory();
    const api = controlled(context, store);
    const first = ready(store, 'document-one');
    const second = ready(store, 'document-two');
    const expected = domain(JSON.stringify(wire()));
    expect(first.envelope.cart).toEqual(expected.cart);
    expect(second.envelope.cart).toEqual(expected.cart);
    expect(first.documentId).toBe('document-one'); expect(second.documentId).toBe('document-two');
    expect(second.authentication).toEqual({ state: 'ANONYMOUS', bearer: null, password: null });
    expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
  });

  it('US3.7 @focus H02 recovery alone leaves preview unchecked and submission unavailable', () => {
    const store = memory();
    const api = controlled(context, store);
    const result = ready(store);
    expect(result.envelope.cart.ownerSub).toBe(OWNER);
    expect(result.envelope.cart.lines[0]!.price.cents).toBe(1000n);
    expect(result.previewState).toBe('UNCHECKED');
    expect(result.canSubmit).toBe(false);
    expect(result.authentication.state).toBe('ANONYMOUS');
    expect(api.requests).toEqual([]);
  });

  it('US3.1 @focus W01 commits a whole revised envelope under exactly one session key', () => {
    const store = memory();
    const original = ready(store).envelope;
    const next = { ...original, revision: original.revision + 1,
      cart: { ...original.cart, revision: original.cart.revision + 1,
        lines: original.cart.lines.map((line: typeof original.cart.lines[number], index: number) => index === 0 ? { ...line, quantity: 4 } : line) } };
    expect(store.storage.write(next).ok).toBe(true);
    expect(store.writes).toHaveLength(1);
    expect(stored(store)).toEqual(next);
    expect(ready(store, 'document-after-write').envelope).toEqual(next);
    expect(store.values.size).toBe(1);
  });

  it('US3.1 @focus W02 rejects invalid domain before any storage write and preserves seeded bytes', () => {
    const store = memory(); const before = store.raw();
    const value = ready(store).envelope;
    const api = controlled(context, store);
    const invalid = { ...value, cart: { ...value.cart,
      lines: value.cart.lines.map((line: typeof value.cart.lines[number], index: number) =>
        index === 0 ? { ...line, quantity: 0 } : line) } };
    const result = store.storage.write(invalid);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('F3_I_EXPECTED_WRITE_REFUSAL');
    neutral(result.message);
    expect(store.failures()).toBe(0);
    expect(store.raw()).toBe(before); expect(store.writes).toEqual([]);
    expect(store.events).not.toContain('write-attempt');
    expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
  });

  it.each(['access', 'read'] as const)
    ('US3.1 @focus F01 blocks inaccessible storage (%s), preserving bytes without empty fallback', (fault) => {
      const store = memory(); const before = store.raw();
      const api = controlled(context, store);
      store.fail(fault);
      const result = restore(store);
      expect(result.kind).toBe('blocked');
      if (result.kind !== 'blocked') throw new Error('F3_I_EXPECTED_RECOVERY_BLOCK');
      neutral(result.message);
      expect(store.raw()).toBe(before); expect(store.writes).toEqual([]);
      expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
    });

  it.each([
    ['malformed', '{'],
    ['unsupported-version', JSON.stringify({ ...wire(), schemaVersion: 2 })],
    ['tampered-line', JSON.stringify({ ...wire(), cart: { ...wire().cart, lines: [wire().cart.lines[0], { productId: '0' }] } })],
    ['tampered-secret', JSON.stringify({ ...wire(), password: PASSWORD })],
  ])('US3.1 @focus F02 blocks %s without salvage, reset or network', (_id, raw) => {
    const store = memory(raw); const api = controlled(context, store);
    const result = restore(store);
    expect(result.kind).toBe('blocked');
    if (result.kind !== 'blocked') throw new Error('F3_I_EXPECTED_INVALID_ENVELOPE_BLOCK');
    neutral(result.message);
    expect(store.raw()).toBe(raw); expect(store.writes).toEqual([]);
    expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
  });

  it.each(['quota', 'write'] as const)
    ('US3.1 @focus F03 refuses failed write (%s) and keeps previous durable cart', (fault) => {
      const store = memory(); const before = store.raw();
      const value = ready(store).envelope;
      store.fail(fault);
      const result = store.storage.write({ ...value, revision: value.revision + 1 });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('F3_I_EXPECTED_WRITE_REFUSAL');
      neutral(result.message);
      expect(store.failures()).toBeGreaterThan(0);
      expect(store.raw()).toBe(before); expect(store.writes).toEqual([]);
      store.fail('none');
      expect(ready(store).envelope).toEqual(value);
    });

  it('US3.1 @focus F04 distinguishes missing key from invalid state without destructive cleanup', () => {
    const store = memory(null);
    expect(store.storage.read()).toEqual({ kind: 'empty' });
    expect(store.raw()).toBeNull(); expect(store.writes).toEqual([]);
  });

  it.each(resumable)
    ('%s @joint6 R01 reloads %s as UNCERTAIN with original snapshot and no automatic calls', (_scenario, state) => {
      const record = attempt(state);
      const store = memory(JSON.stringify({ ...wire(), attempts: [record] }));
      const api = controlled(context, store);
      const result = ready(store);
      expect(result.envelope.attempts).toEqual([{ ...record, state: 'UNCERTAIN', warnings: ['OUTCOME_UNKNOWN'] }]);
      expect(result.documentId).toBe('document-new');
      expect(result.authentication.bearer).toBeNull();
      expect(result.envelope.cart).toEqual(domain(JSON.stringify(wire())).cart);
      expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
      expect(ready(store, 'document-again').envelope.attempts).toEqual(result.envelope.attempts);
      expect(api.posts()).toBe(0);
    });

  it('US3.4 @joint6 R02 retains all uncertain records independently of current cart ownership', () => {
    const old = attempt();
    const second = { ...attempt(), attemptId: 'attempt-other', ownerSub: OTHER,
      cartId: 'cart-discarded', snapshot: { ...attempt().snapshot, ownerSub: OTHER } };
    const store = memory(JSON.stringify({ ...wire(), attempts: [old, second] }));
    const api = controlled(context, store);
    const result = ready(store);
    expect(result.envelope.attempts).toEqual([old, second]);
    expect(result.envelope.cart.ownerSub).toBe(OWNER);
    expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
    // This is the protected envelope, not B's UI projection (US6.10/T047).
  });

  it('US3.4 @joint6 R03 tampered attempt blocks the whole recovery without erasing uncertainty', () => {
    const original = attempt();
    const raw = JSON.stringify({ ...wire(), attempts: [original, { ...attempt(),
      attemptId: 'attempt-tampered', snapshot: { ...attempt().snapshot, ownerSub: OTHER } }] });
    const store = memory(raw); const api = controlled(context, store);
    const result = restore(store);
    expect(result.kind).toBe('blocked');
    if (result.kind !== 'blocked') throw new Error('F3_I_EXPECTED_ATTEMPT_INTEGRITY_BLOCK');
    neutral(result.message);
    expect(store.raw()).toBe(raw); expect(store.writes).toEqual([]);
    expect(api.requests).toEqual([]); expect(api.posts()).toBe(0);
  });

  it('US3.4 @joint6 R04 login and reconstruction preserve uncertainty without resending or querying orders', async () => {
    const original = attempt();
    const store = memory(JSON.stringify({ ...wire(), attempts: [original] }));
    const api = controlled(context, store);
    const first = await checkout(store, api);
    await first.authentication.login({ name: 'Conta A', password: PASSWORD });
    expect(first.coordinator.snapshot().envelope.attempts).toEqual([original]);
    expect(api.posts()).toBe(0); expect(api.gets()).toBe(0);
    const second = await checkout(store, api);
    expect(second.coordinator.snapshot().envelope.attempts).toEqual([original]);
    expect(api.requests).toEqual(['POST ' + context + '/login']);
    expect(api.posts()).toBe(0);
  });

  it('US3.7 @joint6 P01 requires login and current preflight after recovery; neither event resends', async () => {
    const store = memory(); const api = controlled(context, store);
    const { coordinator, authentication } = await checkout(store, api);
    const before = intention(coordinator.snapshot().envelope.cart);
    await coordinator.confirm();
    expect(api.posts()).toBe(0); expect(api.logins()).toBe(0); expect(api.gets()).toBe(0);
    expect(intention(coordinator.snapshot().envelope.cart)).toEqual(before);
    await authentication.login({ name: 'Conta A', password: PASSWORD });
    expect(api.logins()).toBe(1); expect(api.posts()).toBe(0);
    expect(api.gets()).toBe(0);
    api.respond({ status: 201, body: SUCCESS });
    await coordinator.confirm();
    expect(api.gets()).toBe(2); expect(api.posts()).toBe(1);
    expect(api.requests).toHaveLength(4);
    expect(api.requests[0]).toBe('POST ' + context + '/login');
    expect(api.requests.slice(1, 3)).toEqual(expect.arrayContaining([
      'GET ' + context + '/products/' + PRODUCT, 'GET ' + context + '/products/' + OTHER,
    ]));
    expect(api.requests[3]).toBe('POST ' + context + '/orders');
    const result = coordinator.snapshot();
    expect(result.knownResult).toMatchObject({ kind: 'CONFIRMED', order: { total: '46.50', accountId: OWNER } });
    expect(result.envelope.cart.lines).toEqual([]);
  });

  it('US3.7 @joint6 P02 failed current preflight preserves recovered intention and sends no order', async () => {
    const store = memory(); const api = controlled(context, store);
    const { coordinator, authentication } = await checkout(store, api);
    await authentication.login({ name: 'Conta A', password: PASSWORD });
    const before = intention(coordinator.snapshot().envelope.cart);
    api.failPreflight(); await coordinator.confirm();
    expect(api.gets()).toBe(2); expect(api.posts()).toBe(0);
    expect(intention(coordinator.snapshot().envelope.cart)).toEqual(before);
    expect(coordinator.snapshot().envelope.cart.ownerSub).toBe(OWNER);
    expect(coordinator.snapshot().knownResult).toBeNull();
    neutral(coordinator.snapshot().notice);
  });

  it('US3.5 @joint6 P03 durably writes PREPARED snapshot before POST and survives reload while response waits', async () => {
    const store = memory(); const api = controlled(context, store);
    const { coordinator, authentication } = await checkout(store, api);
    await authentication.login({ name: 'Conta A', password: PASSWORD });
    api.onPost((boundary) => {
      expect(boundary.writes.some((text) => {
        const value = domain(text);
        return value.attempts.some((a: { attemptId: string; state: string }) => a.attemptId === 'attempt-new' && a.state === 'PREPARED');
      })).toBe(true);
      expect(boundary.events.indexOf('write-committed')).toBeGreaterThanOrEqual(0);
      expect(boundary.events.indexOf('write-committed')).toBeLessThan(boundary.events.indexOf('POST'));
      if (boundary.raw === null) throw new Error('F3_I_EXPECTED_POST_BOUNDARY');
      const original = domain(boundary.raw).attempts.find((a: { attemptId: string }) => a.attemptId === 'attempt-new');
      expect(original).toMatchObject({ ownerSub: OWNER, cartId: 'cart-i', cartRevision: 3, documentId: 'document-new',
        snapshot: { ownerSub: OWNER, items: [
          { productId: PRODUCT, quantity: 2, name: 'Produto A', unitPrice: '12.00' },
          { productId: OTHER, quantity: 3, name: 'Produto B', unitPrice: '7.50' },
        ] } });
    });
    const pending = coordinator.confirm();
    try {
      await reachedPost(pending, api);
      const recovered = ready(store, 'document-reloaded');
      expect(recovered.envelope.attempts.find((a: { attemptId: string }) => a.attemptId === 'attempt-new'))
        .toMatchObject({ state: 'UNCERTAIN', ownerSub: OWNER, warnings: ['OUTCOME_UNKNOWN'] });
      expect(recovered.envelope.cart.lines.map((line: { quantity: number }) => line.quantity)).toEqual([2, 3]);
      expect(api.posts()).toBe(1); // Reload caused zero additional POST.
    } finally { api.respond({ status: 500, body: '{"status":500,"error":"Internal Server Error"}' }); await pending; }
    expect(api.posts()).toBe(1);
  });

  it.each(['access', 'quota', 'write'] as const)
    ('US3.5 @joint6 P04 preservation failure (%s) blocks POST and keeps earlier uncertainty', async (fault) => {
      const previous = attempt();
      const raw = JSON.stringify({ ...wire(), attempts: [previous] });
      const store = memory(raw); const api = controlled(context, store);
      const { coordinator, authentication } = await checkout(store, api);
      await authentication.login({ name: 'Conta A', password: PASSWORD });
      const beforeFailure = store.raw();
      const beforeFailures = store.failures();
      store.fail(fault); await coordinator.confirm({ acknowledgeDuplicateRisk: true });
      expect(store.failures()).toBeGreaterThan(beforeFailures);
      expect(api.posts()).toBe(0);
      expect(coordinator.snapshot().blocked).toBe(true); neutral(coordinator.snapshot().notice);
      expect(store.raw()).toBe(beforeFailure);
      expect(coordinator.snapshot().envelope.attempts).toContainEqual(previous);
      store.fail('none');
      expect(ready(store, 'document-recovered').envelope.attempts).toContainEqual(previous);
      expect(api.posts()).toBe(0);
    });

  it.each(['CONFIRMED', 'REJECTED'] as const)
    ('US3.5 @joint6 P05 failed persistence after known %s blocks new actions; reload remains conservative', async (outcome) => {
      const store = memory(); const api = controlled(context, store);
      const { coordinator, authentication } = await checkout(store, api);
      await authentication.login({ name: 'Conta A', password: PASSWORD });
      const pending = coordinator.confirm();
      let beforeResult: string | null = null;
      try {
        await reachedPost(pending, api);
        beforeResult = store.raw(); store.fail('quota');
      } finally {
        api.respond(outcome === 'CONFIRMED' ? { status: 201, body: SUCCESS } : {
          status: 422, body: JSON.stringify({ status: 422, error: 'Unprocessable Entity',
            message: 'Product price is not valid for order', path: context + '/orders' }),
        });
        await pending;
      }
      const result = coordinator.snapshot();
      expect(result.knownResult).toBeNull();
      expect(result.blocked).toBe(true); neutral(result.notice);
      expect(store.failures()).toBeGreaterThan(0);
      expect(store.raw()).toBe(beforeResult);
      await coordinator.confirm(); expect(api.posts()).toBe(1);
      store.fail('none');
      const recovered = ready(store, 'document-after-result-failure');
      expect(recovered.envelope.attempts.find((a: { attemptId: string }) => a.attemptId === 'attempt-new'))
        .toMatchObject({ state: 'UNCERTAIN', ownerSub: OWNER, warnings: ['OUTCOME_UNKNOWN'] });
      expect(api.posts()).toBe(1);
    });

  it('US3.4 @joint6 P06 failed uncertainty persistence cannot silently evict a prior record for quota', async () => {
    const previous = attempt();
    const store = memory(JSON.stringify({ ...wire(), attempts: [previous] }));
    const api = controlled(context, store);
    const { coordinator, authentication } = await checkout(store, api);
    await authentication.login({ name: 'Conta A', password: PASSWORD });
    // Represents a separate deliberate acceptance of the duplicate-order warning.
    const pending = coordinator.confirm({ acknowledgeDuplicateRisk: true });
    let beforeResult: string | null = null;
    try { await reachedPost(pending, api); beforeResult = store.raw(); store.fail('quota'); }
    finally { api.respond({ status: 500, body: '{"status":500,"error":"Internal Server Error"}' }); await pending; }
    expect(coordinator.snapshot().blocked).toBe(true); neutral(coordinator.snapshot().notice);
    expect(store.failures()).toBeGreaterThan(0);
    expect(coordinator.snapshot().envelope.attempts).toContainEqual(previous);
    expect(store.raw()).toBe(beforeResult);
    store.fail('none');
    const recovered = ready(store, 'document-final').envelope;
    expect(recovered.attempts).toContainEqual(previous);
    expect(recovered.attempts.find((a: { attemptId: string }) => a.attemptId === 'attempt-new'))
      .toMatchObject({ state: 'UNCERTAIN', ownerSub: OWNER });
    expect(api.posts()).toBe(1);
  });
});
