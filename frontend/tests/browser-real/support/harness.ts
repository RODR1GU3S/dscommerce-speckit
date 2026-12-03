import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import type { ClientRequest, IncomingMessage, Server, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { clearTimeout, setTimeout } from 'node:timers';
import { test as base, expect, request } from '@playwright/test';
import type { BrowserContext, Locator, Page, Request, Route } from '@playwright/test';
import { parse } from 'lossless-json';
import type { OrderAttempt } from '../../../src/session/envelope';

export const FILTER = 'Fône  Azul %_';
export const ACCOUNTS = {
  A: 'consumer010-a',
  B: 'consumer010-b',
  ADMIN_ONLY: 'consumer010-admin',
  NO_ROLES: 'consumer010-no-roles',
} as const;
type Account = keyof typeof ACCOUNTS;
export type PasswordVariant = 'plain' | 'literal' | 'nul-first' | 'nul-middle' | 'nul-last' | 'escaped';
type Identities = Record<Account | 'first' | 'second' | 'legacy' | 'large', string> & { filter: string[] };
type Receipt = { requestId: string; beforeVerification: boolean; exact: boolean };
export type OrderLine = {
  orderId: string; buyerId: string; createdAt: string; status: string;
  position: number | null; productId: string | null; quantity: number | null; unitPrice: string | null;
};
type WireRequest = { method: string; url: URL; authorized: Promise<boolean>; orderBody: string | null };
type ProxyScenario = 'tab-close' | 'late-response';
type ProxyExchange = { id: number; downstream: ServerResponse; upstream: ClientRequest; reply?: IncomingMessage };
type ProxyGate = { received: ReturnType<typeof deferred<number>>; exchange?: ProxyExchange };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const accounts = Object.keys(ACCOUNTS) as Account[];
const className = 'com.devsuperior.dscommerce.config.ConsumerJourneySupportTest';
const baseTimeout = 12_000;

function password(seed: string, variant: PasswordVariant): string {
  switch (variant) {
    case 'plain': return seed;
    case 'literal': return ' ' + seed + '\\u0000 ';
    case 'nul-first': return '\0' + seed;
    case 'nul-middle': return seed + '\0Z';
    case 'nul-last': return seed + '\0';
    case 'escaped': return ' ' + seed + '\r\nç😀"\\u0000 ';
  }
}

function asciiRepresentation(value: string): string {
  return JSON.stringify(value).replace(/[^\x00-\x7f]/g,
    unit => '\\u' + unit.charCodeAt(0).toString(16).padStart(4, '0'));
}

function backendOrigin() {
  const origin = new URL(process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8080');
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' ||
      origin.href !== origin.origin + '/' || !origin.port) {
    throw new Error('Configuração local do backend R ausente ou inválida.');
  }
  return origin;
}

async function launch(ttl: string, variant: PasswordVariant, origin: URL) {
  const context = process.env.CONSUMER_API_CONTEXT ?? '';
  const classpath = process.env.CONSUMER010_TEST_CLASSPATH;
  if ((context !== '' && context !== '/api') || !classpath) {
    throw new Error('Configuração local do backend R ausente ou inválida.');
  }
  const seeds = Object.fromEntries(accounts.map(account => [account, randomBytes(12).toString('hex')])) as Record<Account, string>;
  const childEnv: NodeJS.ProcessEnv = { ...process.env, JWT_SECRET_BASE64: randomBytes(32).toString('base64') };
  for (const account of accounts) childEnv['CONSUMER010_PASSWORD_' + account] = seeds[account];
  for (const key of ['DEBUG', 'JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'SPRING_PROFILES_ACTIVE']) delete childEnv[key];
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
  const child = spawn(java, ['-cp', classpath, className, context, origin.port, ttl, variant],
    { env: childEnv, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  const stopped = deferred<void>();
  child.once('close', () => stopped.resolve());
  child.on('error', () => stopped.resolve());
  child.stdin.on('error', () => undefined);
  let awaiting = deferred<unknown>();
  lines.on('line', line => {
    if (!line.startsWith('CONSUMER010 ')) return;
    try { awaiting.resolve(JSON.parse(line.slice('CONSUMER010 '.length))); }
    catch { awaiting.resolve(undefined); }
  });
  async function reply<T>(timeout: number): Promise<T> {
    const expired = deferred<undefined>();
    const timer = setTimeout(() => expired.resolve(undefined), timeout);
    try {
      const value = await Promise.race([awaiting.promise, stopped.promise, expired.promise]);
      if (value === undefined) throw new Error('Canal privado do backend R indisponível.');
      return value as T;
    } finally {
      clearTimeout(timer);
    }
  }
  async function stop() {
    child.stdin.end('{"command":"stop"}\n');
    const timer = setTimeout(() => child.kill(), 8_000);
    try { await stopped.promise; }
    finally { clearTimeout(timer); lines.close(); }
  }
  try {
    const ids = await reply<Identities>(60_000);
    if (ids.filter.length !== 5 || ids.A === ids.B) throw new Error('Fixture R indisponível.');
    return {
      ids, origin, context,
      credential: (account: Account) => password(seeds[account], account === 'A' ? variant : 'plain'),
      async command<T>(command: string, data: Record<string, unknown> = {}) {
        awaiting = deferred<unknown>();
        child.stdin.write(JSON.stringify({ command, ...data }) + '\n');
        return reply<T>(baseTimeout);
      },
      stop,
    };
  } catch {
    await stop();
    throw new Error('Backend R não ficou pronto.');
  }
}

type Backend = Awaited<ReturnType<typeof launch>>;
type LoginOptions = { mode?: 'common' | 'ascii'; wrong?: boolean; response?: number; dropBody?: boolean };

async function probeReadiness(backend: Backend) {
  const session = await request.newContext({ timeout: baseTimeout });
  try {
    const armed = await backend.command<{ requestId: string }>('arm', { account: 'A' });
    const login = await session.post(new URL(backend.context + '/login', backend.origin).href, {
      data: { name: ACCOUNTS.A, password: backend.credential('A') },
      maxRedirects: 0,
      maxRetries: 0,
    });
    const receipt = await backend.command<Receipt>('receipt');
    if (login.status() !== 200 || typeof armed.requestId !== 'string' || armed.requestId.length === 0 ||
        receipt.requestId !== armed.requestId || receipt.beforeVerification !== true || receipt.exact !== true) {
      throw new Error('Sondagem de login R sem confirmação de prontidão.');
    }
  } finally {
    await session.dispose();
  }
}

function proxyEvent(scenario: ProxyScenario, phase: string,
    fields: Record<string, string | number | boolean | string[] | null> = {}) {
  const late = scenario === 'late-response';
  if ((late ? process.env.CONSUMER010_US611_EVIDENCE : process.env.CONSUMER010_US36_EVIDENCE) === '1') {
    console.log((late ? 'R_US611 ' : 'R_US36 ') + JSON.stringify({ phase, time: process.hrtime.bigint().toString(), ...fields }));
  }
}

function orderIdFromJson(body: string): string | null {
  const id = (parse(body) as { id?: unknown } | null)?.id;
  const value = String(id);
  return /^[1-9][0-9]*$/.test(value) ? value : null;
}

async function listenLoopback(server: Server, port: number) {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
}

async function closeServer(server: Server) {
  const closed = new Promise<void>(resolve => { server.close(() => resolve()); });
  server.closeAllConnections();
  await closed;
}

// Keep Vite's configured target as the ingress, with the real Java fixture on its own port.
function orderResponseProxy(target: URL, orderPath: string, scenario: ProxyScenario) {
  let origin: URL | undefined;
  let posts = 0;
  let forwards = 0;
  let gates = 0;
  let pending: ProxyGate | undefined;
  const held = new Set<ProxyExchange>();
  const javaOrders = new Map<number, string>();
  const browserRequests: Request[] = [];
  const browserReplies = new Map<Request, Promise<{ status: number; order: string | null }>>();
  let secondWasHeld = false;

  const event = (phase: string, fields?: Parameters<typeof proxyEvent>[2]) => proxyEvent(scenario, phase, fields);

  function deliver(reply: IncomingMessage, downstream: ServerResponse, status: number, id?: number) {
    if (downstream.destroyed) { reply.resume(); return; }
    downstream.once('close', () => reply.resume());
    if (scenario === 'late-response' && status === 201 && id !== undefined) {
      const chunks: Buffer[] = [];
      let bytes = 0;
      reply.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes <= 65536) chunks.push(chunk);
      });
      reply.once('end', () => {
        let order: string | null = null;
        try { if (bytes <= 65536) order = orderIdFromJson(Buffer.concat(chunks).toString('utf8')); }
        catch { /* Leave an uncorrelated response visible in the evidence. */ }
        if (order !== null) javaOrders.set(id, order);
        event('proxy.java-order', { id, order });
      });
    }
    reply.pipe(downstream.writeHead(status, reply.rawHeaders));
  }

  const server = createServer((request, downstream) => {
    const isOrder = request.method === 'POST' && request.url?.split('?')[0] === orderPath;
    const id = isOrder ? ++posts : undefined;
    const hold = isOrder ? pending : undefined;
    if (id !== undefined) {
      pending = undefined;
      event('proxy.ingress', { id });
    }
    if (!origin) {
      downstream.writeHead(502).end();
      return;
    }

    const upstream = httpRequest(origin, { method: request.method, path: request.url, headers: request.headers,
      agent: false }, reply => {
      const status = reply.statusCode ?? 502;
      if (id !== undefined) event('proxy.java-response', { id, status });
      reply.on('error', () => downstream.destroy());
      if (hold?.exchange) {
        hold.exchange.reply = reply;
        reply.pause();
        event('proxy.held', { id: hold.exchange.id, status, headersSent: downstream.headersSent });
        hold.received.resolve(status);
        return;
      }
      deliver(reply, downstream, status, id);
    });
    if (hold && id !== undefined) {
      hold.exchange = { id, downstream, upstream };
      held.add(hold.exchange);
    }
    upstream.on('error', () => {
      if (hold?.exchange) hold.received.resolve(-1);
      else if (downstream.headersSent) downstream.destroy();
      else if (!downstream.destroyed) downstream.writeHead(502).end();
    });
    request.on('error', () => upstream.destroy());
    request.pipe(upstream);
    if (id !== undefined) {
      forwards++;
      event('proxy.forward', { id });
    }
  });

  return {
    async start() {
      await listenLoopback(server, Number(target.port));
      const reservation = createServer();
      try {
        await listenLoopback(reservation, 0);
        origin = new URL(target);
        origin.port = String((reservation.address() as { port: number }).port);
        return origin;
      } finally {
        await closeServer(reservation);
      }
    },
    arm(page: Page, journey: Journey) {
      if (pending) throw new Error('Um gate de pedido ainda aguarda a requisição.');
      const current: ProxyGate = { received: deferred<number>() };
      pending = current;
      const number = ++gates;
      if (scenario === 'late-response' && number === 1) {
        page.on('request', request => {
          if (journey.matches(request, 'POST', '/orders')) {
            browserRequests.push(request);
            event('browser.post', { id: browserRequests.length });
          }
        });
        page.on('response', response => {
          const request = response.request();
          if (!journey.matches(request, 'POST', '/orders')) return;
          const id = browserRequests.indexOf(request) + 1;
          const status = response.status();
          event('browser.response', { id, status });
          browserReplies.set(request, response.text().then(orderIdFromJson).catch(() => null).then(order => {
            event('browser.order', { id, status, order });
            return { status, order };
          }));
        });
      }
      let responses = 0;
      const observe = (response: Awaited<ReturnType<Page['waitForResponse']>>) => {
        if (journey.matches(response.request(), 'POST', '/orders')) responses++;
      };
      if (scenario === 'tab-close') page.on('response', observe);
      event('gate.armed', { gate: number });
      let released: Promise<void> | undefined;
      async function releaseOnce(action: 'release' | 'drop') {
        if (pending === current) pending = undefined;
        const exchange = current.exchange;
        if (scenario === 'tab-close') {
          page.off('response', observe);
          event('gate.close', { pageClosed: page.isClosed(), responses, posts: journey.posts.length });
          if (action !== 'drop') throw new Error('A retenção de US3.6 requer descarte da resposta.');
        }
        if (!exchange) return;
        if (action === 'drop') {
          event('proxy.drop', { id: exchange.id, status: exchange.reply?.statusCode ?? -1,
            headersSent: exchange.downstream.headersSent });
          exchange.upstream.destroy();
          exchange.downstream.destroy();
          held.delete(exchange);
          return;
        }
        const status = await current.received.promise;
        const { reply, downstream, id } = exchange;
        if (!reply || downstream.destroyed) return;
        if (number === 2) {
          const attempts = await savedAttempts(page).catch(() => []);
          const laterState = attempts.length === 2 ? attempts[1]?.state ?? null : null;
          const nextRequest = browserRequests[1];
          const noResponse = nextRequest !== undefined && !browserReplies.has(nextRequest);
          const headersSent = downstream.headersSent;
          secondWasHeld = !headersSent && noResponse && laterState === 'IN_FLIGHT' && status === 201;
          event('gate.before-second-release', { id, headersSent, noResponse, laterState });
        }
        event('proxy.release', { id, status });
        const finished = deferred<void>();
        downstream.once('finish', () => finished.resolve());
        downstream.once('close', () => finished.resolve());
        deliver(reply, downstream, status, id);
        if (!downstream.destroyed) await finished.promise;
        held.delete(exchange);
      }
      return {
        received: current.received.promise,
        release(action: 'release' | 'drop' = 'release') { return released ??= releaseOnce(action); },
      };
    },
    assertPostCount(expected: number) {
      expect(posts, 'POSTs de pedido na entrada do proxy').toBe(expected);
      expect(forwards, 'POSTs de pedido encaminhados ao Java').toBe(expected);
    },
    async verifyLateResponse(journey: Journey, passed: boolean) {
      const rows = await journey.orders().catch(() => null);
      const orders = rows === null ? [] : [...new Set(rows.map(row => row.orderId))];
      event('fixture.before-backend-stop', { posts, forwards, orders, jdbcRead: rows !== null });
      if (!passed) return;
      const received = await Promise.all(browserRequests.map(request => browserReplies.get(request)));
      const first = javaOrders.get(1) ?? null;
      const second = javaOrders.get(2) ?? null;
      expect(secondWasHeld, 'segundo 201 retido antes da liberação e tentativa posterior em voo').toBe(true);
      expect(orders.length === 2 && first !== null && second !== null && first !== second &&
        orders.includes(first) && orders.includes(second), 'dois pedidos distintos do proxy em JDBC').toBe(true);
      expect(received).toEqual([{ status: 201, order: first }, { status: 201, order: second }]);
    },
    async stop() {
      for (const exchange of held) {
        exchange.upstream.destroy();
        exchange.downstream.destroy();
      }
      held.clear();
      await closeServer(server);
    },
  };
}

class Journey {
  readonly ids: Identities;
  readonly traffic: WireRequest[] = [];
  private readonly credentials = new Map<Account, string>();
  private readonly secrets = new Set<string>();
  private consoleLeak = false;
  private urlLeak = false;
  private unexpectedWrite = false;

  constructor(private readonly backend: Backend, browser: BrowserContext, browserOrigin: string,
    readonly orderProxy?: ReturnType<typeof orderResponseProxy>, private readonly proxyScenario?: ProxyScenario) {
    this.ids = backend.ids;
    for (const account of accounts) {
      const secret = backend.credential(account);
      this.secrets.add(secret);
      this.secrets.add(asciiRepresentation(secret));
    }
    browser.on('console', message => {
      if (this.containsSecret(message.text())) this.consoleLeak = true;
    });
    browser.on('request', request => {
      const url = new URL(request.url());
      const method = request.method();
      if (this.containsSecret(url.href)) this.urlLeak = true;
      // Observe writes even when the path is outside the consumer proxy allowlist.
      if (['http:', 'https:'].includes(url.protocol) && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        if (method !== 'POST' || url.origin !== browserOrigin || url.search !== '' ||
            ![this.path('/login'), this.path('/orders')].includes(url.pathname)) this.unexpectedWrite = true;
      }
      if (!this.isApi(url)) return;
      this.traffic.push({
        method, url, authorized: request.headerValue('authorization').then(value => value !== null).catch(() => false),
        orderBody: method === 'POST' && url.pathname === this.path('/orders') ? request.postData() : null,
      });
    });
  }

  path(endpoint: string) { return this.backend.context + endpoint; }
  matches(request: Request, method: string, endpoint: string) {
    return request.method() === method && new URL(request.url()).pathname === this.path(endpoint);
  }
  private isApi(url: URL) {
    return ['/login', '/orders', '/products'].some(path =>
      url.pathname === this.path(path) || url.pathname.startsWith(this.path(path) + '/'));
  }
  get posts() { return this.traffic.filter(call => call.method === 'POST' && call.url.pathname === this.path('/orders')); }
  get logins() { return this.traffic.filter(call => call.method === 'POST' && call.url.pathname === this.path('/login')); }
  get orderReads() { return this.traffic.filter(call => call.method === 'GET' && call.url.pathname.startsWith(this.path('/orders'))); }
  private containsSecret(value: string) {
    return [...this.secrets].some(secret => value.includes(secret) || value.includes(encodeURIComponent(secret)));
  }

  async assertSecretFree(scope: Locator, additional: readonly string[] = []) {
    const text = (await scope.allTextContents()).join('\n');
    expect(!this.containsSecret(text) && additional.every(value => !text.includes(value)), 'sigilo das mensagens').toBe(true);
  }

  async audit(browser: BrowserContext) {
    let leak = this.consoleLeak || this.urlLeak || this.traffic.some(call => this.containsSecret(call.url.href));
    for (const page of browser.pages()) {
      if (page.isClosed()) continue;
      const storage = await page.evaluate(() => {
        const entries = (medium: Storage) => Object.keys(medium).flatMap(key => [key, medium.getItem(key) ?? '']);
        return [...entries(localStorage), ...entries(sessionStorage), document.cookie];
      }).catch(() => null);
      if (storage === null && !page.isClosed() && page.url() !== 'about:blank') {
        throw new Error('Não foi possível inspecionar o armazenamento da jornada.');
      }
      leak ||= this.containsSecret(page.url()) || (storage !== null && storage.some(value =>
        this.containsSecret(value) || /"(?:accessToken|authorization|bearer|password)"\s*:/i.test(value)));
    }
    expect(leak, 'sigilo da jornada').toBe(false);
    expect(this.unexpectedWrite, 'fronteira de escrita de todas as requisições HTTP da jornada').toBe(false);
    this.credentials.clear();
    this.secrets.clear();
  }

  async login(page: Page, account: Account, options: LoginOptions = {}) {
    await nav(page).getByRole('link', { name: 'Entrar', exact: true }).click();
    const url = (url: URL) => url.pathname === this.path('/login');
    const corrupt = async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const response = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
      if (response.status() === 200) {
        const body = await response.json().catch(() => null) as { accessToken?: unknown; tokenType?: unknown } | null;
        if (typeof body?.accessToken !== 'string' || body.accessToken.length === 0 || body.tokenType !== 'Bearer') {
          await route.abort('failed');
          return;
        }
        this.secrets.add(body.accessToken);
      }
      // Preserve the real status while disrupting the return to the browser.
      await route.fulfill({ status: response.status(), contentType: 'application/json', body: '{' });
    };
    if (options.dropBody) await page.route(url, corrupt, { times: 1 });
    const ref = await this.backend.command<{ requestId: string }>('arm', { account });
    const candidate = options.wrong ? randomBytes(16).toString('hex') : this.backend.credential(account);
    this.secrets.add(candidate);
    this.secrets.add(asciiRepresentation(candidate));
    const responseStatus = options.response ?? 200;
    const numberBefore = this.logins.length;
    let status: number;
    try {
      const mode = options.mode ?? 'common';
      if (mode === 'ascii') await main(page).getByRole('button', { name: 'Usar representação JSON ASCII' }).click();
      await main(page).getByLabel('Nome', { exact: true }).fill(ACCOUNTS[account]);
      await fillSecret(page, mode === 'ascii' ? asciiRepresentation(candidate) : candidate);
      const [http] = await Promise.all([
        page.waitForResponse(r => this.matches(r.request(), 'POST', '/login'), { timeout: baseTimeout }),
        main(page).getByRole('button', { name: 'Entrar', exact: true }).click(),
      ]);
      status = http.status();
      if (status === 200 && !options.dropBody) {
        const body = await http.json() as { accessToken?: string };
        if (typeof body.accessToken !== 'string') throw new Error('Invalid token shape');
        this.credentials.set(account, body.accessToken);
        this.secrets.add(body.accessToken);
      }
    } catch {
      await this.backend.command('cancel').catch(() => undefined);
      throw new Error('Falha no transporte real de login.');
    } finally {
      if (options.dropBody) await page.unroute(url, corrupt);
    }
    const receipt = await this.backend.command<Receipt>('receipt');
    expect(status === responseStatus, 'resultado HTTP real de login').toBe(true);
    expect(this.logins.length - numberBefore, 'uma requisição de login observada').toBe(1);
    expect(receipt.requestId === ref.requestId && receipt.beforeVerification, 'vínculo e ponto do recibo de login').toBe(true);
    expect(receipt.exact === !options.wrong, 'unidades UTF-16 recebidas em Java').toBe(true);
  }

  async invalidRepresentation(page: Page, value: string) {
    await nav(page).getByRole('link', { name: 'Entrar', exact: true }).click();
    const switchMode = main(page).getByRole('button', { name: 'Usar representação JSON ASCII' });
    if (await switchMode.isVisible()) await switchMode.click();
    const before = this.logins.length;
    await main(page).getByLabel('Nome', { exact: true }).fill(ACCOUNTS.A);
    await fillSecret(page, value);
    await main(page).getByRole('button', { name: 'Entrar', exact: true }).click();
    const alert = main(page).getByRole('alert');
    await expect(alert).toBeVisible();
    await this.assertSecretFree(alert, [value]);
    expect(this.logins.length - before, 'representação inválida barrada localmente').toBe(0);
  }

  async orders() {
    const rows = await this.backend.command<OrderLine[]>('orders');
    if (this.proxyScenario) proxyEvent(this.proxyScenario, 'jdbc.orders', { ids: [...new Set(rows.map(row => row.orderId))] });
    return rows;
  }
  price(product: string, price: string) { return this.backend.command<boolean>('price', { product, price }); }
  remove(product: string) { return this.backend.command<boolean>('remove', { product }); }
  revoke(account: Account) { return this.backend.command<boolean>('revoke', { account }); }
  loginReads(enabled: boolean) { return this.backend.command<boolean>('login-reads', { enabled }); }

  async own(account: Account, endpoint = '/orders') {
    const token = this.credentials.get(account);
    if (!token) throw new Error('Leitura independente requer login real da conta.');
    return this.read(endpoint, token);
  }

  async read(endpoint: string, token?: string): Promise<{ status: number; body: unknown }> {
    try {
      const response = await fetch(new URL(this.path(endpoint), this.backend.origin), {
        ...(token === undefined ? {} : { headers: { Authorization: 'Bearer ' + token } }),
        redirect: 'error', signal: AbortSignal.timeout(baseTimeout),
      });
      return { status: response.status, body: parse(await response.text()) };
    } catch {
      throw new Error('Falha na leitura independente da API real.');
    }
  }
}

async function fillSecret(page: Page, value: string) {
  try {
    // Use the native value consumed by submit, as for password managers.
    // The runner never attaches operands or uses a locator title with the value.
    await page.locator('input[type=password]').evaluate((input, operand) => {
      const field = input as HTMLInputElement;
      field.value = operand;
    }, value, { timeout: baseTimeout });
  } catch {
    throw new Error('Não foi possível preencher o campo protegido.');
  }
}

export async function expectSecretFieldCleared(page: Page) {
  await expect.poll(() => page.locator('input[type=password]').evaluate(input => (input as HTMLInputElement).value === ''),
    { message: 'campo protegido limpo' }).toBe(true);
}

export const test = base.extend<{ journey: Journey; ttl: string; variant: PasswordVariant }>({
  ttl: ['PT15M', { option: true }],
  variant: ['plain', { option: true }],
  journey: async ({ context, baseURL, ttl, variant }, use, info) => {
    info.setTimeout(110_000);
    if (!baseURL) throw new Error('Origem do consumidor R indisponível.');
    const browserOrigin = new URL(baseURL).origin;
    const apiContext = process.env.CONSUMER_API_CONTEXT ?? '';
    const lateResponse = ttl === 'PT15M' && variant === 'plain' && (
      (info.testId === 'bd7cdf8199995af82e71-2e848ec4024147d44b6e' &&
        info.project.name === 'real-chromium' && (apiContext === '' || apiContext === '/api')) ||
      (info.testId === 'bd7cdf8199995af82e71-2b2fd2d770226340c724' &&
        info.project.name === 'real-webkit' && (apiContext === '' || apiContext === '/api')) ||
      (info.testId === 'bd7cdf8199995af82e71-33876504154b76efe755' &&
        info.project.name === 'real-webkit' && apiContext === '/api') ||
      (info.testId === 'bd7cdf8199995af82e71-a7f6a05c92cab15a9639' &&
        info.project.name === 'real-chromium' && (apiContext === '' || apiContext === '/api')) ||
      (info.testId === 'bd7cdf8199995af82e71-8853634883c45060ca21' &&
        info.project.name === 'real-firefox' && (apiContext === '' || apiContext === '/api')) ||
      (info.testId === 'bd7cdf8199995af82e71-a928cef4d85d88861ef8' &&
        info.project.name === 'real-firefox' && (apiContext === '' || apiContext === '/api'))
    );
    const scenario = lateResponse ? 'late-response' :
      info.title === 'US3.6 fechar aba após commit não cancela o pedido observado por JDBC' ? 'tab-close' : undefined;
    let backend: Backend | undefined;
    let proxy: ReturnType<typeof orderResponseProxy> | undefined;
    try {
      try {
        let origin = backendOrigin();
        if (scenario) {
          proxy = orderResponseProxy(origin, apiContext + '/orders', scenario);
          origin = await proxy.start();
        }
        backend = await launch(ttl, variant, origin);
        await probeReadiness(backend);
        // Persisted third-party image URLs remain data under test without external requests.
        await context.route(url => url.hostname !== '127.0.0.1', route => route.abort());
      } catch {
        throw new Error('R_PREPARATION_BACKEND_READINESS: o fixture não comprovou a prontidão do cenário.');
      }
      const journey = new Journey(backend, context, browserOrigin, proxy, scenario);
      info.annotations.push({ type: 'R_BACKEND_READY' });
      if (scenario) proxyEvent(scenario, 'fixture.ready', { ttl, variant });
      try { await use(journey); }
      finally {
        let audited = false;
        try { await journey.audit(context); audited = true; }
        finally {
          if (lateResponse) await proxy?.verifyLateResponse(journey, audited && info.status === 'passed');
        }
        if (info.status === 'passed') proxy?.assertPostCount(lateResponse ? 2 : 1);
      }
    } finally {
      try { await proxy?.stop(); }
      finally { await backend?.stop(); }
    }
  },
});
export { expect };
export const main = (page: Page) => page.getByRole('main');
export const nav = (page: Page) => page.getByRole('navigation', { name: /Navegação principal/ });
export const heading = (page: Page) => main(page).getByRole('heading', { level: 1 });
export const owner = (page: Page) => main(page).getByLabel('Titular do carrinho');
export const confirm = (page: Page) => main(page).getByRole('button', { name: 'Confirmar pedido' });
export const dialog = (page: Page) => page.getByRole('dialog');
export const receipt = (page: Page) => main(page).getByRole('region', { name: 'Confirmação do pedido' });
export const uncertain = (page: Page) => main(page).getByRole('region', { name: 'Tentativa incerta' });
export const productRows = (page: Page) => main(page).getByRole('region', { name: 'Itens e prévia do carrinho' }).getByRole('article');
export const row = (page: Page, id: string) => productRows(page).filter({
  has: page.locator('p').and(page.getByText('Identificador: ' + id, { exact: true })),
});
export const status = (page: Page, name: string | RegExp) => main(page).getByRole('heading', { name });

export async function savedAttempts(page: Page): Promise<OrderAttempt[]> {
  return page.evaluate(() => {
    const stored = sessionStorage.getItem('dscommerce.tab-session');
    return stored === null ? [] : (JSON.parse(stored) as { attempts: OrderAttempt[] }).attempts;
  });
}

export async function observeAttemptCompletion(page: Page) {
  const completed = new Set<string>();
  await page.exposeBinding('__f6B12ResultHandled', ({ frame }, value: unknown) => {
    if (frame !== page.mainFrame() || value === null || typeof value !== 'object') return;
    const detail = value as Record<string, unknown>;
    if (detail.version === 1 && detail.phase === 'APPLICATION_RESULT_HANDLED' &&
        typeof detail.attemptId === 'string' && typeof detail.documentId === 'string') {
      completed.add(detail.attemptId + '/' + detail.documentId);
    }
  });
  return async (attempt: OrderAttempt) => {
    await expect.poll(() => completed.has(attempt.attemptId + '/' + attempt.documentId),
      { message: 'tratamento da resposta pela aplicação' }).toBe(true);
  };
}

const refusals = {
  invalid: 'Dados do pedido inválidos. Revise os itens antes de confirmar novamente.',
  authentication: 'A autenticação não foi aceita. Entre na conta novamente; o carrinho foi preservado.',
  permission: 'O registro do pedido não foi autorizado. Verifique a permissão da conta; os itens foram preservados.',
  missing: 'Produto não encontrado no registro. Revise o carrinho; nenhum item foi removido.',
  price: 'O pedido foi recusado por preço inválido. Os itens e as quantidades foram preservados.',
  capacity: 'O valor do pedido não pode ser representado. Revise a composição; nenhum valor foi arredondado.',
} as const;

export async function expectRefusal(page: Page, reason: keyof typeof refusals) {
  await expect(main(page).getByRole('alert').getByText(refusals[reason], { exact: true })).toBeVisible();
  await expect.poll(async () => (await savedAttempts(page)).map(attempt => attempt.state)).toEqual(['REJECTED']);
  await expect(uncertain(page)).toHaveCount(0);
  await expect(receipt(page)).toHaveCount(0);
}

export async function go(page: Page, fragment: string) {
  if (page.url() === 'about:blank') await page.goto('/#' + fragment);
  else await page.evaluate(hash => { window.location.hash = hash; }, '#' + fragment);
}
export async function cart(page: Page) {
  await nav(page).getByRole('link', { name: 'Carrinho', exact: true }).click();
  await expect(heading(page)).toHaveText('Carrinho');
}
export async function add(page: Page, id: string) {
  await go(page, '/products/' + id);
  await expect(main(page).getByText('Identificador: ' + id, { exact: true })).toBeVisible();
  await main(page).getByRole('button', { name: 'Adicionar ao carrinho' }).click();
  await expect(status(page, 'Produto adicionado ao carrinho')).toBeVisible();
}
export async function quantity(page: Page, id: string, count: number) {
  const input = row(page, id).getByLabel('Quantidade', { exact: true });
  await input.fill(String(count));
  await input.press('Tab');
  await expect(input).toHaveValue(String(count));
}
export async function preview(page: Page) {
  await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
  await expect(status(page, 'Prévia atualizada')).toBeVisible();
}
export async function logout(page: Page, decision?: 'cancel' | 'discard') {
  await nav(page).getByRole('button', { name: 'Sair' }).click();
  if (decision) {
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: decision === 'cancel' ? 'Cancelar' : 'Descartar carrinho e continuar' }).click();
  }
}

