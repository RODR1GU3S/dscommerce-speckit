/**
 * T006 authorship only. F0 discovery/diagnosis is T007; implementation is T009.
 * Sources: Feature 010 api-consumption.md, research R3 and received vite.config.ts.
 * Fixtures model ports, not a reference HTTP implementation or live proxy/server.
 */
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProxyOptions, UserConfig } from 'vite';
import { createHttpClient } from '../../src/api/http';
import type { FetchPort, HttpClient, HttpFailureReason, HttpOptions, HttpRequest, HttpResult } from '../../src/api/http';
import type { ExactResult } from '../../src/domain/exact';

const environment = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock('vite', async (importOriginal) => {
  const original = await importOriginal<typeof import('vite')>();
  // Avoid reading the user's process environment or dotenv files in config tests.
  return { ...original, loadEnv: () => ({ ...environment.current }) };
});
import viteConfig from '../../vite.config';

beforeEach(() => { environment.current = {}; });
afterEach(() => { vi.useRealTimers(); });

const ORIGIN = 'http://127.0.0.1:5173';
const JSON_TEXT = '{"id":9007199254740993,"price":0.29}';
const POST_TEXT = '{"items":[{"productId":9223372036854775807,"quantity":2}]}';
const contexts = [['root', ''], ['api', '/api']] as const;

interface FixtureOptions {
  readonly urls: readonly string[];
  readonly method?: 'GET' | 'POST';
  readonly body?: string;
  readonly token?: string;
  readonly signal?: AbortSignal;
  readonly status?: number;
  readonly contentType?: string;
  readonly text?: string;
  readonly value?: unknown;
  readonly codecRejects?: boolean;
  readonly networkFails?: boolean;
  readonly bodyFails?: boolean;
  readonly redirected?: boolean;
}

function fixture(options: FixtureOptions) {
  const counters = { fetch: 0, text: 0, json: 0, codec: 0 };
  const observations: {
    urlMatches: boolean; methodMatches: boolean; credentialsOmitted: boolean;
    redirectIsError: boolean; hasAuthorization: boolean; authorizationMatches: boolean;
    bodyMatches: boolean; acceptsJson: boolean; sendsJson: boolean;
    noCookie: boolean; noIdempotencyKey: boolean; signalMatches: boolean;
  }[] = [];
  const decoded = options.value ?? { id: { neutralLexeme: '9007199254740993' } };
  const privateMarker = randomUUID(); // Never print, persist or assert against raw error operands.
  let codecTextMatches = false;
  const fetch: FetchPort = async (url, init) => {
    counters.fetch++;
    let headers: Headers;
    try { headers = new Headers(init.headers); } catch { throw new Error('F0_FIXTURE_HEADERS_INVALID'); }
    observations.push({
      urlMatches: options.urls.includes(url),
      methodMatches: (init.method ?? 'GET') === (options.method ?? 'GET'),
      credentialsOmitted: init.credentials === 'omit',
      redirectIsError: init.redirect === 'error',
      hasAuthorization: headers.has('Authorization'),
      authorizationMatches: options.token === undefined
        ? !headers.has('Authorization') : headers.get('Authorization') === 'Bearer ' + options.token,
      bodyMatches: init.body === options.body,
      acceptsJson: headers.get('Accept') === 'application/json',
      sendsJson: headers.get('Content-Type')?.startsWith('application/json') ?? false,
      noCookie: !headers.has('Cookie'),
      noIdempotencyKey: !headers.has('Idempotency-Key'),
      signalMatches: (init.signal ?? undefined) === options.signal,
    });
    if (options.networkFails) throw new Error(privateMarker);
    return {
      status: options.status ?? 200,
      redirected: options.redirected ?? false,
      headers: new Headers({ 'Content-Type': options.contentType ?? 'application/json; charset=utf-8' }),
      async text() {
        counters.text++;
        if (options.bodyFails) throw new Error(privateMarker);
        return options.text ?? JSON_TEXT;
      },
      async json(): Promise<unknown> {
        counters.json++;
        throw new Error('F0_FORBIDDEN_NATIVE_JSON_READ');
      },
    };
  };
  const codec = {
    parseJson(source: string): ExactResult<unknown> {
      counters.codec++;
      codecTextMatches = source === (options.text ?? JSON_TEXT);
      // Fixed transport fixture response; no parser, duplicate-key or numeric algorithm here.
      return options.codecRejects ? { ok: false } : { ok: true, value: decoded };
    },
  };
  return { fetch, codec, counters, observations, decoded, codecTextMatches: () => codecTextMatches };
}

