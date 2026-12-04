/**
 * T048 / authorship only: US6.1–11 B, no discovery or execution here.
 * F6 selects this entire file, WITHOUT stage tags. The existing US3/US4
 * @joint6 crossings stay in their original files and enter T049/C6 separately.
 * Real Vite document; controlled HTTP/UX clock/storage faults only. No SUT
 * imports, seeded attempts, HTML fixtures, conditional skips or substitute UI.
 * Context comes from metadata.apiContext, once per invocation: root or /api.
 * Each case is planned for controlled-chromium/firefox/webkit (retries: 0).
 * T051 semantic protocol extends US3: live named uncertainty notice, region
 * "Tentativa incerta"/"Resultado incerto" with owner/IDs/labelled quantities;
 * confirming again opens a named risk dialog explaining BOTH the possibly
 * created original order and another order from a new send. Cancelar (initial
 * focus), Escape and "Criar outro pedido"/"Enviar novo pedido" are explicit
 * decisions. Tests require focus containment/restoration, not a manual a11y pass.
 * Held physical responses are released before awaiting their delivery; UI
 * timeout is observed while they are STILL held. No networkidle or promise
 * depending on a withheld response is awaited to establish local uncertainty.
 * Own queries below are explicit harness support via browser fetch, NOT a new
 * app history screen or consumer reconciliation API. 008 Java guards are J/R.
 * Suppressed/controlled responses prove client effects only, NEVER Java commit,
 * rollback, cancellation, crash recovery or PostgreSQL/production behavior.
 * No HAR/trace/video/screenshots/storageState or sensitive assertion operands.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { isDeepStrictEqual as equal } from 'node:util';

const A = '9007199254740992', B = '9223372036854775807';
const P = '9223372036854775806', Q = '9007199254740993';
const OLD = '9223372036854775805', NEW = '9223372036854775804';
const NOW = Date.parse('2026-11-13T12:00:00Z'), CREATED = '2026-11-13T12:00:00.123Z';
const LOGIN = 'f6-browser-memory-account', PASSWORD = 'f6-browser-memory-password';
const IMAGE = 'https://images.invalid/f6.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
const UNKNOWN = /Resultado incerto|Resultado desconhecido|Não foi possível determinar/i;
type Owner = typeof A | typeof B;
type Cart = { cartId: string; revision: number; ownerSub: string | null; warnings: string[];
  lines: { productId: string; quantity: number; name: string }[] };
type Attempt = { attemptId: string; ownerSub: string; cartId: string; cartRevision: number;
  authEpoch: number; documentId: string; state: string; warnings: string[];
  snapshot: { ownerSub: string; items: { productId: string; quantity: number; name: string; unitPrice: string }[] };
  confirmation?: { id: string; accountId: string; total: string; items: unknown[] } };
type Envelope = { schemaVersion: number; cart: Cart; attempts: Attempt[] };
type Reply = { status: number; body: string; contentType?: string; abort?: boolean };
function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
function token(owner: Owner) {
  return Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ sub: owner, name: owner === A ? 'Conta F6 A' : 'Conta F6 B', roles: ['CLIENT'],
      iat: NOW / 1000, exp: NOW / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
}
function product(id: string, detail = false) {
  return '{"id":' + id + ',"name":"' + (id === P ? 'Composição original A' : 'Composição posterior') +
    '","image":"' + IMAGE + '","price":' + (id === P ? '10.00' : '7.50') +
    (detail ? ',"description":"Descrição F6","categories":[]' : '') + '}';
}
const postBody = (later = false) => '{"items":[{"productId":' + (later ? Q : P) + ',"quantity":' + (later ? '1' : '2') + '}]}';
function order(owner: Owner = A, id = OLD, later = false) {
  return '{"id":' + id + ',"accountId":' + owner + ',"createdAt":"' + CREATED + '","status":"WAITING_PAYMENT",' +
    '"items":[{"productId":' + (later ? Q : P) + ',"quantity":' + (later ? '1' : '2') +
    ',"unitPrice":"' + (later ? '7.50' : '12.00') + '","subtotal":"' + (later ? '7.50' : '24.00') +
    '"}],"total":"' + (later ? '7.50' : '24.00') + '"}';
}
const main = (p: Page) => p.getByRole('main');
const nav = (p: Page) => p.getByRole('navigation', { name: /Principal/i });
const confirm = (p: Page) => main(p).getByRole('button', { name: /Confirmar (?:compra|pedido)/i });
const live = (p: Page, text: RegExp) => main(p).getByRole('status').or(main(p).getByRole('alert')).filter({ hasText: text });
const uncertainty = (p: Page) => main(p).getByRole('region', { name: /Tentativa incerta|Resultado incerto/i });
const receipt = (p: Page) => main(p).getByRole('region', { name: /Confirmação do pedido/i });
const dialog = (p: Page) => p.getByRole('dialog').or(p.getByRole('alertdialog'));
const cartRows = (p: Page) => main(p).getByRole('article').or(main(p).getByRole('row'))
  .filter({ has: p.getByRole('button', { name: /Remover/i }) });
const cartRow = (p: Page, id: string) => cartRows(p).filter({ hasText: id });
const copy = <T,>(value: T): T => structuredClone(value);
async function guarded<T>(action: () => Promise<T>): Promise<T> {
  try { return await action(); } catch { throw new Error('F6_B_SENSITIVE_ACTION_FAILED'); }
}
async function stored(p: Page): Promise<Envelope> {
  const values = await p.evaluate(() => Object.values(sessionStorage).flatMap(text => {
    try { const value = JSON.parse(text); return value?.schemaVersion === 1 && value.cart && Array.isArray(value.attempts) ? [value] : []; }
    catch { return []; }
  }));
  expect(values.length === 1).toBe(true);
  if (values.length !== 1) throw new Error('F6_B_SESSION_UNAVAILABLE');
  return values[0] as Envelope; // Native parsing is safe only for the string-ID storage wire.
}
async function raw(p: Page) { return p.evaluate(() => sessionStorage.getItem('dscommerce.tab-session')); }
async function cart(p: Page) {
  await nav(p).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(main(p).getByRole('heading', { level: 1 })).toHaveText('Carrinho');
}
async function add(p: Page, id = P) {
  await nav(p).getByRole('link', { name: /^Catálogo$/i }).click();
  await main(p).getByRole('list', { name: /^Produtos$/i }).getByRole('article')
    .filter({ has: p.locator('a[href="#/products/' + id + '"]') }).getByRole('button', { name: /Adicionar ao carrinho/i }).click();
}
async function edit(p: Page, id: string, value: string) {
  const input = cartRow(p, id).getByLabel(/^Quantidade$/i); await input.fill(value); await input.press('Tab');
  await expect(input).toHaveValue(value);
}
async function refresh(p: Page) {
  await main(p).getByRole('button', { name: /Atualizar prévia/i }).click();
  await expect(live(p, /^Prévia atualizada/i)).toBeVisible();
}
function identity(a: Attempt) {
  const { state: _state, warnings: _warnings, confirmation: _confirmation, ...immutable } = a;
  return immutable;
}
async function retained(p: Page, previous: Attempt, unchanged = false) {
  const current = (await stored(p)).attempts.find(a => a.attemptId === previous.attemptId);
  expect(!!current && equal(identity(current), identity(previous))).toBe(true);
  if (!current) throw new Error('F6_B_ORIGINAL_ATTEMPT_MISSING');
  if (unchanged) expect(equal(current, previous)).toBe(true);
  expect(current.state === 'UNCERTAIN' && current.warnings.includes('OUTCOME_UNKNOWN') && current.confirmation === undefined).toBe(true);
  return copy(current);
}
async function noKnownOutcome(p: Page, original: Attempt) {
  // Both exclusions matter: a fabricated known refusal is not uncertainty.
  const current = (await stored(p)).attempts.find(a => a.attemptId === original.attemptId);
  expect(!!current && current.state !== 'CONFIRMED' && current.state !== 'REJECTED').toBe(true);
  await expect(receipt(p)).toHaveCount(0);
  await expect(live(p, /Pedido (?:criado|confirmado)|Compra concluída|Pedido recusado|Envio recusado/i)).toHaveCount(0);
  await expect(main(p).getByText(/Nenhum pedido foi (?:criado|registrado)|Pedido não existe|Não houve pedido|Pedido (?:foi )?cancelado|Rollback (?:realizado|concluído)/i)).toHaveCount(0);
}
async function unknown(p: Page, previous: Attempt) {
  await expect(live(p, UNKNOWN)).toBeVisible(); await expect(live(p, UNKNOWN)).toHaveAccessibleName(/\S/);
  await expect(live(p, UNKNOWN)).toContainText(/pode.*(?:criado|registrado)|não.*(?:sabe|possível determinar)/i);
  await noKnownOutcome(p, previous); await retained(p, previous);
  const region = uncertainty(p).filter({ hasText: previous.ownerSub }); await expect(region).toBeVisible();
  for (const item of previous.snapshot.items) {
    const line = region.getByRole('article').or(region.getByRole('row')).filter({ hasText: item.productId });
    await expect(line).toContainText(item.productId);
    await expect(line.getByText('Quantidade: ' + item.quantity, { exact: true })).toBeVisible();
    expect(await line.ariaSnapshot(), 'Rótulo e valor da quantidade juntos na árvore de acessibilidade')
      .toMatch(new RegExp('(?:paragraph|text): "?Quantidade: ' + item.quantity + '"?$', 'm'));
  }
}
async function kept(p: Page, expected: Cart) {
  expect(equal((await stored(p)).cart, expected)).toBe(true);
  for (const item of expected.lines) await expect(cartRow(p, item.productId).getByLabel(/^Quantidade$/i)).toHaveValue(String(item.quantity));
}

type Slot = { reply: Reply; owner: Owner; later: boolean; gate: ReturnType<typeof deferred>;
  done: ReturnType<typeof deferred>; started: boolean; released: boolean; abandoned: boolean; original?: Attempt };
async function controlled(p: Page, baseURL: string | undefined, info: TestInfo) {
  const context: unknown = info.config.metadata.apiContext;
  if (!baseURL || (context !== '' && context !== '/api') || !/^controlled-(?:chromium|firefox|webkit)$/.test(info.project.name))
    throw new Error('F6_B_PREPARATION_CONTEXT');
  const origin = new URL(baseURL).origin, secrets = [LOGIN, PASSWORD, token(A), token(B)];
  let loginOwner: Owner = A, expectedLogins = 0, logins = 0, posts = 0, expectedPosts = 1;
  let queries = 0, expectedQueries = 0, details = 0, unsafe = 0, unexpected = 0, leaks = 0, errors = 0, abortedPosts = 0;
  let failedPreflight = false, queryMode: 'matching' | 'empty' | 'forbidden' | 'failed' = 'matching';
  let foreign: string[] = [];
  const slots: Slot[] = [];
  const clean = (text: string) => secrets.every(s => !text.includes(s) && !text.includes(JSON.stringify(s).slice(1, -1)));
  p.on('console', message => { if (!clean(message.text()) || foreign.some(id => message.text().includes(id))) leaks++; });
  p.on('pageerror', error => { if (!clean(error.message) || foreign.some(id => error.message.includes(id))) leaks++; });
  p.on('requestfailed', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === context + '/orders') abortedPosts++;
  });
  await p.exposeBinding('__f6StorageLeak', () => { leaks++; });
  await p.addInitScript(values => {
    const w = window as unknown as { __f6Prepared: string[]; __f6Fault: { state: string; protectedId: string } | null;
      __f6FailedBefore: string | null; __f6StorageLeak: () => Promise<void> };
    w.__f6Prepared = []; w.__f6Fault = null; w.__f6FailedBefore = null;
    const native = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      const text = key + String(value);
      if (this === localStorage || values.some(s => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1))) ||
          /"(?:password|representation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(text)) void w.__f6StorageLeak();
      let envelope: { attempts?: { attemptId: string; state: string }[] } | undefined;
      try { if (this === sessionStorage && key === 'dscommerce.tab-session') envelope = JSON.parse(value); } catch { /* Observational only. */ }
      if (w.__f6Fault && envelope?.attempts?.some(a => a.attemptId !== w.__f6Fault!.protectedId && a.state === w.__f6Fault!.state)) {
        if (w.__f6FailedBefore === null) w.__f6FailedBefore = sessionStorage.getItem(key);
        throw new DOMException('Controlled storage limit', 'QuotaExceededError');
      }
      const result = native.call(this, key, value); // Forward real writes; never seed/replace consumer state.
      for (const a of envelope?.attempts ?? []) if (a.state === 'PREPARED') w.__f6Prepared.push(a.attemptId);
      return result;
    };
  }, secrets);
  await p.clock.install({ time: new Date(NOW) });
  const h = {
    posts: () => posts, queries: () => queries, details: () => details, aborted: () => abortedPosts,
    expectPosts(n: number) { expectedPosts = n; }, failPreflight() { failedPreflight = true; },
    protectForeign(original: Attempt | null) { foreign = original ? [A, OLD, original.attemptId] : []; },
    plan(reply: Reply = { status: 500, body: '{}' }, owner: Owner = A, later = false) {
      const slot: Slot = { reply, owner, later, gate: deferred(), done: deferred(), started: false, released: false, abandoned: false };
      slots.push(slot); return slot;
    },
    async open() { await p.goto('/#/catalog'); },
    async settle() { await p.clock.runFor(100); },
    async advance(ms = 31_000) { await p.clock.runFor(ms); },
    async release(slot: Slot, reply = slot.reply) {
      slot.reply = reply; slot.released = true; slot.gate.resolve(); // Release BEFORE awaiting delivery.
      // A preparation failure may leave a planned slot unrequested; cleanup
      // must not await a request that never started.
      if (slot.started) await slot.done.promise;
      await h.settle();
    },
    async login(owner: Owner = A) {
      loginOwner = owner; expectedLogins++;
      await nav(p).getByRole('link', { name: /^Entrar$/i }).click();
      await expect(main(p).getByLabel(/^Senha$/i)).toHaveAttribute('type', 'password');
      await guarded(() => main(p).getByLabel(/^Nome(?: de usuário)?$/i).fill(LOGIN));
      await guarded(() => main(p).getByLabel(/^Senha$/i).fill(PASSWORD));
      const response = p.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === context + '/login');
      await main(p).getByRole('button', { name: /^Entrar$/i }).click(); await (await response).finished(); await h.settle();
    },
    async ownQuery(mode: typeof queryMode) {
      queryMode = mode; const count = mode === 'matching' ? 2 : 1; expectedQueries += count;
      const ok = await guarded(() => p.evaluate(async input => {
        const list = await fetch(input.context + '/orders?page=0&size=12', {
          headers: { Authorization: 'Bearer ' + input.bearer }, credentials: 'omit', redirect: 'error',
        });
        const text = await list.text();
        if (input.mode === 'matching') {
          const detail = await fetch(input.context + '/orders/' + input.id, {
            headers: { Authorization: 'Bearer ' + input.bearer }, credentials: 'omit', redirect: 'error',
          });
          const body = await detail.text();
          return list.status === 200 && text.includes('"totalElements":1') && detail.status === 200 &&
            body.includes('"productId":' + input.product) && body.includes('"quantity":2');
        }
        return input.mode === 'empty' ? list.status === 200 && text.includes('"totalElements":0') :
          list.status === (input.mode === 'forbidden' ? 403 : 500);
      }, { context, mode, bearer: token(A), id: OLD, product: P }));
      expect(ok).toBe(true);
    },
    async hygiene() {
      const safe = await guarded(() => p.evaluate(values => {
        const texts = [location.href, document.documentElement.outerHTML, ...Object.keys(sessionStorage),
          ...Object.values(sessionStorage), ...Object.keys(localStorage), ...Object.values(localStorage)];
        return localStorage.length === 0 && texts.every(t => values.every(s => !t.includes(s) && !t.includes(JSON.stringify(s).slice(1, -1)))) &&
          !Object.values(sessionStorage).some(t => /"(?:password|representation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(t));
      }, secrets));
      expect(safe && leaks === 0).toBe(true);
    },
    async finish() {
      // Neutral cleanup does not manufacture a usable late confirmation.
      for (const slot of slots) if (!slot.released) await h.release(slot, { status: 500, body: '{}' });
      await h.hygiene();
      expect(unsafe === 0 && unexpected === 0 && errors === 0).toBe(true);
      expect(posts === expectedPosts && logins === expectedLogins && queries === expectedQueries).toBe(true);
    },
  };
  active = h;
  await p.route('**/*', async route => {
    let slot: Slot | undefined;
    try {
      const request = route.request(), url = new URL(request.url()), headers = await request.allHeaders();
      if (!clean(request.url()) || secrets.some(s => request.url().includes(encodeURIComponent(s))) ||
          foreign.some(id => request.url().includes(id))) leaks++;
      if (headers.cookie !== undefined || headers['idempotency-key'] !== undefined) unsafe++;
      const path = url.origin === origin && url.pathname.startsWith(context + '/') ? url.pathname.slice(context.length) : '';
      if (request.method() === 'POST' && path === '/login') {
        logins++;
        try { const input = JSON.parse(request.postData() ?? '');
          if (!equal(Object.keys(input).sort(), ['name', 'password']) || input.name !== LOGIN || input.password !== PASSWORD ||
              headers.authorization !== undefined || !headers['content-type']?.startsWith('application/json') || url.search) unsafe++;
        } catch { unsafe++; }
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ accessToken: token(loginOwner), tokenType: 'Bearer' }) }); return;
      }
      if (request.method() === 'POST' && path === '/orders') {
        slot = slots[posts++];
        if (!slot) { unexpected++; await route.abort(); return; }
        slot.started = true;
        if (headers.authorization !== 'Bearer ' + token(slot.owner) || request.postData() !== postBody(slot.later) ||
            !headers['content-type']?.startsWith('application/json') || url.search) unsafe++;
        const saved = await stored(p); slot.original = copy(saved.attempts.at(-1)!);
        const a = slot.original;
        const wasPrepared = await p.evaluate(id => (window as unknown as { __f6Prepared: string[] }).__f6Prepared.includes(id), a?.attemptId);
        if (!a || !wasPrepared || !['PREPARED', 'IN_FLIGHT'].includes(a.state) || a.ownerSub !== slot.owner ||
            !equal(a.snapshot, { ownerSub: slot.owner, items: [{ productId: slot.later ? Q : P,
              quantity: slot.later ? 1 : 2, name: slot.later ? 'Composição posterior' : 'Composição original A', unitPrice: slot.later ? '7.50' : '10.00' }] })) unsafe++;
        await slot.gate.promise;
        if (slot.reply.abort) await route.abort('failed');
        else await route.fulfill({ status: slot.reply.status, contentType: slot.reply.contentType ?? 'application/json', body: slot.reply.body });
        return;
      }
      if (request.method() !== 'GET') { unexpected++; await route.abort(); return; }
      if (path === '/orders' || path === '/orders/' + OLD) {
        queries++;
        if (headers.authorization !== 'Bearer ' + token(A) || path === '/orders' && url.search !== '?page=0&size=12' ||
            path !== '/orders' && url.search !== '') unsafe++;
        if (queryMode === 'forbidden' || queryMode === 'failed') {
          const status = queryMode === 'forbidden' ? 403 : 500;
          await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ status,
            error: status === 403 ? 'Forbidden' : 'Internal Server Error',
            message: status === 403 ? 'Order query not permitted' : 'Order query could not be completed', path: context + path }) }); return;
        }
        const body = path === '/orders' ? '{"content":' + (queryMode === 'empty' ? '[]' : '[{"id":' + OLD +
          ',"createdAt":"' + CREATED + '","status":"WAITING_PAYMENT","total":"24.00"}]') +
          ',"page":0,"size":12,"totalElements":' + (queryMode === 'empty' ? '0' : '1') + ',"totalPages":' + (queryMode === 'empty' ? '0' : '1') + '}' :
          '{"id":' + OLD + ',"createdAt":"' + CREATED + '","status":"WAITING_PAYMENT","total":"24.00",' +
          '"items":[{"productId":' + P + ',"productName":"Nome atual da consulta","quantity":2,"unitPrice":"12.00","subtotal":"24.00"}]}';
        await route.fulfill({ contentType: 'application/json', body }); return;
      }
      if (headers.authorization !== undefined) unsafe++;
      if (request.url() === IMAGE) { await route.fulfill({ contentType: 'image/png', body: PIXEL }); return; }
      if (path === '/products') {
        if ([...url.searchParams].some(([k, v]) => !(k === 'page' && v === '0' || k === 'size' && v === '12' || k === 'name' && v === ''))) unsafe++;
        await route.fulfill({ contentType: 'application/json', body: '{"content":[' + product(P) + ',' + product(Q) + '],"page":0,"size":12,"totalElements":2,"totalPages":1}' }); return;
      }
      if (path === '/products/' + P || path === '/products/' + Q) {
        details++; if (url.search) unsafe++;
        await route.fulfill({ status: failedPreflight ? 500 : 200, contentType: 'application/json',
          body: failedPreflight ? '{}' : product(path.slice('/products/'.length), true) }); return;
      }
      if (request.resourceType() === 'fetch' || request.resourceType() === 'xhr' || url.origin !== origin ||
          /^(?:\/api)?\/(?:products|orders|login|payments|categories|accounts)(?:\/|$)/.test(url.pathname)) {
        unexpected++; await route.abort(); return;
      }
      await route.continue(); // Real app/assets only; no HTML/provider substituted.
    } catch {
      if (!slot?.abandoned) errors++;
      try { await route.abort('failed'); } catch { /* Neutral counter; no payload/error logging. */ }
    } finally { slot?.done.resolve(); }
  });
  return h;
}
type Harness = Awaited<ReturnType<typeof controlled>>;
let active: Harness | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => { if (active) await active.finish(); });
async function ready(p: Page, h: Harness) {
  await h.open(); await add(p); await cart(p); await edit(p, P, '2'); await h.login(); await cart(p); await refresh(p);
}
async function sent(_p: Page, h: Harness, slot: Slot, n = 1) {
  await expect.poll(() => !!slot.original && h.posts() === n).toBe(true);
  if (!slot.original) throw new Error('F6_B_TRANSPORT_NOT_OBSERVED');
  return copy(slot.original);
}
async function timed(p: Page, h: Harness, slot: Slot) {
  const before = await sent(p, h, slot); await h.advance();
  // Still withheld: no await on route completion or physical request here.
  expect(!slot.released && h.aborted() === 0 && h.posts() === 1 && h.queries() === 0).toBe(true);
  await unknown(p, before); return retained(p, before);
}
async function risk(p: Page, h: Harness) {
  const before = h.posts(); await confirm(p).click();
  const d = dialog(p); await expect(d).toBeVisible(); await expect(d).toHaveAccessibleName(/\S/);
  await expect(d).toContainText(/anterior.*pode.*(?:criado|registrado)|pode.*(?:criado|registrado).*anterior/i);
  await expect(d).toContainText(/(?:novo|outro).*envio.*(?:criar|gerar).*outro pedido|(?:criar|gerar) outro pedido/i);
  const cancel = d.getByRole('button', { name: /^Cancelar$/i }); await expect(cancel).toBeFocused();
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i <= await d.getByRole('button').count(); i++) {
    await p.keyboard.press(key); expect(await d.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await h.settle(); expect(h.posts() === before).toBe(true); return d;
}
async function accept(d: Locator) { await d.getByRole('button', { name: /Criar outro pedido|Enviar novo pedido/i }).click(); await expect(d).toHaveCount(0); }
async function switchOwner(p: Page, h: Harness, owner: Owner) {
  await h.login(owner); const d = dialog(p); await expect(d).toBeVisible();
  if (owner === B) await expect(d).toContainText(/não.*(?:cancela|desfaz)/i);
  await d.getByRole('button', { name: /Descartar.*continuar/i }).click(); await expect(d).toHaveCount(0); await cart(p);
}
async function hiddenA(p: Page, h: Harness, original: Attempt) {
  const safe = await p.evaluate(ids => !ids.some(id => location.href.includes(id) || document.querySelector('main')?.textContent?.includes(id)),
    [A, P, OLD, original.attemptId, 'Composição original A']);
  expect(safe).toBe(true); await expect(uncertainty(p)).toHaveCount(0); await expect(receipt(p)).toHaveCount(0); await h.hygiene();
}
async function laterCart(p: Page) {
  await cart(p); await cartRow(p, P).getByRole('button', { name: /^Remover$/i }).click(); await add(p, Q); await cart(p);
}
async function newReceipt(p: Page, owner: Owner = A, later = false) {
  await expect(receipt(p)).toBeVisible();
  await expect(receipt(p).getByLabel(/^Identificador do pedido$/i)).toHaveText(NEW);
  await expect(receipt(p).getByLabel(/^Titular do pedido$/i)).toHaveText(owner);
  await expect(receipt(p).getByLabel(/^Total do pedido$/i)).toHaveText(later ? /^(?:R\$\s*)?7[.,]50$/ : /^(?:R\$\s*)?24[.,]00$/);
  const current = (await stored(p)).attempts.find(a => a.confirmation?.id === NEW);
  expect(current?.state === 'CONFIRMED' && current.ownerSub === owner && equal(current.confirmation?.items,
    [{ productId: later ? Q : P, quantity: later ? 1 : 2, unitPrice: later ? '7.50' : '12.00', subtotal: later ? '7.50' : '24.00' }])).toBe(true);
}

for (const failure of ['timeout', 'abort', 'network-interruption'] as const) {
  test('US6.1 B01 ' + failure + ' retains intent and excludes success AND known refusal without retry', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
    await confirm(page).click(); const original = await sent(page, h, slot), before = copy((await stored(page)).cart);
    if (failure === 'timeout') await timed(page, h, slot);
    else { if (failure === 'network-interruption') { slot.abandoned = true; await page.context().setOffline(true); }
      await h.release(slot, { status: 0, body: '', abort: true }); await unknown(page, original);
      if (failure === 'network-interruption') await page.context().setOffline(false);
    }
    await kept(page, before); await h.advance(); await unknown(page, original);
    expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
}
const invalid201 = [
  ['truncated', order().slice(0, -9)], ['unreadable', '<not-json>'],
  ['missing-owner', order().replace(',"accountId":' + A, '')], ['missing-items', order().replace(/,"items":\[.*?\]/, '')],
  ['foreign-owner', order(B)], ['different-items', order(A, OLD, true)],
  ['invalid-arithmetic', order().replace('"total":"24.00"', '"total":"23.99"')],
] as const;
for (const [variant, body] of invalid201) {
  test('US6.2 B02 unusable 201 ' + variant + ' is UNCERTAIN, never success or REJECTED', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan({ status: 201, body });
    await confirm(page).click(); const original = await sent(page, h, slot), before = copy((await stored(page)).cart);
    await h.release(slot); await unknown(page, original); await kept(page, before); await h.advance(); await noKnownOutcome(page, original);
    expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
}
for (const contentType of ['application/json', 'text/html'] as const) {
  test('US6.3 B03 physical outcome unknown 500 ' + contentType + ' is not a known refusal', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h);
    const slot = h.plan({ status: 500, contentType, body: contentType === 'application/json' ? '{}' : '<h1>Unavailable</h1>' });
    await confirm(page).click(); const original = await sent(page, h, slot), before = copy((await stored(page)).cart);
    await h.release(slot); await unknown(page, original); await kept(page, before); await h.advance(); await noKnownOutcome(page, original);
  });
}
test('US6.4 B04 suppressed response produces uncertainty and zero compensation (client proof only)', async ({ page, baseURL }, info) => {
  const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
  await confirm(page).click(); const original = await timed(page, h, slot), before = copy((await stored(page)).cart);
  await h.advance(60_000); await kept(page, before); await retained(page, original, true); await unknown(page, original);
  expect(!slot.released && h.aborted() === 0 && h.posts() === 1 && h.queries() === 0).toBe(true);
  // All mutations except planned POST /login and /orders are rejected by the harness.
  // A withheld response is NOT an independently observed Java commit (R remains).
});
for (const event of ['reload', 'back', 'same-owner-login', 'network-return', 'screen-remount'] as const) {
  test('US6.5 B05 ' + event + ' never resends or drops the original warning and snapshot', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
    await confirm(page).click(); const original = await timed(page, h, slot), before = copy((await stored(page)).cart);
    if (event === 'reload') { slot.abandoned = true; await page.reload(); await cart(page); await h.login(); await cart(page); }
    if (event === 'back') { await nav(page).getByRole('link', { name: /^Catálogo$/i }).click(); await page.goBack(); await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Carrinho'); }
    if (event === 'same-owner-login') { await h.login(); await cart(page); }
    if (event === 'network-return') { slot.abandoned = true; await page.context().setOffline(true); await page.context().setOffline(false); await page.evaluate(() => { window.dispatchEvent(new Event('online')); }); }
    if (event === 'screen-remount') { await nav(page).getByRole('link', { name: /^Catálogo$/i }).click(); await cart(page); }
    await h.advance(); await kept(page, before); await retained(page, original, true); await unknown(page, original);
    expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
}
for (const query of ['matching', 'empty', 'forbidden', 'failed'] as const) {
  test('US6.6 B06 explicit own query ' + query + ' does not correlate or resolve the attempt', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
    await confirm(page).click(); const original = await timed(page, h, slot), before = copy(await stored(page));
    expect(h.queries() === 0).toBe(true); await h.ownQuery(query); await h.advance();
    expect(equal(await stored(page), before) && h.posts() === 1 && h.queries() === (query === 'matching' ? 2 : 1)).toBe(true);
    await unknown(page, original); await expect(main(page).getByText(/Consulta.*(?:comprova|confirma).*pedido|Pedido identificado pela consulta/i)).toHaveCount(0);
  });
}
for (const width of [1280, 320] as const) for (const decision of ['button', 'escape'] as const) {
  test('US6.7 B07 cancel via ' + decision + ' at viewport ' + width + ' preserves storage and restores focus without POST', async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 720 });
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
    await confirm(page).click(); const original = await timed(page, h, slot), before = copy(await stored(page));
    const d = await risk(page, h);
    expect(await d.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (decision === 'escape') await page.keyboard.press('Escape'); else await d.getByRole('button', { name: /^Cancelar$/i }).click();
    await expect(d).toHaveCount(0); await expect(confirm(page)).toBeFocused(); await h.settle();
    expect(equal(await stored(page), before) && h.posts() === 1 && h.queries() === 0).toBe(true); await unknown(page, original);
  });
}
for (const impediment of ['expired', 'empty', 'preflight'] as const) {
  test('US6.7 B08 risk acceptance cannot bypass current ' + impediment, async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
    await confirm(page).click(); const original = await timed(page, h, slot), before = copy((await stored(page)).cart);
    const d = await risk(page, h);
    if (impediment === 'expired') await page.clock.fastForward(3_601_000);
    if (impediment === 'preflight') h.failPreflight();
    // Empty is established through normal UI before reopening a decision, not
    // by editing the envelope under a modal. No assumption of an enabled action.
    if (impediment === 'empty') {
      await d.getByRole('button', { name: /^Cancelar$/i }).click();
      await cartRow(page, P).getByRole('button', { name: /^Remover$/i }).click();
      await expect(cartRows(page)).toHaveCount(0);
      if (await confirm(page).isEnabled()) { const emptyRisk = await risk(page, h); await accept(emptyRisk); }
      else await expect(confirm(page)).toBeDisabled();
    } else await accept(d);
    await h.settle(); expect(h.posts() === 1 && h.queries() === 0).toBe(true); await retained(page, original, true);
    const current = await stored(page);
    expect(current.attempts.length === 1 && (impediment === 'empty' ? current.cart.lines.length === 0 : equal(current.cart, before))).toBe(true);
    await expect(live(page, /Entrar|Autenti|Login|vazio|Prévia não atualizada|Falha.*prévia|Não foi possível atualizar/i)).toBeVisible();
    await noKnownOutcome(page, original);
  });
}
test('US6.7 US6.8 B09 equal deliberate POST uses a new identity and keeps the earlier UNCERTAIN record', async ({ page, baseURL }, info) => {
  const h = await controlled(page, baseURL, info); h.expectPosts(2); await ready(page, h); const first = h.plan();
  await confirm(page).click(); const original = await timed(page, h, first), reads = h.details();
  const second = h.plan({ status: 201, body: order(A, NEW) }); const d = await risk(page, h); await accept(d);
  const current = await sent(page, h, second, 2);
  expect(current.attemptId !== original.attemptId && equal(current.snapshot, original.snapshot) && h.details() > reads).toBe(true);
  await retained(page, original, true); await h.release(second); await newReceipt(page); await retained(page, original, true);
  expect((await stored(page)).cart.lines.length === 0).toBe(true);
  await cart(page); await expect(uncertainty(page)).toBeVisible();
  await expect(uncertainty(page)).toContainText(A); await expect(uncertainty(page)).toContainText(P);
  await expect(uncertainty(page).getByText('Quantidade: 2', { exact: true })).toBeVisible(); await retained(page, original, true);
});
for (const phase of ['in-flight', 'uncertain'] as const) {
  test('US6.9 US6.10 B10 A to B during ' + phase + ' protects B from the held A response', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan({ status: 201, body: order() });
    await confirm(page).click(); const original = phase === 'uncertain' ? await timed(page, h, slot) : await sent(page, h, slot);
    await switchOwner(page, h, B); h.protectForeign(original); await add(page, Q); await cart(page); const cartB = copy((await stored(page)).cart);
    expect(cartB.ownerSub === B && cartB.lines[0]?.productId === Q).toBe(true); await hiddenA(page, h, original);
    if (phase === 'in-flight') {
      // Native activation respects disabled. Do not wait for a repeated confirm
      // operation while the physical original response is retained.
      await confirm(page).evaluate(el => (el as HTMLButtonElement).click()); await h.settle();
      expect(h.posts() === 1 && h.queries() === 0 && !slot.released).toBe(true);
    }
    await h.release(slot); await h.advance(); await kept(page, cartB); await hiddenA(page, h, original); await noKnownOutcome(page, original);
    await retained(page, original); expect(h.posts() === 1 && h.queries() === 0).toBe(true);
  });
}
test('US6.10 B11 foreign projection hides A, direct old route is protected, reauth A restores only its record', async ({ page, baseURL }, info) => {
  const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan();
  await confirm(page).click(); const original = await timed(page, h, slot);
  await switchOwner(page, h, B); h.protectForeign(original); await add(page, Q); await cart(page); await hiddenA(page, h, original); await noKnownOutcome(page, original);
  const cartB = copy((await stored(page)).cart);
  await page.goto('/#/confirmation/' + encodeURIComponent(original.attemptId));
  // The local routing key itself is allowed in this explicit URL; no A data is.
  expect(await main(page).evaluate((el, ids) => !ids.some(id => el.textContent?.includes(id)), [A, P, OLD, 'Composição original A'])).toBe(true);
  await expect(receipt(page)).toHaveCount(0); await expect(uncertainty(page)).toHaveCount(0);
  await cart(page); await kept(page, cartB); await retained(page, original, true);
  h.protectForeign(null); await switchOwner(page, h, A); await unknown(page, original); await retained(page, original, true);
  expect((await stored(page)).cart.lines.length === 0 && h.posts() === 1 && h.queries() === 0).toBe(true);
});
for (const owner of [A, B] as const) for (const timing of ['before-new-result', 'after-new-result'] as const) {
  test('US6.8 US6.9 US6.10 US6.11 B12 old response ' + timing + ' with ' + (owner === A ? 'same-A' : 'B') + ' cannot clear a later cart or replace the new receipt', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectPosts(2); await ready(page, h);
    const applicationCompletion = { originalHandled: false };
    const releaseObserved = async (slot: Slot) => {
      if (slot === first) expect(applicationCompletion.originalHandled, 'F6_B12_APPLICATION_RESULT_PREMATURE').toBe(false);
      // Register before release; the exact body distinguishes old P from new Q.
      const received = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).pathname === info.config.metadata.apiContext + '/orders' &&
        response.request().postData() === postBody(slot.later));
      slot.released = true; slot.gate.resolve();
      await slot.done.promise; await (await received).finished();
      if (slot === first) {
        // Only the application completion notification below can satisfy this
        // barrier. The deadline fails preparation; it never grants success.
        await expect.poll(() => applicationCompletion.originalHandled, {
          message: 'F6_B12_PREPARATION_APPLICATION_RESULT_BARRIER_MISSING', timeout: 5_000,
        }).toBe(true);
      }
      // Rendering follows the old application's completion signal, never
      // substitutes for it. No await of a shared confirm() observation.
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    };
    const first = h.plan({ status: 201, body: order() }); await confirm(page).click();
    const originalHandle = await sent(page, h, first);
    // T048 test-first contract; T052 supplies the emitter, T053 proves its
    // ordering. Opt-in, passive, main-document notification with no secrets.
    // Notify ONLY after full response handling, guards and state/UI publication,
    // including ignored results, with no remaining treatment continuation.
    // Emit the processed handle's IDs, not the currently active/new attempt's
    // or this observer's IDs. Timeout/body/network completion is not this phase.
    await page.exposeBinding('__f6B12ResultHandled', ({ frame }, value: unknown) => {
      if (frame !== page.mainFrame() || value === null || typeof value !== 'object' || Array.isArray(value)) return;
      const detail = value as Record<string, unknown>;
      if (!equal(Object.keys(detail).sort(), ['attemptId', 'documentId', 'phase', 'version'])) return;
      if (detail.version === 1 && detail.phase === 'APPLICATION_RESULT_HANDLED' &&
          detail.attemptId === originalHandle.attemptId && detail.documentId === originalHandle.documentId) {
        applicationCompletion.originalHandled = true;
      }
    }); // Armed before the UX timeout, the new confirmation and old-response release.
    const original = await timed(page, h, first);
    if (owner === B) { await switchOwner(page, h, B); h.protectForeign(original); await add(page, Q); await cart(page); }
    else await laterCart(page);
    const second = h.plan({ status: 201, body: order(owner, NEW, true) }, owner, true); await accept(await risk(page, h));
    const current = await sent(page, h, second, 2), nextCart = copy((await stored(page)).cart);
    expect(current.attemptId !== original.attemptId && current.ownerSub === owner).toBe(true);
    if (timing === 'before-new-result') {
      await releaseObserved(first); await kept(page, nextCart); await noKnownOutcome(page, original);
      expect((await stored(page)).attempts.find(a => a.attemptId === current.attemptId)?.state === 'IN_FLIGHT').toBe(true);
    }
    await releaseObserved(second); await newReceipt(page, owner, true);
    const receiptBefore = await receipt(page).innerText(), saved = copy((await stored(page)).attempts.find(a => a.attemptId === current.attemptId));
    await add(page, Q); await cart(page); const postPurchase = copy((await stored(page)).cart);
    expect(postPurchase.ownerSub === owner && postPurchase.lines.length === 1 && postPurchase.lines[0]?.quantity === 1).toBe(true);
    if (timing === 'after-new-result') {
      // Mount the new receipt BEFORE the old response; do not repair its
      // presentation by navigating again after the late callback.
      await page.goto('/#/confirmation/' + encodeURIComponent(current.attemptId)); await newReceipt(page, owner, true);
      await releaseObserved(first);
      await newReceipt(page, owner, true);
      expect(await receipt(page).innerText() === receiptBefore).toBe(true);
      expect(await main(page).evaluate((el, id) => !el.textContent?.includes(id), OLD)).toBe(true);
      expect(equal((await stored(page)).cart, postPurchase)).toBe(true);
      await retained(page, original, true);
      expect(equal((await stored(page)).attempts.find(a => a.attemptId === current.attemptId), saved)).toBe(true);
      await cart(page); // Only after the late-response UI and storage assertions.
    }
    await kept(page, postPurchase); await retained(page, original, true);
    expect(equal((await stored(page)).attempts.find(a => a.attemptId === current.attemptId), saved)).toBe(true);
    await page.goto('/#/confirmation/' + encodeURIComponent(current.attemptId)); await newReceipt(page, owner, true);
    expect(await receipt(page).innerText() === receiptBefore).toBe(true); expect(h.posts() === 2 && h.queries() === 0).toBe(true);
    if (owner === B) expect(await main(page).evaluate((el, ids) => !ids.some(id => el.textContent?.includes(id)), [A, P, OLD, original.attemptId])).toBe(true);
  });
}
test('US6.11 B15 usable late response in the untouched original context resolves only its own record', async ({ page, baseURL }, info) => {
  const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan({ status: 201, body: order() });
  await confirm(page).click(); const original = await timed(page, h, slot); await h.release(slot);
  await expect(receipt(page)).toBeVisible(); await expect(receipt(page).getByLabel(/^Identificador do pedido$/i)).toHaveText(OLD);
  await expect(receipt(page).getByLabel(/^Titular do pedido$/i)).toHaveText(A);
  await expect(receipt(page).getByLabel(/^Total do pedido$/i)).toHaveText(/^(?:R\$\s*)?24[.,]00$/);
  const records = (await stored(page)).attempts, current = records.find(a => a.attemptId === original.attemptId);
  expect(records.length === 1 && (await stored(page)).cart.lines.length === 0 && !!current && equal(identity(current), identity(original)) && current.state === 'CONFIRMED' &&
    current.confirmation?.id === OLD && current.confirmation.total === '24.00' && equal(current.confirmation.items,
      [{ productId: P, quantity: 2, unitPrice: '12.00', subtotal: '24.00' }]) && h.posts() === 1 && h.queries() === 0).toBe(true);
});
test('US6.11 B13 a revised cart survives an old response without a new send', async ({ page, baseURL }, info) => {
  const h = await controlled(page, baseURL, info); await ready(page, h); const slot = h.plan({ status: 201, body: order() });
  await confirm(page).click(); const original = await timed(page, h, slot); await edit(page, P, '3');
  const revised = copy((await stored(page)).cart); expect(revised.revision > original.cartRevision).toBe(true);
  await h.release(slot); await kept(page, revised); await retained(page, original, true); await noKnownOutcome(page, original);
});
for (const phase of ['PREPARED', 'UNCERTAIN', 'CONFIRMED'] as const) {
  test('US6.1 US6.5 US6.7 B14 failed ' + phase + ' persistence blocks without deleting the earlier uncertainty', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectPosts(phase === 'PREPARED' ? 1 : 2); await ready(page, h);
    const first = h.plan(); await confirm(page).click(); const original = await timed(page, h, first);
    await h.release(first, { status: 500, body: '{}' }); await retained(page, original, true);
    await page.evaluate(input => {
      (window as unknown as { __f6Fault: unknown }).__f6Fault = input;
    }, { state: phase, protectedId: original.attemptId });
    const second = phase === 'PREPARED' ? undefined : h.plan({ status: 201, body: order(A, NEW) });
    await accept(await risk(page, h));
    if (second) {
      await sent(page, h, second, 2);
      if (phase === 'UNCERTAIN') await h.advance(); else await h.release(second);
    }
    await expect(live(page, /armazenamento|preservar.*sessão|recuperação.*bloquead|sessão.*bloquead/i)).toBeVisible();
    const atFailure = await page.evaluate(() => (window as unknown as { __f6FailedBefore: string | null }).__f6FailedBefore);
    expect(atFailure !== null && await raw(page) === atFailure).toBe(true); await retained(page, original, true);
    await expect(confirm(page)).toBeDisabled(); await confirm(page).evaluate(el => (el as HTMLButtonElement).click()); await h.advance();
    expect(await raw(page) === atFailure && h.posts() === (phase === 'PREPARED' ? 1 : 2) && h.queries() === 0).toBe(true);
    await expect(receipt(page)).toHaveCount(0);
    if (second && !second.released) await h.release(second, { status: 500, body: '{}' });
    expect(await raw(page) === atFailure).toBe(true);
  });
}