export async function submitOrder(page: Page, journey: Journey, button = confirm(page)) {
  const pending = page.waitForResponse(response => journey.matches(response.request(), 'POST', '/orders'));
  await button.click();
  return pending;
}

/** Hold only one actual POST. Status is observed from Java before transport is released or cut. */
export async function orderGate(page: Page, journey: Journey,
    options: { beforeSend?: () => Promise<unknown>; malformedRequest?: boolean } = {}) {
  if (journey.orderProxy) return journey.orderProxy.arm(page, journey);
  const received = deferred<number>();
  const decision = deferred<'release' | 'drop'>();
  const settled = deferred<void>();
  const match = (url: URL) => url.pathname === journey.path('/orders');
  let started = false;
  async function forward(route: Route) {
    if (route.request().method() !== 'POST') return route.fallback();
    started = true;
    try {
      await options.beforeSend?.();
      const response = await route.fetch({
        maxRetries: 0, maxRedirects: 0, ...(options.malformedRequest ? { postData: '{' } : {}),
      });
      received.resolve(response.status());
      if (await decision.promise === 'drop') await route.abort('failed');
      else await route.fulfill({ response });
    } catch {
      received.resolve(-1);
      await route.abort('failed').catch(() => undefined);
    } finally {
      settled.resolve();
    }
  }
  await page.route(match, forward, { times: 1 });
  return {
    received: received.promise,
    async release(action: 'release' | 'drop' = 'release') {
      decision.resolve(action);
      if (started) await settled.promise;
      else await page.unroute(match, forward).catch(() => undefined);
    },
  };
}