function readyClient(options: HttpOptions): HttpClient {
  const created = createHttpClient(options);
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error('F0_HTTP_CLIENT_UNAVAILABLE');
  return created.client;
}

async function request(client: HttpClient, specification: HttpRequest): Promise<HttpResult> {
  try { return await client.request(specification); }
  catch (error) {
    if (error instanceof Error && error.message === 'F0_HTTP_CONTRACT_PENDING_T009') throw error;
    // A propagated exception could contain a credential; publish no original message/cause.
    throw new Error('F0_HTTP_OPERATION_THROWN');
  }
}

function jsonResult(result: HttpResult, status: number, path: string, value: unknown): void {
  expect(result.kind === 'json').toBe(true);
  expect(result.status === status).toBe(true);
  expect(result.path === path).toBe(true);
  expect(result.kind === 'json' && result.value === value).toBe(true);
}

function failure(result: HttpResult, reason: HttpFailureReason, status: number | null, path: string | null): void {
  expect(result.kind === 'failure').toBe(true);
  expect(result.kind === 'failure' && result.reason === reason).toBe(true);
  expect(result.status === status && result.path === path).toBe(true);
  expect(Object.keys(result).sort().join(',') === 'kind,path,reason,status').toBe(true);
}

describe.each(contexts)('F0-I HTTP %s context', (_label, context) => {
  it('U01 encodes raw query once and preserves spaces for the backend', async () => {
    const base = ORIGIN + context + '/products?name=';
    const f = fixture({ urls: [
      base + '+Caf%C3%A9+%25_%2B+&page=1&size=2',
      base + '%20Caf%C3%A9%20%25_%2B%20&page=1&size=2',
    ] });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    const result = await request(client, { method: 'GET', path: '/products', query: [['name', ' Café %_+ '], ['page', '1'], ['size', '2']] });
    jsonResult(result, 200, context + '/products', f.decoded);
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.methodMatches)).toBe(true);
  });

  it('U02 treats already percent-shaped input as literal user text', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/products?name=Caf%25C3%25A9'] });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'GET', path: '/products', query: [['name', 'Caf%C3%A9']] });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches)).toBe(true);
  });

  it('U03 preserves the exact Long detail path and context exactly once', async () => {
    const path = '/products/9223372036854775807';
    const f = fixture({ urls: [ORIGIN + context + path] });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'GET', path });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches)).toBe(true);
  });

  it('H01 omits credentials and public Authorization even with a memory token available', async () => {
    const token = randomUUID();
    const f = fixture({ urls: [ORIGIN + context + '/products'] });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'GET', path: '/products', accessToken: token });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.credentialsOmitted && item.redirectIsError && item.noCookie && item.acceptsJson && !item.hasAuthorization)).toBe(true);
  });

  it('H02 attaches a memory token only to an existing protected order route', async () => {
    const token = randomUUID();
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, token, status: 201 });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'POST', path: '/orders', body: POST_TEXT, accessToken: token });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.authorizationMatches && item.credentialsOmitted && item.redirectIsError && item.bodyMatches && item.sendsJson && item.noIdempotencyKey)).toBe(true);
  });

  it('H03 never follows an image URL returned as catalogue data', async () => {
    const value = { image: 'https://images.invalid/neutral.png' };
    const f = fixture({ urls: [ORIGIN + context + '/products'], value });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'GET', path: '/products', accessToken: randomUUID() });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && !item.hasAuthorization)).toBe(true);
  });

  it('H04 treats login as public transport without forwarding a prior token or posting orders', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/login'], method: 'POST', body: '{}' });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    await request(client, { method: 'POST', path: '/login', body: '{}', accessToken: randomUUID() });
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.bodyMatches && item.credentialsOmitted && item.redirectIsError && !item.hasAuthorization)).toBe(true);
  });

  it('C01 reads text once and delegates the untouched payload to the injected lossless codec', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/products'] });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    const result = await request(client, { method: 'GET', path: '/products' });
    jsonResult(result, 200, context + '/products', f.decoded);
    expect(f.counters).toEqual({ fetch: 1, text: 1, json: 0, codec: 1 });
    expect(f.codecTextMatches()).toBe(true);
  });

  it('C02 refuses HTML rather than treating a fallback page as API JSON', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/products'], contentType: 'text/html', text: '<html>neutral</html>' });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'GET', path: '/products' }), 'invalid-response', 200, context + '/products');
    expect(f.counters.fetch).toBe(1);
    expect(f.counters.codec).toBe(0);
    expect(f.counters.json).toBe(0);
  });

  it('C03 propagates codec refusal without substituting an empty successful value', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/products'], text: '{"id":', codecRejects: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'GET', path: '/products' }), 'invalid-response', 200, context + '/products');
    expect(f.counters).toEqual({ fetch: 1, text: 1, json: 0, codec: 1 });
  });

  it('C04 sanitizes a body-read exception and never invokes native JSON parsing', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/products'], bodyFails: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'GET', path: '/products' }), 'invalid-response', 200, context + '/products');
    expect(f.counters).toEqual({ fetch: 1, text: 1, json: 0, codec: 0 });
  });

  it.each([400, 401, 403, 404, 422, 500])('E01 HTTP %i retains the external path without classifying the order outcome', async (status) => {
    const value = { status, error: 'Neutral error', message: 'Neutral message.', path: context + '/orders' };
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, status, value });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    jsonResult(await request(client, { method: 'POST', path: '/orders', body: POST_TEXT }), status, context + '/orders', value);
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.bodyMatches && item.noIdempotencyKey)).toBe(true);
  });

  it('E02 does not repair a mismatching server error path into a trusted refusal', async () => {
    const value = { status: 422, error: 'Neutral error', message: 'Neutral message.', path: context === '' ? '/api/orders' : '/orders' };
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', status: 422, value });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    jsonResult(await request(client, { method: 'POST', path: '/orders' }), 422, context + '/orders', value);
    expect(value.path === (context === '' ? '/api/orders' : '/orders')).toBe(true);
    // Later order-result validation must compare body.path with this external request path.
  });

  it('N01 rejects a network failure without another call, destination or payload', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, networkFails: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'POST', path: '/orders', body: POST_TEXT }), 'transport', null, context + '/orders');
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.bodyMatches && item.redirectIsError && item.noIdempotencyKey)).toBe(true);
  });

  it('N02 propagates the signal and treats interruption conservatively without retry', async () => {
    const controller = new AbortController();
    controller.abort();
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', signal: controller.signal, networkFails: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'POST', path: '/orders', signal: controller.signal }), 'transport', null, context + '/orders');
    expect(f.counters.fetch <= 1).toBe(true);
    expect(f.observations.every((item) => item.signalMatches && item.redirectIsError)).toBe(true);
  });

  it.each([301, 302, 307, 308])('N03 HTTP %i does not follow a redirect or fall back to another context', async (status) => {
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, status });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'POST', path: '/orders', body: POST_TEXT }), 'invalid-response', status, context + '/orders');
    expect(f.counters.fetch).toBe(1);
    expect(f.observations.every((item) => item.urlMatches && item.bodyMatches && item.redirectIsError)).toBe(true);
  });

  it('N04 refuses an unexpectedly followed redirect even with JSON status 200', async () => {
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', redirected: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'POST', path: '/orders' }), 'invalid-response', 200, context + '/orders');
    expect(f.counters.fetch).toBe(1);
  });

  it.each([
    ['N06', 502, 'text/html', false, false],
    ['N07', 201, 'application/json', true, false],
    ['N08', 201, 'application/json', false, true],
  ] as const)('%s never retries a POST after an unusable gateway/body/codec response', async (_id, status, contentType, codecRejects, bodyFails) => {
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, status, contentType, codecRejects, bodyFails });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'POST', path: '/orders', body: POST_TEXT }), 'invalid-response', status, context + '/orders');
    expect(f.counters.fetch).toBe(1);
    expect(f.counters.json).toBe(0);
    expect(f.observations.every((item) => item.urlMatches && item.bodyMatches && item.noIdempotencyKey)).toBe(true);
  });

  it('N05 schedules no automatic retry after a possible POST', async () => {
    vi.useFakeTimers();
    const f = fixture({ urls: [ORIGIN + context + '/orders'], method: 'POST', body: POST_TEXT, networkFails: true });
    const client = readyClient({ origin: ORIGIN, context, fetch: f.fetch, codec: f.codec });
    let returned: HttpResult | undefined;
    let threw = false;
    const completion = request(client, { method: 'POST', path: '/orders', body: POST_TEXT })
      .then((value) => { returned = value; }, () => { threw = true; });
    await vi.advanceTimersByTimeAsync(120000);
    expect(f.counters.fetch).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(threw).toBe(false);
    expect(returned !== undefined).toBe(true);
    if (returned === undefined) throw new Error('F0_HTTP_RESULT_UNAVAILABLE');
    failure(returned, 'transport', null, context + '/orders');
    await completion;
  });
});

