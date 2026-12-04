/**
 * T026: authorship only, B / US3.1–7. No discovery or execution in this task.
 * Sources: tasks stage convention, spec US3, data-model, consumer-behavior,
 * api-consumption and validation-matrix. T025 is preserved.
 * Reuse controlled-* projects, metadata.apiContext and the real Vite document.
 * No production import, provider, hydration/checkout substitute or HTML fixture.
 * @focus seeds owner/warnings using T025's v1 wire protocol; it needs no login.
 * @joint6 uses the actual future login/checkout UI with synthetic HTTP only.
 * Native storage inspection is a browser observation, not proof of Java storage.
 * Discover the app's single envelope key after a real UI addition; do not invent
 * SESSION_KEY or depend on an unimplemented module at collection time.
 * Semantic UI additions expected from T029/T037/T044/T051: named live recovery,
 * login-required and uncertainty notices; a named uncertainty region containing
 * the original owner, IDs and labelled quantities; labelled cart owner; explicit
 * logout/discard dialog with Cancelar and discard acceptance. Existing F2 cart
 * labels/navigation remain in use. These are test-first UI contracts, not shims.
 * Missing session/login/checkout UI is preparation blocked, never functional RED.
 * Same-context newPage has no opener; never emulate independence with another
 * browser context or by clearing/copying storage between the two live tabs.
 * Normal close/newPage is B; duplicate-tab, browser restore/crash, physical browser
 * closure and accessibility inspection remain M/T060. No durable recovery claim.
 * Controlled 201 means a response fixture, never real commit/rollback evidence.
 * R/T055–T058 must independently observe Java orders after discarded sessions.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';

const OWNER = '9223372036854775807';
const PRODUCT = '9007199254740993';
const OTHER = '9007199254740992';
const ORDER = '9223372036854775806';
const NOW = new Date('2026-11-05T12:00:00Z');
const PASSWORD = 'public-test-only-password';
// Public synthetic token with no signing key; not Java authentication evidence.
const TOKEN = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
  Buffer.from(JSON.stringify({ sub: OWNER, iat: NOW.getTime() / 1000,
    exp: NOW.getTime() / 1000 + 3600 })).toString('base64url') + '.fixture';
const IMAGE = 'https://images.invalid/known.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
const BODY = '{"items":[{"productId":9007199254740993,"quantity":2},' +
  '{"productId":9007199254740992,"quantity":3}]}';
const SUCCESS = '{"id":9223372036854775806,"accountId":9223372036854775807,' +
  '"createdAt":"2026-11-05T12:00:00Z","status":"WAITING_PAYMENT","items":[' +
  '{"productId":9007199254740993,"quantity":2,"unitPrice":"12.00","subtotal":"24.00"},' +
  '{"productId":9007199254740992,"quantity":3,"unitPrice":"7.50","subtotal":"22.50"}],"total":"46.50"}';
function product(id: string, name: string, price: string, detail = false) {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"price":' + price +
    ',"image":' + JSON.stringify(IMAGE) + (detail ? ',"description":"Descrição conhecida.","categories":[]' : '') + '}';
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
type AttemptState = 'PREPARED' | 'IN_FLIGHT' | 'UNCERTAIN';
function attempt(state: AttemptState) {
  return { attemptId: 'attempt-b-original', ownerSub: OWNER, cartId: 'cart-b', cartRevision: 3,
    authEpoch: 4, documentId: 'document-original', state,
    snapshot: { ownerSub: OWNER, items: [
      { productId: PRODUCT, quantity: 2, name: 'Produto A', unitPrice: '10.00' },
      { productId: OTHER, quantity: 3, name: 'Produto B', unitPrice: '7.50' },
    ] }, warnings: state === 'UNCERTAIN' ? ['OUTCOME_UNKNOWN'] : [] };
}
// Literal controlled input; neither this fixture nor the harness transitions it.
function envelope(state?: AttemptState) {
  return { schemaVersion: 1, sessionId: 'session-b', revision: 7, recovery: 'READY',
    cart: { cartId: 'cart-b', revision: 3, ownerSub: OWNER, lines: [
      { productId: PRODUCT, name: 'Produto A', quantity: 2,
        price: { lexeme: '10.00', cents: '1000', eligible: true } },
      { productId: OTHER, name: 'Produto B', quantity: 3,
        price: { lexeme: '7.50', cents: '750', eligible: true } },
    ], warnings: ['PREVIEW_STALE'] }, attempts: state ? [attempt(state)] : [] };
}
type Wire = ReturnType<typeof envelope>;
type RecordEntry = { key: string; value: Wire };
const main = (p: Page) => p.getByRole('main');
const nav = (p: Page) => p.getByRole('navigation', { name: /Principal/i });
const lines = (p: Page) => main(p).getByRole('article').or(main(p).getByRole('row'))
  .filter({ has: p.getByRole('button', { name: /Remover/i }) });
const line = (p: Page, id: string) => lines(p).filter({ hasText: id });
const quantity = (row: Locator) => row.getByLabel(/^Quantidade$/i);
const confirm = (p: Page) => main(p).getByRole('button', { name: /Confirmar (?:compra|pedido)/i });
const refresh = (p: Page) => main(p).getByRole('button', { name: /Atualizar prévia/i });
const live = (p: Page, text: RegExp) => main(p).getByRole('status').or(main(p).getByRole('alert')).filter({ hasText: text });
const STALE = /Prévia (?:ainda )?não atualizada|Prévia desatualizada/i;
const UNKNOWN = /Resultado incerto|Resultado desconhecido|Não foi possível determinar/i;
const RECOVERED_UNKNOWN = /^Resultado incerto na retomada$/i;
const LOGIN_REQUIRED = /(?:Entrar|Autenti|Login).*confirmar|confirmar.*(?:entrar|autenti|login)/i;
const uncertainty = (p: Page) => main(p).getByRole('region', { name: /Tentativa incerta|Resultado incerto/i });
async function amount(target: Locator, literal: string) {
  await expect(target).toHaveText(new RegExp('^\\s*(?:R\\$\\s*)?' + literal + '\\s*$', 'i'));
}
async function cart(p: Page) {
  await nav(p).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(main(p).getByRole('heading', { level: 1 })).toHaveText('Carrinho');
}
async function add(p: Page, id: string) {
  await nav(p).getByRole('link', { name: /^Catálogo$/i }).click();
  const card = main(p).getByRole('list', { name: /^Produtos$/i }).getByRole('article')
    .filter({ has: p.locator('a[href="#/products/' + id + '"]') });
  await card.getByRole('button', { name: /Adicionar ao carrinho/i }).click();
}
async function edit(p: Page, id: string, value: string) {
  await quantity(line(p, id)).fill(value);
  await quantity(line(p, id)).press('Tab');
  await expect(quantity(line(p, id))).toHaveValue(value);
}
async function pair(p: Page) {
  await add(p, PRODUCT); await add(p, OTHER); await cart(p);
  await edit(p, PRODUCT, '2'); await edit(p, OTHER, '3');
}
async function retained(p: Page) {
  await expect(lines(p)).toHaveCount(2);
  await expect(quantity(line(p, PRODUCT))).toHaveValue('2');
  await expect(quantity(line(p, OTHER))).toHaveValue('3');
  await expect(line(p, PRODUCT)).toContainText('Produto A');
  await expect(line(p, OTHER)).toContainText('Produto B');
}
async function stored(p: Page): Promise<RecordEntry[]> {
  // Storage JSON contains string IDs/cents, so native JSON.parse is lossless here.
  // Malformed state is not silently accepted: recovery cases inspect its raw text.
  return p.evaluate(() => Object.entries(sessionStorage).flatMap(([key, text]) => {
    try {
      const value = JSON.parse(text);
      return value?.schemaVersion === 1 && value?.cart && Array.isArray(value.attempts) ? [{ key, value }] : [];
    } catch { return []; }
  }));
}
async function entry(p: Page): Promise<RecordEntry> {
  await expect.poll(async () => (await stored(p)).length).toBe(1);
  const value = (await stored(p))[0];
  if (!value) throw new Error('F3_B_ENVELOPE_NOT_AVAILABLE');
  return value;
}
async function seed(p: Page, state?: AttemptState) {
  // First ask the real application to materialize its key through a UI command.
  await add(p, PRODUCT); await cart(p);
  const { key } = await entry(p);
  await p.evaluate(({ key, text }) => sessionStorage.setItem(key, text),
    { key, text: JSON.stringify(envelope(state)) });
  await p.reload();
  return key;
}
async function login(p: Page, hasBoundCart = true) {
  await nav(p).getByRole('link', { name: /^Entrar$/i }).click();
  await main(p).getByLabel(/^Nome(?: de usuário)?$/i).fill('Conta A');
  const password = main(p).getByLabel(/^Senha$/i);
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill(PASSWORD);
  await main(p).getByRole('button', { name: /^Entrar$/i }).click();
  await expect(nav(p).getByRole('button', { name: /^Sair$/i })).toBeVisible();
  await cart(p);
  if (hasBoundCart) await expect(main(p).getByLabel(/Titular do carrinho/i)).toHaveText(OWNER);
}
async function noSuccess(p: Page) {
  await expect(live(p, /Pedido (?:criado|confirmado)|Compra concluída/i)).toHaveCount(0);
  await expect(main(p)).not.toContainText(ORDER);
  await expect(main(p).getByText(/Pedido (?:foi )?cancelado|Pedido não existe|Nenhum pedido foi (?:criado|registrado)|Não houve pedido|(?:pedido|envio) não foi enviado|Rollback (?:realizado|concluído)/i)).toHaveCount(0);
}
async function unknownNotice(p: Page) {
  await expect(live(p, UNKNOWN)).toBeVisible();
  await expect(live(p, UNKNOWN)).toHaveAccessibleName(/\S/);
  await expect(live(p, UNKNOWN)).toContainText(/pode.*(?:criado|registrado)|não.*(?:sabe|possível determinar)/i);
  await noSuccess(p);
}
async function recoveredUnknownNotice(p: Page) {
  await unknownNotice(p);
  const notice = main(p).getByRole('status', { name: RECOVERED_UNKNOWN });
  await expect(notice).toContainText(/Entre novamente/i);
  for (const detail of [OWNER, PRODUCT, OTHER, 'attempt-b-original']) await expect(notice).not.toContainText(detail);
  await expect(uncertainty(p)).toHaveCount(0);
}
async function checkoutUpdating(p: Page) {
  const status = main(p).getByRole('status').filter({
    has: p.getByRole('heading', { name: 'Confirmando pedido', exact: true }),
  });
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveAttribute('aria-atomic', 'true');
  expect(await status.evaluate(region => region.closest('[aria-busy]') === null)).toBe(true);
  await expect(status).toContainText(/atualização dos itens/i);
  await expect(status).toContainText(/composição permanece bloqueada/i);
  await expect(confirm(p)).toBeDisabled();
}
async function snapshotVisible(p: Page) {
  await expect(uncertainty(p)).toBeVisible();
  await expect(uncertainty(p)).toContainText(OWNER);
  for (const [id, q] of [[PRODUCT, '2'], [OTHER, '3']]) {
    const row = uncertainty(p).getByRole('article').or(uncertainty(p).getByRole('row')).filter({ hasText: id! });
    await expect(row).toContainText(id!);
    await expect(row.getByText('Quantidade: ' + q, { exact: true })).toBeVisible();
  }
}
async function original(p: Page, expected: ReturnType<typeof attempt>) {
  const records = (await entry(p)).value.attempts;
  const actual = records.find((item) => item.attemptId === expected.attemptId);
  expect(actual).toBeDefined();
  expect(actual?.ownerSub).toBe(expected.ownerSub);
  expect(actual?.snapshot).toEqual(expected.snapshot);
  expect(actual?.state).toBe('UNCERTAIN');
  expect(actual?.warnings).toContain('OUTCOME_UNKNOWN');
}

async function controlled(page: Page, baseURL: string | undefined, info: TestInfo) {
  const apiContext: unknown = info.config.metadata.apiContext;
  if (!baseURL || (apiContext !== '' && apiContext !== '/api') || !info.project.name.startsWith('controlled-')) {
    throw new Error('F3_B_PREPARATION_CONTEXT');
  }
  const origin = new URL(baseURL).origin;
  type Counts = { posts: number; logins: number; details: number; a: number; b: number };
  const counts = new Map<Page, Counts>();
  const pages: Page[] = [];
  const replies: ReturnType<typeof deferred<'success' | 'abort'>>[] = [];
  const readGates: ReturnType<typeof deferred<void>>[] = [];
  const detailGates = new Map<string, ReturnType<typeof deferred<void>>>();
  const delivered = new Map<string, number>();
  let price = '10.00';
  let failDetails = false;
  let readGate: ReturnType<typeof deferred<void>> | undefined;
  let outcome: 'success' | 'abort' | 'hold' = 'success';
  let unexpected = 0;
  let unsafe = 0;
  let secretLeaks = 0;
  let expectedPosts = 0;
  let expectedLogins = 0;
  const routeErrors: boolean[] = [];
  const of = (p: Page) => {
    const value = counts.get(p);
    if (!value) throw new Error('F3_B_UNREGISTERED_PAGE');
    return value;
  };
  function track(p: Page) {
    pages.push(p); counts.set(p, { posts: 0, logins: 0, details: 0, a: 0, b: 0 });
    p.on('console', (message) => {
      if ([TOKEN, PASSWORD].some((secret) => message.text().includes(secret))) secretLeaks++;
    });
    p.on('pageerror', (error) => {
      if ([TOKEN, PASSWORD].some((secret) => error.message.includes(secret))) secretLeaks++;
    });
  }
  // Observe writes before the application loads. Forward every native operation;
  // never supply storage state or implement recovery here. Only a boolean leaves
  // the browser; a temporary write followed by removal is still a leak.
  await page.context().exposeBinding('__f3ReportStorageLeak', (_source, leak: unknown) => {
    if (leak === true) secretLeaks++; else unsafe++;
  });
  await page.context().addInitScript(({ token, password }) => {
    const native = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      const text = String(value);
      if ([token, password].some((secret) => text.includes(secret)) ||
        /"(?:bearer|password|accessToken|authorization)"\s*:/i.test(text)) {
        const report = (window as unknown as { __f3ReportStorageLeak: (leak: boolean) => Promise<void> }).__f3ReportStorageLeak;
        void report(true);
      }
      return native.call(this, key, value);
    };
  }, { token: TOKEN, password: PASSWORD });
  // Playwright's clock belongs to the context, including future independent tabs.
  await page.clock.install({ time: NOW });
  track(page);
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const source = request.frame().page();
    const c = of(source);
    const headers = await request.allHeaders();
    if ([TOKEN, PASSWORD].some((secret) => request.url().includes(secret))) secretLeaks++;
    if (headers.cookie !== undefined || headers['idempotency-key'] !== undefined) unsafe++;
    const path = url.origin === origin && url.pathname.startsWith(apiContext + '/')
      ? url.pathname.slice(apiContext.length) : '';
    if (request.method() === 'POST' && path === '/login') {
      c.logins++;
      // Never store/print credential operands; only the safe boolean/counter.
      if (headers.authorization !== undefined ||
        request.postData() !== JSON.stringify({ name: 'Conta A', password: PASSWORD })) unsafe++;
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ accessToken: TOKEN, tokenType: 'Bearer' }) });
      return;
    }
    if (request.method() === 'POST' && path === '/orders') {
      c.posts++;
      if (headers.authorization !== 'Bearer ' + TOKEN || request.postData() !== BODY) unsafe++;
      let answer = outcome;
      if (answer === 'hold') {
        const reply = deferred<'success' | 'abort'>(); replies.push(reply);
        answer = await reply.promise;
      }
      try {
        if (answer === 'abort') await route.abort('failed');
        else await route.fulfill({ status: 201, contentType: 'application/json', body: SUCCESS });
      } catch {
        // Only document/session closure may prevent delivery. Never swallow a live-route error.
        routeErrors.push(!source.isClosed() && request.failure() === null);
      }
      return;
    }
    if (request.method() !== 'GET' && request.method() !== 'HEAD') {
      unexpected++; await route.abort(); return;
    }
    if (url.hostname === 'images.invalid') {
      if (headers.authorization !== undefined) unsafe++;
      await route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }); return;
    }
    const api = request.resourceType() === 'fetch' || request.resourceType() === 'xhr' ||
      /^(?:\/api)?\/(?:products|orders|login)(?:\/|$)/.test(url.pathname);
    if (api) {
      if (headers.authorization !== undefined) unsafe++;
      if (request.method() !== 'GET' || url.search !== '' &&
        !(path === '/products' && [...url.searchParams].every(([k, v]) =>
          k === 'page' && v === '0' || k === 'size' && v === '12' || k === 'name' && v === ''))) {
        unexpected++; await route.abort(); return;
      }
      let body: string;
      if (path === '/products') {
        body = '{"content":[' + product(PRODUCT, 'Produto A', '10.00') + ',' +
          product(OTHER, 'Produto B', '7.50') + '],"page":0,"size":12,"totalElements":2,"totalPages":1}';
      } else if (path === '/products/' + PRODUCT || path === '/products/' + OTHER) {
        c.details++; if (path.endsWith(PRODUCT)) c.a++; else c.b++;
        const selectedPrice = price;
        const fails = failDetails;
        const gate = detailGates.get(path.slice('/products/'.length)) ?? readGate;
        if (gate) await gate.promise;
        if (fails) { await route.abort('failed'); return; }
        body = path.endsWith(PRODUCT) ? product(PRODUCT, 'Produto A', selectedPrice, true)
          : product(OTHER, 'Produto B', '7.50', true);
      } else { unexpected++; await route.abort(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body });
      delivered.set(path, (delivered.get(path) ?? 0) + 1);
      return;
    }
    if (url.origin !== origin) { unexpected++; await route.abort(); return; }
    await route.continue(); // Actual document/assets; never fulfill HTML or application code.
  });
  const h = {
    of, pages,
    expectCalls(posts: number, logins = 0) { expectedPosts = posts; expectedLogins = logins; },
    setPrice(value: string) { price = value; },
    failPreflight(value: boolean) { failDetails = value; },
    setOutcome(value: typeof outcome) { outcome = value; },
    holdReads() { readGate = deferred<void>(); readGates.push(readGate); return readGate; },
    holdDetail(id: string) {
      const gate = deferred<void>(); detailGates.set(id, gate); readGates.push(gate); return gate;
    },
    delivered(id: string) { return delivered.get('/products/' + id) ?? 0; },
    releaseOrders(answer: 'success' | 'abort') { for (const reply of replies) reply.resolve(answer); },
    async open(p = page) { await p.goto('/#/catalog'); },
    async independent() {
      const p = await page.context().newPage(); track(p); await h.open(p);
      expect(await p.evaluate(() => window.opener === null)).toBe(true);
      return p;
    },
    async settle(p: Page) {
      // Advance the actual app's local observation timer, not a wall-clock sleep.
      await p.clock.runFor(31_000);
      await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    },
    async hygiene(p: Page) {
      if (p.isClosed()) return;
      const clean = await p.evaluate(({ token, password }) => {
        const secrets = [token, password];
        const raw = [location.href, document.body.textContent ?? '',
          ...Object.values(sessionStorage), ...Object.values(localStorage)];
        return !raw.some((text) => secrets.some((secret) => text.includes(secret))) &&
          Object.values(localStorage).length === 0 &&
          !Object.values(sessionStorage).some((text) => /"(?:bearer|password|accessToken|authorization)"\s*:/i.test(text));
      }, { token: TOKEN, password: PASSWORD });
      expect(clean).toBe(true);
    },
    async finish() {
      for (const gate of readGates) gate.resolve();
      h.releaseOrders('abort');
      for (const p of pages) if (!p.isClosed()) { await h.settle(p); await h.hygiene(p); }
      expect([...counts.values()].reduce((n, c) => n + c.posts, 0)).toBe(expectedPosts);
      expect([...counts.values()].reduce((n, c) => n + c.logins, 0)).toBe(expectedLogins);
      expect(unexpected).toBe(0); expect(unsafe).toBe(0); expect(secretLeaks).toBe(0);
      expect(routeErrors.some(Boolean)).toBe(false);
    },
  };
  active = h;
  return h;
}
let active: Awaited<ReturnType<typeof controlled>> | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => { if (active) await active.finish(); });

test.describe('F3-B tab sessions with controlled API', () => {
  test('US3.1 @focus B01 same-page reload retains UI-created exact lines without automatic POST', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const before = (await entry(page)).value.cart;
    await page.reload(); await retained(page);
    expect((await entry(page)).value.cart).toEqual(before);
    await h.settle(page); await noSuccess(page);
  });

  test('US3.1 @focus B02 reload restores seeded owner and stale warning without restoring credentials', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await seed(page);
    await retained(page);
    await expect(main(page).getByLabel(/Titular do carrinho/i)).toHaveText(OWNER);
    await expect(live(page, STALE)).toBeVisible();
    await expect(live(page, LOGIN_REQUIRED)).toBeVisible();
    const before = (await entry(page)).value.cart;
    await page.reload(); await retained(page);
    expect((await entry(page)).value.cart).toEqual(before);
    await expect(live(page, LOGIN_REQUIRED)).toBeVisible();
    await h.hygiene(page);
  });

  test('US3.2 @focus B03 same-context noopener tabs keep independent edits across both reloads', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const other = await h.independent(); await cart(other);
    await expect(lines(other)).toHaveCount(0);
    await add(other, OTHER); await cart(other); await edit(other, OTHER, '7');
    await edit(page, PRODUCT, '4');
    await other.reload(); await page.reload();
    await expect(quantity(line(page, PRODUCT))).toHaveValue('4');
    await expect(quantity(line(page, OTHER))).toHaveValue('3');
    await expect(lines(other)).toHaveCount(1);
    await expect(quantity(line(other, OTHER))).toHaveValue('7');
    expect((await entry(page)).value.sessionId).not.toBe((await entry(other)).value.sessionId);
    await edit(other, OTHER, '8'); await page.reload();
    await expect(quantity(line(page, OTHER))).toHaveValue('3');
  });

  test('US3.3 @focus B04 normal page close then new independent session does not recover prior cart', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const previous = (await entry(page)).value;
    await page.close();
    const fresh = await h.independent(); await cart(fresh);
    await expect(lines(fresh)).toHaveCount(0);
    await expect(live(fresh, /Carrinho vazio/i)).toBeVisible();
    const records = await stored(fresh);
    expect(records.every(({ value }) => value.sessionId !== previous.sessionId &&
      value.attempts.length === 0 && value.cart.lines.length === 0)).toBe(true);
    await fresh.reload(); await expect(lines(fresh)).toHaveCount(0);
    // No storage clearing/context replacement; duplicate/restore are M, not exercised here.
  });

  test('US3.2 @focus B05 app links opening a new tab explicitly remove opener', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const safe = await page.getByRole('link').evaluateAll((links) => links.every((link) => {
      const a = link as HTMLAnchorElement;
      return a.target !== '_blank' || a.relList.contains('noopener') || a.relList.contains('noreferrer');
    }));
    expect(safe).toBe(true); // Conditional link policy; actual no-opener separation is B03.
  });

  test('US3.7 @focus B06 restored preview is stale and account binding does not restore login', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await seed(page);
    await refresh(page).click();
    await amount(main(page).getByLabel(/^Total de prévia$/i), '42[.,]50');
    await expect(live(page, /Prévia atualizada/i)).toBeVisible();
    await page.reload(); await retained(page);
    await expect(live(page, STALE)).toBeVisible();
    await expect(live(page, LOGIN_REQUIRED)).toBeVisible();
    expect((await entry(page)).value.cart.ownerSub).toBe(OWNER);
    // No future login/checkout call: their real consumer preconditions are B15–16.
  });

  for (const invalid of ['malformed', 'future-version'] as const) {
    test('US3.1 @focus B07 recovery blocks ' + invalid + ' without silently replacing the stored state', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
      const { key } = await entry(page);
      const raw = invalid === 'malformed' ? '{broken' : JSON.stringify({ ...envelope(), schemaVersion: 99 });
      await page.evaluate(({ key, raw }) => sessionStorage.setItem(key, raw), { key, raw });
      await page.reload();
      await expect(live(page, /Não foi possível recuperar|Recuperação.*bloqueada/i)).toBeVisible();
      expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe(raw);
      await expect(live(page, /Carrinho vazio/i)).toHaveCount(0);
      await noSuccess(page);
    });
  }

  test('US3.1 @focus T061 abandonment keeps keyboard focus and separates the buttons', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const { key } = await entry(page);
    const raw = '{broken';
    await page.evaluate(({ key, raw }) => sessionStorage.setItem(key, raw), { key, raw });
    await page.reload();

    const trigger = page.getByRole('button', { name: 'Abandonar estado local', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Abandonar o estado local desta aba?' });
    const cancel = dialog.getByRole('button', { name: 'Cancelar', exact: true });
    const abandon = dialog.getByRole('button', { name: 'Abandonar estado local e continuar', exact: true });
    await trigger.focus(); await page.keyboard.press('Enter');
    await expect(cancel).toBeFocused();

    await abandon.focus(); await page.keyboard.press('Tab');
    const forward = await cancel.evaluate(button => ({ focused: document.activeElement === button, active: document.activeElement?.tagName }));
    expect.soft(forward, 'Tab volta do último botão para Cancelar').toEqual({ focused: true, active: 'BUTTON' });
    await cancel.focus(); await page.keyboard.press('Shift+Tab');
    const backward = await abandon.evaluate(button => ({ focused: document.activeElement === button, active: document.activeElement?.tagName }));
    expect.soft(backward, 'Shift+Tab volta de Cancelar para o último botão').toEqual({ focused: true, active: 'BUTTON' });

    await cancel.focus();
    const adjacent = await abandon.elementHandle();
    const outline = await cancel.evaluate((button, next) => {
      const bounds = button.getBoundingClientRect(), neighbour = next.getBoundingClientRect();
      const style = getComputedStyle(button);
      const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const overlaps = bounds.left - reach < neighbour.right && bounds.right + reach > neighbour.left &&
        bounds.top - reach < neighbour.bottom && bounds.bottom + reach > neighbour.top;
      return { visible: button.matches(':focus-visible') && style.outlineStyle !== 'none' && reach > 0, overlaps };
    }, adjacent);
    expect.soft(outline, 'Contorno de Cancelar livre do botão vizinho').toEqual({ visible: true, overlaps: false });

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter'); await expect(cancel).toBeFocused(); await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    expect(await page.evaluate(key => sessionStorage.getItem(key), key)).toBe(raw);
    await page.keyboard.press('Enter'); await expect(cancel).toBeFocused(); await page.keyboard.press('Tab');
    await expect(abandon).toBeFocused(); await page.keyboard.press('Enter');
    await expect(live(page, /Carrinho vazio/i)).toBeVisible();
    await expect(main(page).getByRole('heading', { level: 1 })).toBeFocused();
    await noSuccess(page);
  });

  test('US3.4 @joint6 B08 uncertain attempt survives reload navigation and same-owner login without retry', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(0, 1);
    await h.open(); await seed(page, 'UNCERTAIN'); await recoveredUnknownNotice(page);
    await login(page); await snapshotVisible(page);
    await original(page, attempt('UNCERTAIN'));
    await nav(page).getByRole('link', { name: /^Catálogo$/i }).click();
    await page.goBack(); await cart(page); await unknownNotice(page);
    await page.reload(); await recoveredUnknownNotice(page);
    await original(page, attempt('UNCERTAIN')); await h.settle(page);
    await retained(page);
  });

  for (const state of ['PREPARED', 'IN_FLIGHT'] as const) {
    test('US3.5 @joint6 B09 reload resumes persisted ' + state + ' as uncertain without claiming not sent', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(0, 1);
      await h.open(); await seed(page, state); await recoveredUnknownNotice(page);
      await original(page, attempt(state)); await retained(page);
      await login(page); await snapshotVisible(page); await unknownNotice(page);
      await page.reload(); await original(page, attempt(state)); await recoveredUnknownNotice(page);
      // PREPARED is controlled storage input, not proof of interruption before a real socket call.
    });
  }

  test('US3.5 @joint6 B10 reload during an observed POST retains original snapshot and never resubmits', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 2); h.setOutcome('hold');
    await h.open(); await pair(page); await login(page);
    await confirm(page).click(); await expect.poll(() => h.of(page).posts).toBe(1);
    const pending = (await entry(page)).value.attempts[0];
    expect(pending).toBeDefined();
    if (!pending) throw new Error('F3_B_POST_WITHOUT_PERSISTED_ATTEMPT');
    expect(pending.ownerSub).toBe(OWNER);
    expect(pending.snapshot.items.map(({ productId, quantity }) => ({ productId, quantity })))
      .toEqual([{ productId: PRODUCT, quantity: 2 }, { productId: OTHER, quantity: 3 }]);
    await page.reload(); await recoveredUnknownNotice(page); await retained(page);
    await original(page, pending); h.releaseOrders('success');
    await login(page); await snapshotVisible(page); await h.settle(page);
    await original(page, pending); await noSuccess(page);
    expect(h.of(page).posts).toBe(1);
  });

  test('US3.2 @joint6 B11 confirmation in one tab never empties or confirms the independent tab', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 1);
    await h.open(); await pair(page);
    const other = await h.independent(); await pair(other);
    const before = (await entry(other)).value;
    await login(page); await confirm(page).click();
    await expect(live(page, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
    await expect(main(page)).toContainText(ORDER);
    await cart(page); await expect(lines(page)).toHaveCount(0);
    await retained(other); await noSuccess(other);
    expect((await entry(other)).value).toEqual(before);
    await other.reload(); await retained(other); await noSuccess(other);
    expect(h.of(other).posts).toBe(0); expect(h.of(other).logins).toBe(0);
    await add(other, OTHER); await cart(other);
    await expect(quantity(line(other, OTHER))).toHaveValue('4');
    await page.reload(); await expect(lines(page)).toHaveCount(0);
  });

  for (const response of ['hold', 'success'] as const) {
    test('US3.6 @joint6 B12 normal close after ' + response + ' discards only local session and sends no cancellation', async ({ page, baseURL }, info) => {
      const closingNotice = /(?:encerrar|fechar).*não.*(?:cancela|desfaz)|não.*(?:cancela|desfaz).*(?:encerrar|fechar)/i;
      const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); h.setOutcome(response);
      await h.open(); await pair(page); await login(page); await confirm(page).click();
      await expect.poll(() => h.of(page).posts).toBe(1);
      if (response === 'success') {
        await expect(live(page, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
        await expect(main(page)).toContainText(ORDER);
        await cart(page);
        await expect(main(page).getByText(closingNotice)).toBeVisible();
      } else {
        await h.settle(page); await unknownNotice(page);
        await expect(live(page, UNKNOWN).getByText(closingNotice)).toBeVisible();
      }
      const previous = (await entry(page)).value.sessionId;
      await page.close(); h.releaseOrders('success');
      const fresh = await h.independent(); await cart(fresh);
      await expect(lines(fresh)).toHaveCount(0); await noSuccess(fresh);
      expect((await stored(fresh)).every(({ value }) => value.sessionId !== previous && value.attempts.length === 0)).toBe(true);
      // Counter includes every write in the context. No DELETE/compensation is allowed.
      // Response fixture is not an independently observed commit. R must supply that proof.
    });
  }

  test('US3.6 @joint6 B13 deliberate discard warns without erasing the unresolved original attempt', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 2); h.setOutcome('abort');
    await h.open(); await pair(page); await login(page); await confirm(page).click();
    await unknownNotice(page);
    const previous = (await entry(page)).value.attempts[0];
    if (!previous) throw new Error('F3_B_MISSING_UNCERTAIN_ATTEMPT');
    const exit = nav(page).getByRole('button', { name: /^Sair$/i });
    await exit.click();
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
    await expect(dialog).toContainText(/descart/i);
    await expect(dialog).toContainText(/não.*(?:cancela|desfaz)/i);
    await dialog.getByRole('button', { name: /Cancelar/i }).click();
    await retained(page); await original(page, previous);
    await exit.click(); await dialog.getByRole('button', { name: 'Descartar carrinho e continuar', exact: true }).click();
    await cart(page); await expect(lines(page)).toHaveCount(0);
    await original(page, previous);
    await noSuccess(page);
    await expect(uncertainty(page)).toHaveCount(0); // No authenticated projection after logout.
    await page.reload(); await original(page, previous);
    await expect(main(page).getByRole('status', { name: RECOVERED_UNKNOWN })).toHaveCount(0);
    await login(page, false); await snapshotVisible(page); await unknownNotice(page);
    await expect(lines(page)).toHaveCount(0);
  });

  test('US3.3 @joint6 B14 normal close of a seeded uncertain session does not recover attempts in a fresh tab', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await seed(page, 'UNCERTAIN');
    await recoveredUnknownNotice(page); await original(page, attempt('UNCERTAIN'));
    await page.close(); const fresh = await h.independent(); await cart(fresh);
    await expect(lines(fresh)).toHaveCount(0); await expect(live(fresh, UNKNOWN)).toHaveCount(0);
    expect((await stored(fresh)).every(({ value }) => value.attempts.length === 0)).toBe(true);
    // No promise concerning duplicate-tab or session restore is inferred from normal newPage.
  });

  test('US3.7 @joint6 B15 reload requires fresh login and every current detail before a deliberate new POST', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 2);
    await h.open(); await pair(page); await login(page); await refresh(page).click();
    await expect(live(page, /Prévia atualizada/i)).toBeVisible();
    await page.reload(); await retained(page); await expect(live(page, LOGIN_REQUIRED)).toBeVisible();
    if (await confirm(page).isEnabled()) {
      await confirm(page).click();
      await expect(main(page).getByLabel(/^Nome(?: de usuário)?$/i)).toBeVisible();
      await expect(main(page).getByLabel(/^Senha$/i)).toHaveValue('');
    } else {
      await expect(confirm(page)).toBeDisabled(); // A disabled action plus the login notice is also a valid guard.
    }
    await h.settle(page);
    expect(h.of(page).posts).toBe(0);
    await login(page); expect(h.of(page).posts).toBe(0);
    h.setPrice('12.00'); h.setOutcome('hold');
    const gates = { [PRODUCT]: h.holdDetail(PRODUCT), [OTHER]: h.holdDetail(OTHER) };
    const a = h.of(page).a; const b = h.of(page).b;
    await confirm(page).click();
    await expect.poll(() => h.of(page).details).toBeGreaterThan(a + b);
    expect(h.of(page).posts).toBe(0); // Delayed real preflight must finish before transport.
    // Support serial or parallel detail reads; release whichever was requested first.
    const first = h.of(page).a > a ? PRODUCT : OTHER;
    const last = first === PRODUCT ? OTHER : PRODUCT;
    const deliveredBefore = h.delivered(first);
    gates[first]!.resolve();
    await expect.poll(() => h.delivered(first)).toBeGreaterThan(deliveredBefore);
    await expect.poll(() => last === PRODUCT ? h.of(page).a : h.of(page).b).toBeGreaterThan(last === PRODUCT ? a : b);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await checkoutUpdating(page);
    expect(h.of(page).posts).toBe(0); // One current detail is still unanswered.
    gates[last]!.resolve(); await expect.poll(() => h.of(page).posts).toBe(1);
    expect(h.of(page).a).toBeGreaterThan(a); expect(h.of(page).b).toBeGreaterThan(b);
    await amount(main(page).getByLabel(/^Total de prévia$/i), '46[.,]50');
    h.releaseOrders('success');
    await expect(live(page, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
    await amount(main(page).getByLabel(/^Total(?: do pedido)?$/i), '46[.,]50');
    await cart(page); await expect(lines(page)).toHaveCount(0);
  });

  test('US3.7 @joint6 B16 fresh login after reload cannot bypass failed current preview', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(0, 1);
    await h.open(); await seed(page); await retained(page); await login(page);
    h.failPreflight(true); const gate = h.holdReads(); const before = h.of(page).details;
    await confirm(page).click();
    await expect.poll(() => h.of(page).details).toBeGreaterThan(before);
    await checkoutUpdating(page);
    gate.resolve();
    await expect(live(page, /Prévia não atualizada|Falha.*prévia|Não foi possível atualizar/i)).toBeVisible();
    await retained(page); await noSuccess(page);
    await h.settle(page); expect(h.of(page).posts).toBe(0);
  });
});