describe('F0-I trusted destination and context validation', () => {
  it.each([
    ['V01', 'https://untrusted.invalid', ''],
    ['V02', ORIGIN + '/api', ''],
    ['V03', ORIGIN + '?query=1', ''],
    ['V04', ORIGIN + '#fragment', ''],
    ['V05', ORIGIN, '/api/'],
    ['V06', ORIGIN, '/v2'],
  ] as const)('%s stops invalid configuration before any fetch', async (_id, origin, context) => {
    const f = fixture({ urls: [] });
    const created = createHttpClient({ origin, context, fetch: f.fetch, codec: f.codec });
    expect(created.ok).toBe(false);
    expect(!created.ok && created.reason === 'configuration').toBe(true);
    expect(f.counters.fetch).toBe(0);
  });

  it.each([
    ['V07', 'https://images.invalid/neutral.png'],
    ['V08', '//untrusted.invalid/products'],
    ['V09', '/admin'], ['V10', '/cart'], ['V11', '/me'],
    ['V12', '/products/1/extra'], ['V13', '/products/../orders'],
    ['V14', '/api/products'], ['V15', '/products?name=raw'],
  ] as const)('%s prevents route bypass and credential forwarding before fetch', async (_id, path) => {
    const f = fixture({ urls: [] });
    const client = readyClient({ origin: ORIGIN, context: '', fetch: f.fetch, codec: f.codec });
    failure(await request(client, { method: 'GET', path, accessToken: randomUUID() }), 'configuration', null, null);
    expect(f.counters.fetch).toBe(0);
  });
});

async function configuration(context: string): Promise<UserConfig> {
  environment.current = { VITE_API_CONTEXT: context, API_PROXY_TARGET: 'http://127.0.0.1:8080' };
  if (typeof viteConfig !== 'function') throw new Error('F0_VITE_CONFIG_SHAPE');
  return await viteConfig({ command: 'serve', mode: 'test' });
}

function proxyOptions(config: UserConfig, stage: 'server' | 'preview'): { route: RegExp; options: ProxyOptions } {
  const entries = Object.entries(config[stage]?.proxy ?? {});
  expect(entries.length).toBe(1);
  const entry = entries[0];
  if (!entry || typeof entry[1] === 'string') throw new Error('F0_PROXY_CONFIG_SHAPE');
  return { route: new RegExp(entry[0]), options: entry[1] };
}

describe.each(['server', 'preview'] as const)('F0-I %s proxy configuration', (stage) => {
  it.each(contexts)('P01 %s keeps context, target origin and assets independent', async (_label, context) => {
    const config = await configuration(context);
    const { route, options } = proxyOptions(config, stage);
    expect(config.base).toBe('/');
    expect(config.appType).toBe('mpa');
    expect(config[stage]?.host).toBe('127.0.0.1');
    expect(config[stage]?.port).toBe(5173);
    expect(config[stage]?.strictPort).toBe(true);
    expect(config[stage]?.cors).toBe(false);
    expect(options.target).toBe('http://127.0.0.1:8080');
    expect(options.rewrite === undefined).toBe(true);
    expect(options.followRedirects).toBe(false);
    for (const path of ['/products', '/products/9223372036854775807', '/login', '/orders', '/orders/1', '/products?name=Caf%C3%A9%20%25_&page=1&size=2']) {
      expect(route.test(context + path)).toBe(true);
    }
    for (const path of ['/admin', '/cart', '/me', '/refresh', '/products-extra', '/products/1/extra', '/login/extra', '/orders/1/extra', '/neutral.png']) {
      expect(route.test(context + path)).toBe(false);
    }
    expect(route.test(context === '' ? '/api/products' : '/products')).toBe(false);
  });

  it.each(contexts)('P02 %s emits a JSON proxy failure with the external path, not HTML', async (_label, context) => {
    const { options } = proxyOptions(await configuration(context), stage);
    type ErrorHandler = (error: Error, req: { url: string }, res: unknown) => void;
    const captured: { handler?: ErrorHandler } = {};
    const fakeProxy = { on(event: string, callback: ErrorHandler) { if (event === 'error') captured.handler = callback; } };
    const counters = { writeHead: 0, end: 0 };
    let status = 0;
    let jsonHeader = false;
    let body = '';
    const response = {
      headersSent: false,
      writeHead(code: number, headers: Record<string, string>) {
        counters.writeHead++;
        status = code;
        jsonHeader = headers['Content-Type'] === 'application/json; charset=utf-8';
      },
      end(value: string) { counters.end++; body = value; },
    };
    if (!options.configure) throw new Error('F0_PROXY_HANDLER_UNAVAILABLE');
    options.configure(fakeProxy as unknown as Parameters<NonNullable<ProxyOptions['configure']>>[0], options);
    const handler = captured.handler;
    if (!handler) throw new Error('F0_PROXY_HANDLER_UNAVAILABLE');
    handler(new Error('neutral transport failure'), { url: context + '/orders?neutral=1' }, response);
    expect(counters).toEqual({ writeHead: 1, end: 1 });
    expect(status).toBe(502);
    expect(jsonHeader).toBe(true);
    expect(JSON.parse(body)).toEqual({ status: 502, error: 'Bad Gateway', message: 'Backend indisponível.', path: context + '/orders' });
    response.headersSent = true;
    handler(new Error('neutral repeated event'), { url: context + '/orders' }, response);
    expect(counters).toEqual({ writeHead: 1, end: 1 });
  });
});

describe('F0-I proxy configuration refusal', () => {
  it.each(['/api/', '/v2'])('P03 refuses invalid context %s before starting a server', (context) => {
    environment.current = { VITE_API_CONTEXT: context };
    if (typeof viteConfig !== 'function') throw new Error('F0_VITE_CONFIG_SHAPE');
    expect(() => viteConfig({ command: 'serve', mode: 'test' })).toThrow('VITE_API_CONTEXT deve ser vazio ou /api.');
  });

  it.each([
    ['P04', 'https://untrusted.invalid'],
    ['P05', 'http://127.0.0.1:8080/api'],
    ['P06', 'http://127.0.0.1:8080?neutral=1'],
  ] as const)('%s refuses a target that is not a loopback origin', (_id, target) => {
    environment.current = { VITE_API_CONTEXT: '', API_PROXY_TARGET: target };
    if (typeof viteConfig !== 'function') throw new Error('F0_VITE_CONFIG_SHAPE');
    expect(() => viteConfig({ command: 'serve', mode: 'test' })).toThrow(/API_PROXY_TARGET/);
  });
});
