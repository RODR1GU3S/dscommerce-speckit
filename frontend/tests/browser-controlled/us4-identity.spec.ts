/**
 * T032 authorship only: B / US4.1–12; no discovery, execution or RED/GREEN.
 * Sources: spec US4, validation-matrix, tasks stage convention, consumer-behavior,
 * api-consumption ASCII grammar/D009-01 and data-model. T031 remains unchanged.
 * Real Vite document and application; only HTTP and the UX clock are controlled.
 * No production import, injected application, coordinator or checkout substitute.
 * Test-first semantic UI protocol for T037: F3 navigation/cart/owner labels;
 * Nome / Senha; explicitly labelled Representação JSON ASCII da senha mode and
 * masked input; Modo comum and Cancelar login actions; associated errors/instructions; discard
 * dialog with Cancelar and explicit Descartar… action. Modal keyboard containment
 * and return to its initiating control are observable requirements, not shims.
 * After acceptance, an existing initiator regains focus; if it was removed,
 * test-first destinations are Entrar after logout and Carrinho h1 after switch.
 * @focus is C4; @cp5 performs actual UI checkout against controlled HTTP (C5);
 * @joint6 changes context during a real consumer POST/uncertainty (C6).
 * Each title maps matrix ID + exactly one stage tag to assertions below.
 * Keyboard ASCII and synthetic ClipboardEvent/DataTransfer are separate cases.
 * Neither proves native clipboard or the password received by Java (M/R).
 * Password/representation/headers never become assertion operands or test names.
 * Secret-bearing Playwright actions are caught and replaced with fixed errors;
 * memory-only HTTP comparisons and leak observers emit booleans/counters only.
 * No trace, HAR, screenshot, video, storageState or request/console dumps.
 * Missing future UI is preparation blocked at T033, never functional RED.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { isDeepStrictEqual } from 'node:util';

const A = '9007199254740992';
const B = '9007199254740993';
const MAX = '9223372036854775807';
const PRODUCT = '9223372036854775806';
const OTHER = '9223372036854775804';
const ORDER = '9223372036854775805';
const NAME = '  Conta e\u0301  ';
const PASSWORD = 'public-f4-only-password';
const NOW = Date.parse('2026-11-06T12:00:00Z');
const IMAGE = 'https://images.invalid/f4.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
const main = (p: Page) => p.getByRole('main');
const nav = (p: Page) => p.getByRole('navigation', { name: /Principal/i });
const owner = (p: Page) => main(p).getByLabel(/Titular do carrinho/i);
const rows = (p: Page) => main(p).getByRole('article').or(main(p).getByRole('row'))
  .filter({ has: p.getByRole('button', { name: /Remover/i }) });
const confirm = (p: Page) => main(p).getByRole('button', { name: /Confirmar (?:compra|pedido)/i });
const exit = (p: Page) => nav(p).getByRole('button', { name: /^Sair$/i });
const submit = (p: Page) => main(p).getByRole('button', { name: /^Entrar$/i });
const common = (p: Page) => main(p).getByLabel(/^Senha$/i);
const representation = (p: Page) => main(p).getByLabel(/^Representação JSON ASCII da senha$/i);
const alternate = (p: Page) => main(p).getByRole('button', { name: /Usar representação JSON ASCII/i });
const normal = (p: Page) => main(p).getByRole('button', { name: /(?:Usar )?modo comum/i });
const live = (p: Page, text: RegExp) => main(p).getByRole('status').or(main(p).getByRole('alert')).filter({ hasText: text });
const dialog = (p: Page) => p.getByRole('dialog').or(p.getByRole('alertdialog'));
const STALE = /Prévia (?:ainda )?não atualizada|Prévia desatualizada/i;
const EXPIRED = /(?:Entrar|Autenti|Login).*confirmar|confirmar.*(?:entrar|autenti|login)|autenticação.*expir/i;
const UNKNOWN = /Resultado incerto|Resultado desconhecido|Não foi possível determinar/i;

function jwt(sub: unknown, now: number, extra = {}) {
  return Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ sub, name: 'Mesmo rótulo', iat: now / 1000,
      exp: now / 1000 + 3600, ...extra })).toString('base64url') + '.Zml4dHVyZQ';
}
function product(detail = false, id = PRODUCT) {
  return '{"id":' + id + ',"name":' + JSON.stringify(id === PRODUCT ? 'Produto F4' : 'Produto distinto B') + ',"image":' + JSON.stringify(IMAGE) +
    ',"price":10.00' + (detail ? ',"description":"Descrição F4","categories":[]' : '') + '}';
}
function order(sub: string) {
  return '{"id":' + ORDER + ',"accountId":' + sub + ',"createdAt":"2026-11-06T12:00:00Z",' +
    '"status":"WAITING_PAYMENT","items":[{"productId":' + PRODUCT +
    ',"quantity":2,"unitPrice":"10.00","subtotal":"20.00"}],"total":"20.00"}';
}
function confirmation(sub: string) {
  return { id: ORDER, accountId: sub, createdAt: '2026-11-06T12:00:00Z', status: 'WAITING_PAYMENT',
    items: [{ productId: PRODUCT, quantity: 2, unitPrice: '10.00', subtotal: '20.00' }], total: '20.00' };
}
type Attempt = { attemptId: string; ownerSub: string; state: string;
  snapshot: { ownerSub: string; items: unknown[] }; warnings: string[]; confirmation?: unknown };
type Envelope = { cart: { cartId: string; ownerSub: string | null; lines: unknown[]; warnings: string[] };
  attempts: Attempt[] };
async function stored(p: Page): Promise<Envelope> {
  // Only session wire JSON: IDs/money are strings, no lossy API response parsing.
  const records = await p.evaluate(() => Object.values(sessionStorage).flatMap(text => {
    try { const v = JSON.parse(text); return v?.schemaVersion === 1 && v.cart && Array.isArray(v.attempts) ? [v] : []; }
    catch { return []; }
  }));
  expect(records.length).toBe(1);
  return records[0] as Envelope; // Fresh deserialization: detached preservation oracle.
}
async function cart(p: Page) {
  await nav(p).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(main(p).getByRole('heading', { level: 1 })).toHaveText('Carrinho');
}
async function add(p: Page, id = PRODUCT) {
  await nav(p).getByRole('link', { name: /^Catálogo$/i }).click();
  await main(p).getByRole('list', { name: /^Produtos$/i }).getByRole('article')
    .filter({ has: p.locator('a[href="#/products/' + id + '"]') })
    .getByRole('button', { name: /Adicionar ao carrinho/i }).click();
  await cart(p);
}
async function pair(p: Page) {
  await add(p);
  const quantity = rows(p).getByLabel(/^Quantidade$/i);
  await quantity.fill('2'); await quantity.press('Tab');
  await expect(quantity).toHaveValue('2');
}
async function kept(p: Page, before: Envelope['cart']) {
  await cart(p);
  expect(isDeepStrictEqual((await stored(p)).cart, before)).toBe(true);
  await expect(rows(p)).toHaveCount(1);
  await expect(rows(p).getByLabel(/^Quantidade$/i)).toHaveValue('2');
}
async function noSuccess(p: Page) {
  await expect(live(p, /Pedido (?:criado|confirmado)|Compra concluída/i)).toHaveCount(0);
  expect(await main(p).evaluate((el, id) => !el.textContent?.includes(id), ORDER)).toBe(true);
}
async function foreignHidden(p: Page) {
  await noSuccess(p);
  // B's new line uses OTHER. A's product/name are now private canaries as well
  // as owner/order IDs, even if a broken projection removes or relabels owner.
  expect(await p.evaluate(markers => {
    const text = (document.body.textContent ?? '') + document.documentElement.outerHTML;
    return markers.every(marker => !text.includes(marker));
  }, [A, ORDER, PRODUCT, 'Produto F4'])).toBe(true);
  await expect(main(p).getByRole('region', { name: /Tentativa incerta|Resultado incerto|Confirmação do pedido/i })).toHaveCount(0);
}
async function soleAttempt(p: Page, original: Attempt): Promise<Attempt> {
  const records = (await stored(p)).attempts;
  // Retaining the original does not permit a second, relabelled B copy.
  expect(records.length === 1 && records[0]?.attemptId === original.attemptId &&
    records[0]?.ownerSub === A && isDeepStrictEqual(records[0]?.snapshot, original.snapshot)).toBe(true);
  const record = records[0];
  if (!record) throw new Error('F4_B_ORIGINAL_ATTEMPT_MISSING');
  return record;
}
async function guarded<T>(action: () => Promise<T>): Promise<T> {
  try { return await action(); } catch { throw new Error('F4_B_SECRET_ACTION_FAILED'); }
}
async function input(target: Locator, value: string, keyboard = false) {
  await guarded(async () => {
    await target.focus();
    if (keyboard) await target.pressSequentially(value);
    else await target.fill(value);
  });
}
async function syntheticPaste(target: Locator, text: string): Promise<{ constructorExact: boolean; explicitPayload: boolean; delivered: boolean }> {
  await target.focus();
  return await guarded(() => target.evaluate((el, value) => {
    const data = new DataTransfer(); data.setData('text/plain', value);
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    const constructorExact = event.clipboardData?.getData('text/plain') === value;
    // This is explicitly synthetic input. Firefox may copy a different payload
    // in the native constructor; supply the genuine DataTransfer on this event,
    // never mutate the input, application buffers, or native clipboard.
    if (!constructorExact) Object.defineProperty(event, 'clipboardData', { value: data });
    if (event.isTrusted || event.clipboardData?.getData('text/plain') !== value) throw new Error('F4_B_SYNTHETIC_PREPARATION');
    let delivered = false;
    const observe = (received: Event) => {
      delivered = received instanceof ClipboardEvent && !received.isTrusted &&
        received.clipboardData?.getData('text/plain') === value;
    };
    el.addEventListener('paste', observe, { capture: true, once: true });
    el.dispatchEvent(event); // Consumer handles raw received data; no test-side mutation of .value.
    el.removeEventListener('paste', observe, true);
    if (!delivered) throw new Error('F4_B_SYNTHETIC_DELIVERY');
    return { constructorExact, explicitPayload: !constructorExact, delivered };
  }, text));
}
async function openLogin(p: Page) {
  await nav(p).getByRole('link', { name: /^Entrar$/i }).click();
  await expect(common(p)).toHaveAttribute('type', 'password');
  await expect(common(p)).toHaveAccessibleName(/^Senha$/i);
}
async function credentials(p: Page, password = PASSWORD, name = NAME) {
  await input(main(p).getByLabel(/^Nome(?: de usuário)?$/i), name);
  await input(common(p), password);
}
async function signIn(p: Page, password = PASSWORD, name = NAME) {
  await openLogin(p); await credentials(p, password, name);
  const received = p.waitForResponse(r => new URL(r.url()).pathname.endsWith('/login') && r.request().method() === 'POST');
  await submit(p).click(); await (await received).finished(); await p.clock.runFor(50);
}
async function bound(p: Page, sub = A) {
  await expect(exit(p)).toBeVisible(); await cart(p); await expect(owner(p)).toHaveText(sub);
}
async function blank(target: Locator) {
  expect(await target.evaluate(el => (el as HTMLInputElement).value === '' &&
    !(el as HTMLInputElement).getAttribute('value'))).toBe(true);
}
async function associated(target: Locator) {
  expect(await target.evaluate(el => {
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    return ids.length > 0 && ids.every(id => !!document.getElementById(id)?.textContent?.trim());
  })).toBe(true);
}
async function notice(p: Page, trigger: Locator, accept: boolean, sent = false) {
  const d = dialog(p);
  await expect(d).toBeVisible(); await expect(d).toHaveAccessibleName(/\S/);
  await expect(d).toContainText(/descart/i);
  if (sent) await expect(d).toContainText(/não.*(?:cancela|desfaz)/i);
  // Initial focus and both directions remain inside the modal, including wrap.
  expect(await d.evaluate(el => el.contains(document.activeElement))).toBe(true);
  const controls = await d.getByRole('button').count();
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i <= controls; i++) {
    await p.keyboard.press(key);
    expect(await d.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  const logoutInitiator = await trigger.evaluate(el => el.textContent?.trim() === 'Sair');
  const action = d.getByRole('button', { name: accept ? /Descartar/i : /^Cancelar$/i });
  await action.focus(); await p.keyboard.press('Enter'); await expect(d).toHaveCount(0);
  // Observe the app's focus before any cart()/navigation or test-side focus.
  if (!accept) await expect(trigger).toBeFocused();
  else await expect.poll(async () => {
    // Re-evaluate after rerenders: a removed initiator needs its replacement,
    // while a retained initiator must itself regain focus.
    try {
      const destination = await trigger.count() === 1 && await trigger.isVisible() ? trigger
        : logoutInitiator ? nav(p).getByRole('link', { name: /^Entrar$/i })
          : main(p).getByRole('heading', { level: 1, name: /^Carrinho$/i });
      return await destination.count() === 1 && await destination.evaluate(el => el === document.activeElement);
    } catch { return false; }
  }).toBe(true);
}
type Reply = { status: number; body: string };
type LFBoundary = {
  raw: boolean; withoutLF: boolean; otherValue: boolean; rawEventData: boolean;
  preventedBeforeInput: boolean; preventedTransformedInput: boolean;
  beforeInputSeen: boolean; changedEventData: boolean; nonCancelableRaw: boolean;
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

async function controlled(p: Page, baseURL: string | undefined, info: TestInfo) {
  const context: unknown = info.config.metadata.apiContext;
  if (!baseURL || (context !== '' && context !== '/api') || !info.project.name.startsWith('controlled-')) {
    throw new Error('F4_B_PREPARATION_CONTEXT');
  }
  const origin = new URL(baseURL).origin;
  let now = NOW, logins = 0, posts = 0, unsafe = 0, unexpected = 0, logs = 0, leaks = 0;
  let expectedLogins = 0, expectedPosts = 0, expectedPassword = PASSWORD, expectedName = NAME;
  let bearer = '', account = A;
  let response: Reply;
  let outcome: 'success' | 'hold' | 'abort' | 401 | 403 = 'success';
  const emptyBoundary = (): LFBoundary & { seen: boolean } => ({ seen: false, raw: false, withoutLF: false,
    otherValue: false, rawEventData: false, preventedBeforeInput: false, preventedTransformedInput: false,
    beforeInputSeen: false, changedEventData: false, nonCancelableRaw: false });
  let lfBoundary = emptyBoundary();
  const pending: ReturnType<typeof deferred<'success' | 'abort'>>[] = [];
  const sensitive = [PASSWORD];
  // Inspect in memory only. Vite connection diagnostics are not secret leaks.
  p.on('console', message => {
    if (sensitive.some(s => message.text() === s || (s.length > 1 && (message.text().includes(s) ||
        message.text().includes(JSON.stringify(s).slice(1, -1))))) ||
        [A, ORDER, PRODUCT, 'Produto F4'].some(marker => message.text().includes(marker))) logs++;
  });
  p.on('pageerror', () => { logs++; });
  p.on('dialog', async d => { unexpected++; await d.dismiss(); });
  await p.exposeBinding('__f4Leak', (_source, value: unknown) => { if (value === true) leaks++; else unsafe++; });
  await p.exposeBinding('__f4LFBoundary', (_source, value: unknown) => {
    const flags = value as LFBoundary | null;
    if (!flags || Object.keys(emptyBoundary()).filter(key => key !== 'seen')
      .some(key => typeof flags[key as keyof LFBoundary] !== 'boolean')) { unsafe++; return; }
    lfBoundary = { seen: true, ...flags };
  });
  await p.addInitScript(() => {
    const state = window as unknown as {
      __f4Secrets: string[]; __f4Leak: (value: boolean) => Promise<void>;
      __f4LFArm?: { target: HTMLInputElement; raw: string; withoutLF: string; rawEventData: boolean;
        beforeInputSeen: boolean; changedEventData: boolean; nonCancelableRaw: boolean };
      __f4LFBoundary: (flags: LFBoundary) => Promise<void>;
    };
    state.__f4Secrets = [];
    // Installed before the document's React handlers. Observe native input.value
    // on window capture, without modifying input, event or application buffers.
    // Retain only whether event.data also exposed the original string. LF may
    // disappear from .value while still being available in native event data.
    window.addEventListener('beforeinput', event => {
      const arm = state.__f4LFArm;
      if (!arm || event.target !== arm.target || !(event instanceof InputEvent)) return;
      arm.beforeInputSeen = true;
      arm.rawEventData ||= event.data === arm.raw;
      arm.changedEventData ||= typeof event.data === 'string' && event.data !== arm.raw;
      arm.nonCancelableRaw ||= event.data === arm.raw && !event.cancelable;
      // A consumer may legitimately reject raw data in beforeinput and prevent
      // insertion. Inspect after propagation, without preventing it ourselves.
      setTimeout(() => {
        if (event.defaultPrevented && state.__f4LFArm === arm) {
          void state.__f4LFBoundary({ raw: false, withoutLF: false, otherValue: false,
            rawEventData: arm.rawEventData, preventedBeforeInput: arm.rawEventData,
            preventedTransformedInput: !arm.rawEventData, beforeInputSeen: arm.beforeInputSeen,
            changedEventData: arm.changedEventData, nonCancelableRaw: arm.nonCancelableRaw });
          delete state.__f4LFArm;
        }
      }, 0);
    }, true);
    window.addEventListener('input', event => {
      const arm = state.__f4LFArm;
      if (!arm || event.target !== arm.target) return;
      const value = arm.target.value;
      void state.__f4LFBoundary({ raw: value === arm.raw, withoutLF: value === arm.withoutLF,
        otherValue: value !== arm.raw && value !== arm.withoutLF,
        rawEventData: arm.rawEventData || (event instanceof InputEvent && event.data === arm.raw),
        preventedBeforeInput: false, preventedTransformedInput: false, beforeInputSeen: arm.beforeInputSeen,
        changedEventData: arm.changedEventData || (event instanceof InputEvent && typeof event.data === 'string' && event.data !== arm.raw),
        nonCancelableRaw: arm.nonCancelableRaw });
      delete state.__f4LFArm;
    }, true);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      const text = key + String(value);
      if (this === localStorage || /"(?:password|representation|passwordRepresentation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(text) ||
          state.__f4Secrets.some(s => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1)))) void state.__f4Leak(true);
      return set.call(this, key, value); // Observe native writes, never replace application behavior.
    };
  });
  async function remember(...values: string[]) {
    sensitive.push(...values.filter(v => v.length > 0));
    await p.evaluate(values => {
      (window as unknown as { __f4Secrets: string[] }).__f4Secrets.push(...values.filter(v => v.length > 1));
    }, values);
  }
  await p.clock.install({ time: new Date(NOW) });
  const h = {
    calls: () => ({ logins, posts }),
    lfBoundary: () => ({ ...lfBoundary }),
    async watchLF(target: Locator, raw: string, withoutLF: string) {
      lfBoundary = emptyBoundary();
      await guarded(() => target.evaluate((el, values) => {
        (window as unknown as { __f4LFArm: { target: HTMLInputElement; raw: string; withoutLF: string; rawEventData: boolean;
          beforeInputSeen: boolean; changedEventData: boolean; nonCancelableRaw: boolean } })
          .__f4LFArm = { target: el as HTMLInputElement, ...values, rawEventData: false,
            beforeInputSeen: false, changedEventData: false, nonCancelableRaw: false };
      }, { raw, withoutLF }));
    },
    expectCalls(l: number, o = 0) { expectedLogins = l; expectedPosts = o; },
    async credential(password: string, name = NAME, encoded?: string) {
      expectedPassword = password; expectedName = name;
      await remember(password, ...(encoded === undefined ? [] : [encoded]));
    },
    async account(sub = A, extra = {}) {
      account = sub; bearer = jwt(sub, now, extra);
      response = { status: 200, body: JSON.stringify({ accessToken: bearer, tokenType: 'Bearer' }) };
      await remember(bearer);
    },
    async reply(value: Reply) {
      response = value;
      try {
        const parsed = JSON.parse(value.body);
        if (typeof parsed?.accessToken === 'string') await remember(parsed.accessToken);
      } catch { /* Deliberately malformed response: no parser diagnostic exposed. */ }
    },
    outcome(value: typeof outcome) { outcome = value; },
    release(value: 'success' | 'abort') { for (const gate of pending) gate.resolve(value); },
    async advance(ms: number) { now += ms; await p.clock.fastForward(ms); },
    async open() { await p.goto('/#/catalog'); await remember(...sensitive); await h.account(); },
    async hygiene() {
      const clean = await p.evaluate(secrets => {
        const raw = [location.href, document.body.textContent ?? '', document.documentElement.outerHTML,
          ...Object.keys(sessionStorage), ...Object.values(sessionStorage), ...Object.values(localStorage)];
        // Masked input .value is intentionally transient; serialized HTML is not.
        return ![location.href].some(text => ['9007199254740992', '9007199254740993', '9223372036854775807'].some(id => text.includes(id))) &&
          raw.every(text => secrets.filter(s => s.length > 1).every(s =>
          !text.includes(s) && !text.includes(JSON.stringify(s).slice(1, -1)))) && localStorage.length === 0 &&
          !Object.values(sessionStorage).some(text => /"(?:password|representation|passwordRepresentation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(text));
      }, sensitive);
      expect(clean).toBe(true);
    },
    async finish() {
      h.release('abort');
      await h.advance(31_000); await h.hygiene();
      expect(logins === expectedLogins && posts === expectedPosts).toBe(true);
      expect(unsafe === 0 && unexpected === 0 && logs === 0 && leaks === 0).toBe(true);
    },
  };
  active = h;
  await p.route('**/*', async route => {
    const request = route.request(); const url = new URL(request.url());
    const headers = await request.allHeaders();
    if (sensitive.filter(s => s.length > 1).some(s => request.url().includes(s) ||
        request.url().includes(new URLSearchParams({ v: s }).toString().slice(2)))) leaks++;
    if (headers.cookie !== undefined || headers['idempotency-key'] !== undefined) unsafe++;
    const path = url.origin === origin && url.pathname.startsWith(context + '/') ? url.pathname.slice(context.length) : '';
    if (request.method() === 'POST' && path === '/login') {
      logins++;
      try {
        const body = JSON.parse(request.postData() ?? '');
        if (Object.keys(body).sort().join(',') !== 'name,password' || body.name !== expectedName ||
            body.password !== expectedPassword || headers.authorization !== undefined ||
            !headers['content-type']?.startsWith('application/json')) unsafe++;
      } catch { unsafe++; }
      await route.fulfill({ ...response, contentType: 'application/json' }); return;
    }
    if (request.method() === 'POST' && path === '/orders') {
      posts++;
      if (headers.authorization !== 'Bearer ' + bearer || request.postData() !==
          '{"items":[{"productId":' + PRODUCT + ',"quantity":2}]}') unsafe++;
      const originalAccount = account; // Detached owner of this request, never current B.
      let answer = outcome;
      if (answer === 'hold') { const gate = deferred<'success' | 'abort'>(); pending.push(gate); answer = await gate.promise; }
      if (answer === 'abort') await route.abort('failed');
      else if (typeof answer === 'number') await route.fulfill({ status: answer, contentType: 'application/json',
        body: JSON.stringify({ status: answer, error: answer === 401 ? 'Unauthorized' : 'Forbidden',
          message: answer === 401 ? 'Authentication required or invalid' : 'Order registration not permitted', path: context + '/orders' }) });
      else await route.fulfill({ status: 201, contentType: 'application/json', body: order(originalAccount) });
      return;
    }
    if (request.method() !== 'GET') { unexpected++; await route.abort(); return; }
    if (headers.authorization !== undefined) unsafe++;
    if (request.url() === IMAGE) { await route.fulfill({ contentType: 'image/png', body: PIXEL }); return; }
    if (path === '/products') {
      await route.fulfill({ contentType: 'application/json', body: '{"content":[' + product() +
        ',' + product(false, OTHER) + '],"page":0,"size":12,"totalElements":2,"totalPages":1}' }); return;
    }
    if (path === '/products/' + PRODUCT) { await route.fulfill({ contentType: 'application/json', body: product(true) }); return; }
    if (path === '/products/' + OTHER) { await route.fulfill({ contentType: 'application/json', body: product(true, OTHER) }); return; }
    if (path === '/login' || path.startsWith('/orders') || url.origin !== origin ||
        (context === '/api' && /^\/(?:products|login|orders)(?:\/|$)/.test(url.pathname))) {
      unexpected++; await route.abort(); return;
    }
    await route.continue(); // Real Vite document/modules/assets only; no HTML fixture.
  });
  return h;
}
let active: Awaited<ReturnType<typeof controlled>> | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => { if (active) await active.finish(); });

test.describe('F4-B identity with controlled HTTP', () => {
  test('US4.1 @focus B01 anonymous confirmation navigates to empty login and preserves cart', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const before = (await stored(page)).cart;
    await confirm(page).click(); await expect(page).toHaveURL(/\/#\/login$/);
    await blank(common(page)); expect(h.calls().logins === 0 && h.calls().posts === 0).toBe(true);
    await kept(page, before); await noSuccess(page);
  });

  test('US4.2 @focus B02 controlled A login binds anonymous lines without confirming', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await pair(page);
    const before = (await stored(page)).cart;
    expect(before.ownerSub === null).toBe(true);
    await signIn(page); await expect(exit(page)).toBeVisible(); await cart(page);
    const after = (await stored(page)).cart;
    expect(after.ownerSub === A && after.cartId === before.cartId &&
      isDeepStrictEqual(after.lines, before.lines) && isDeepStrictEqual(after.warnings, before.warnings)).toBe(true);
    await expect(owner(page)).toHaveText(A); await noSuccess(page);
    await openLogin(page); await blank(common(page));
  });

  for (const [id, status, body] of [
    ['E01', 400, '{"status":400}'], ['E02', 401, '{"status":401}'], ['E03', 403, '{"status":403}'],
    ['E04', 500, PASSWORD], ['E05', 200, '{'], ['E06', 200, '{}'],
    ['E07', 200, JSON.stringify({ accessToken: 'unreadable-f4-token', tokenType: 'Bearer' })],
  ] as const) {
    test('US4.4 @focus B03 unusable login preserves cart and exposes neutral associated error ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await pair(page);
      const before = (await stored(page)).cart; await h.reply({ status, body });
      await signIn(page);
      await expect(main(page).getByRole('alert')).toBeVisible(); await associated(common(page));
      await blank(common(page));
      await expect(exit(page)).toHaveCount(0); await h.hygiene();
      await kept(page, before); await noSuccess(page);
      await openLogin(page); await blank(common(page));
    });
  }

  const ascii: readonly [string, string, string][] = [
    ['K01', '"\\u0000Ab"', '\0Ab'], ['K02', '"Ab\\u0000Cd"', 'Ab\0Cd'], ['K03', '"Ab\\u0000"', 'Ab\0'],
    ['K04', '" Ab\\r\\nCd "', ' Ab\r\nCd '], ['K05', '"\\u00e9e\\u0301"', '\u00e9e\u0301'],
    ['K06', '"Ab\\ud83d\\ude00Cd"', 'Ab\ud83d\ude00Cd'],
    ['K07', '"Ab\\ud800Cd\\udc00"', 'Ab\ud800Cd\udc00'],
    ['K08', '"Ab\\udc00\\ud800Cd"', 'Ab\udc00\ud800Cd'],
    ['K09', '"Ab\\\"\\\\\\/Cd"', 'Ab"\\/Cd'],
    ['K10', '"Ab\\\\u0000Cd"', 'Ab\\u0000Cd'], ['K11', '"Ab\\u005Cu0000Cd"', 'Ab\\u0000Cd'],
    ['K12', '"Ab\\b\\f\\tCd"', 'Ab\b\f\tCd'], ['K13', '"x"', 'x'],
    ['K14', '"' + 'Ab'.repeat(40) + '"', 'Ab'.repeat(40)],
  ];
  for (const [id, encoded, expected] of ascii) {
    test('US4.4 @focus B04 explicit ASCII keyboard decodes once with exact HTTP password ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await pair(page);
      const before = (await stored(page)).cart; await h.credential(expected, NAME, encoded);
      await openLogin(page); await input(main(page).getByLabel(/^Nome(?: de usuário)?$/i), NAME);
      await alternate(page).click(); await expect(representation(page)).toHaveAttribute('type', 'password');
      await associated(representation(page)); await input(representation(page), encoded, true);
      await submit(page).click(); await expect(exit(page)).toBeVisible(); await cart(page);
      expect(isDeepStrictEqual((await stored(page)).cart.lines, before.lines) && (await stored(page)).cart.ownerSub === A).toBe(true);
      await openLogin(page); await alternate(page).click(); await blank(representation(page)); await h.hygiene();
    });
  }

  for (const [id, expected] of [['L01', 'Ab\\u0000Cd'], ['L02', '  Abé e\u0301Cd  '], ['L03', 'Ab"\\/Cd']] as const) {
    test('US4.4 @focus B05 common keyboard input stays literal without normalization ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open();
      await h.credential(expected); await openLogin(page);
      await input(main(page).getByLabel(/^Nome(?: de usuário)?$/i), NAME);
      await input(common(page), expected, true); await submit(page).click(); await expect(exit(page)).toBeVisible();
      await openLogin(page); await blank(common(page));
    });
  }

  test('US4.4 @focus B06 synthetic paste observes received NUL CR LF without native clipboard claim', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await pair(page);
    const expected = 'Ab\0Cd\r\nEf'; await h.credential(expected); await openLogin(page);
    await input(main(page).getByLabel(/^Nome(?: de usuário)?$/i), NAME);
    const delivery = await syntheticPaste(common(page), expected);
    expect(delivery.delivered).toBe(true);
    info.annotations.push({ type: 'synthetic-paste', description: delivery.explicitPayload
      ? 'SYNTHETIC_EXPLICIT_DATATRANSFER_PAYLOAD_DELIVERED_NATIVE_CLIPBOARD_NOT_TESTED'
      : 'SYNTHETIC_CONSTRUCTOR_PAYLOAD_DELIVERED_NATIVE_CLIPBOARD_NOT_TESTED' });
    const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/login') && r.request().method() === 'POST');
    await submit(page).click();
    info.annotations.push({ type: 'functional-progress', description: 'B06_LOGIN_SUBMITTED' });
    await (await response).finished(); await page.clock.runFor(50); // Same settling boundary as signIn().
    info.annotations.push({ type: 'functional-progress', description: 'B06_LOGIN_RESPONSE_OBSERVED' });
    await expect(exit(page)).toBeVisible(); await cart(page);
    await expect(owner(page)).toHaveText(A); await expect(rows(page).getByLabel(/^Quantidade$/i)).toHaveValue('2');
    await h.hygiene();
    info.annotations.push({ type: 'functional-assertion', description: 'B06_EXACT_HTTP_CREDENTIAL_CART_OWNER_QUANTITY_HYGIENE_ASSERTED' });
  });

  const invalid: readonly [string, string][] = [
    // Same unquoted-string class, with a distinctive marker: a short prefix
    // also occurs in the static, closed abandonment dialog and is not a leak.
    ['V01', 'Ab_f4_unquoted_7e9c'], ['V02', 'null'], ['V03', '42'], ['V04', '{}'], ['V05', '[]'],
    ['V06', ' "Ab"'], ['V07', '"Ab" '], ['V08', '\ufeff"Ab"'], ['V09', '"Ab"x'],
    ['V10', '"Ab\\q"'], ['V11', '"Ab\\u000"'], ['V12', '"Ab\\u00g0"'], ['V13', '"Ab\\'],
    // V14 is the separate native input-value boundary case B16, not a paste.
    ['V15', '"Ab\0Cd"'], ['V16', '"AbéCd"'], ['V17', '"Ab\u007fCd"'],
  ];
  for (const [id, encoded] of invalid) {
    test('US4.4 @focus B07 invalid representation has fixed error zero login zero orders ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
      const before = (await stored(page)).cart;
      // Generic JSON primitives/punctuation also occur in valid envelopes. Do not
      // treat those substrings as leaks; fixed error and forbidden-field checks
      // still apply to every vector. Distinctive representations get markers.
      await h.credential(PASSWORD, NAME, encoded.includes('Ab') ? encoded : undefined);
      await openLogin(page); await credentials(page); await alternate(page).click();
      if (id === 'V15' || id === 'V17') {
        // Native fill can transform these controls before beforeinput in Firefox.
        // Deliver the original representation through the already explicit
        // synthetic paste boundary; do not inject input.value or application state.
        const delivery = await syntheticPaste(representation(page), encoded);
        expect(delivery.delivered).toBe(true);
        info.annotations.push({ type: 'input-delivery', description: 'B07_ORIGINAL_CONTROL_REPRESENTATION_SYNTHETIC_PASTE_DELIVERED_NATIVE_FILL_NOT_CLAIMED' });
      } else await input(representation(page), encoded);
      await submit(page).click();
      const error = main(page).getByRole('alert'); await expect(error).toBeVisible(); await associated(representation(page));
      const fixed = await error.textContent();
      await input(representation(page), 'not-a-string'); await submit(page).click();
      expect((await error.textContent()) === fixed && typeof fixed === 'string' && fixed.trim().length > 0).toBe(true);
      await expect(representation(page)).toHaveAttribute('type', 'password'); await expect(exit(page)).toHaveCount(0);
      await h.hygiene(); await kept(page, before);
      expect(h.calls().logins === 0 && h.calls().posts === 0).toBe(true);
      info.annotations.push({ type: 'functional-assertion', description: 'B07_FIXED_ASSOCIATED_ERROR_MASK_CART_SIGILO_ZERO_LOGIN_ORDERS_ASSERTED' });
    });
  }

  test('US4.4 @focus B16 V14 raw LF keyboard insertion separates native input boundary from rejection', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    const before = (await stored(page)).cart;
    const raw = '"Ab\nCd"', withoutLF = '"AbCd"';
    await h.credential(PASSWORD, NAME, raw); await h.credential(PASSWORD, NAME, withoutLF);
    await openLogin(page); await credentials(page); await alternate(page).click();
    await expect(representation(page)).toHaveAttribute('type', 'password');
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    await h.watchLF(representation(page), raw, withoutLF);
    await guarded(async () => { await representation(page).focus(); await page.keyboard.insertText(raw); });
    await page.clock.runFor(1); // Observe cancellation only after beforeinput propagation has completed.
    await expect.poll(() => h.lfBoundary().seen).toBe(true);
    const boundary = h.lfBoundary();
    info.annotations.push({ type: 'input-boundary-flags', description: JSON.stringify(boundary) });
    if (boundary.preventedTransformedInput) {
      expect(!boundary.rawEventData && boundary.changedEventData && boundary.beforeInputSeen &&
        !boundary.raw && !boundary.withoutLF && !boundary.otherValue).toBe(true);
    } else if (boundary.otherValue) {
      // Observe a third native value form without printing it or counting its
      // transformation as application rejection. Raw event data still obliges
      // the consumer to reject the original representation below.
      expect(!boundary.preventedBeforeInput && !boundary.raw && !boundary.withoutLF &&
        boundary.beforeInputSeen).toBe(true);
    } else {
      expect(boundary.preventedBeforeInput ? boundary.rawEventData && !boundary.raw && !boundary.withoutLF
        : boundary.raw !== boundary.withoutLF).toBe(true);
    }
    if (boundary.raw || boundary.rawEventData || boundary.preventedBeforeInput) {
      // Original raw value/event data reached the consumer. A beforeinput
      // rejection must already have an error; a value-handler rejection submits.
      if (!boundary.preventedBeforeInput) await submit(page).click();
      const error = main(page).getByRole('alert'); await expect(error).toBeVisible(); await associated(representation(page));
      const fixed = await error.textContent();
      await input(representation(page), 'not-a-string'); await submit(page).click();
      expect(typeof fixed === 'string' && fixed.trim().length > 0 && await error.textContent() === fixed).toBe(true);
      info.annotations.push({ type: 'input-boundary', description: boundary.preventedBeforeInput
        ? 'V14_RAW_BEFOREINPUT_PREVENTED_APPLICATION_REJECTION_ASSERTED'
        : boundary.raw ? 'V14_RAW_VALUE_DELIVERED_APPLICATION_REJECTION_ASSERTED'
          : 'V14_RAW_EVENT_DATA_DELIVERED_APPLICATION_REJECTION_ASSERTED' });
    } else {
      // LF is absent from input.value before React's value handler. Attribute
      // native value sanitization only when raw event data proves its arrival;
      // otherwise the exact point of transformation remains unobserved.
      // Do not submit the now-valid different representation, inject raw state,
      // switch to paste, or count the missing LF as application rejection.
      info.annotations.push({ type: 'input-boundary', description: boundary.changedEventData
        ? 'V14_TRANSFORMED_EVENT_DATA_RAW_LF_NOT_DELIVERED_APPLICATION_REJECTION_NOT_EXERCISED'
        : 'V14_VALUE_WITHOUT_LF_TRANSFORMATION_ORIGIN_UNRESOLVED_APPLICATION_REJECTION_NOT_EXERCISED' });
    }
    expect(h.calls().logins === 0 && h.calls().posts === 0).toBe(true);
    await h.hygiene(); await kept(page, before); await noSuccess(page);
  });

  test('US4.4 @focus B08 switching and leaving modes clears both buffers preserves cart and never submits', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await pair(page);
    await h.credential('Ab\0Cd', NAME, '"Ab\\u0000Cd"');
    const before = (await stored(page)).cart; await openLogin(page); await credentials(page);
    await alternate(page).click(); await blank(representation(page));
    await expect(live(page, /preench.*novamente|digite.*novamente/i)).toBeVisible();
    await input(representation(page), '"Ab\\u0000Cd"'); await normal(page).click(); await blank(common(page));
    await alternate(page).click(); await blank(representation(page));
    await input(representation(page), '"Ab\\u0000Cd"'); await cart(page); await openLogin(page); await blank(common(page));
    await alternate(page).click(); await blank(representation(page));
    await input(representation(page), '"Ab\\u0000Cd"');
    await main(page).getByRole('button', { name: /^Cancelar$/i }).click(); await cart(page);
    await openLogin(page); await blank(common(page)); await alternate(page).click(); await blank(representation(page));
    // Reload each mode with non-empty material, rather than an already-empty field.
    await input(representation(page), '"Ab\\u0000Cd"');
    expect(await representation(page).evaluate(el => (el as HTMLInputElement).value.length > 0)).toBe(true);
    await page.reload(); await blank(common(page)); await alternate(page).click(); await blank(representation(page));
    await normal(page).click(); await input(common(page), PASSWORD);
    expect(await common(page).evaluate(el => (el as HTMLInputElement).value.length > 0)).toBe(true);
    await page.reload(); await blank(common(page)); await alternate(page).click(); await blank(representation(page));
    await kept(page, before);
  });

  test('US4.5 @focus B09 expiration and reload preserve A binding warnings and same-A renewal', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(3); await h.open(); await pair(page); await signIn(page); await bound(page);
    const before = (await stored(page)).cart; await h.advance(3_601_000);
    await expect(live(page, EXPIRED)).toBeVisible(); await kept(page, before);
    await h.account(); await signIn(page); await expect(exit(page)).toBeVisible(); await expect(dialog(page)).toHaveCount(0);
    await kept(page, before); await expect(live(page, EXPIRED)).toHaveCount(0); await expect(live(page, STALE)).toBeVisible();
    await page.reload(); await kept(page, before); await expect(live(page, EXPIRED)).toBeVisible();
    await h.account(); await signIn(page); await cart(page); await expect(live(page, EXPIRED)).toHaveCount(0); await kept(page, before);
  });

  for (const action of ['logout', 'switch'] as const) {
    test('US4.6 @focus B10 ' + action + ' cancellation retains A then acceptance discards without transfer', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(action === 'switch' ? 3 : 1);
      await h.open(); await pair(page); await signIn(page); await bound(page); const before = (await stored(page)).cart;
      const trigger = action === 'logout' ? exit(page) : submit(page);
      const request = async () => {
        if (action === 'logout') await exit(page).click();
        else { await h.account(B); await signIn(page); }
      };
      await request(); expect(isDeepStrictEqual((await stored(page)).cart, before)).toBe(true);
      await notice(page, trigger, false); await kept(page, before); await expect(owner(page)).toHaveText(A);
      expect((await stored(page)).attempts.length === 0).toBe(true);
      await request(); await notice(page, trigger, true); await cart(page);
      const after = (await stored(page)).cart;
      expect(after.cartId !== before.cartId && after.lines.length === 0).toBe(true); await expect(rows(page)).toHaveCount(0);
      expect((await stored(page)).attempts.length === 0).toBe(true); await foreignHidden(page);
      if (action === 'switch') {
        await expect(exit(page)).toBeVisible(); await add(page, OTHER); await expect(owner(page)).toHaveText(B);
        await expect(rows(page).getByLabel(/^Quantidade$/i)).toHaveValue('1');
        expect((await stored(page)).attempts.length === 0).toBe(true); await foreignHidden(page);
      } else await expect(exit(page)).toHaveCount(0);
    });
  }

  test('US4.6 @focus B11 failed candidate B leaves A credentials and cart committed', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(2); await h.open(); await pair(page); await signIn(page); await bound(page);
    const before = (await stored(page)).cart; await h.reply({ status: 401, body: '{"status":401}' });
    await signIn(page); await expect(main(page).getByRole('alert')).toBeVisible(); await expect(exit(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0); await kept(page, before); await expect(owner(page)).toHaveText(A);
    // Cross the rejected candidate response without losing the still-valid A UI context.
    await expect(live(page, EXPIRED)).toHaveCount(0);
  });

  test('US4.7 @focus B12 identical labels distinct adjacent Long IDs require switch changed label same ID renews', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(3); await h.open(); await pair(page); await signIn(page); await bound(page);
    const before = (await stored(page)).cart; await h.account(B); await signIn(page);
    await notice(page, submit(page), false); await kept(page, before); await expect(owner(page)).toHaveText(A);
    await h.account(A, { name: 'Outro rótulo' }); await h.credential(PASSWORD, 'Outra conta');
    await signIn(page, PASSWORD, 'Outra conta'); await expect(dialog(page)).toHaveCount(0); await kept(page, before);
  });

  for (const [id, sub] of [['S01', null], ['S02', 42], ['S03', '0'], ['S04', '01'],
    ['S05', '9223372036854775808']] as const) {
    test('US4.7 @focus B13 unusable subject blocks continuity and orders ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await pair(page);
      const before = (await stored(page)).cart;
      await h.reply({ status: 200, body: JSON.stringify({ accessToken: jwt(sub, NOW), tokenType: 'Bearer' }) });
      await signIn(page); await expect(main(page).getByRole('alert')).toBeVisible(); await expect(exit(page)).toHaveCount(0);
      await kept(page, before); await confirm(page).click(); await expect(page).toHaveURL(/\/#\/login$/); await noSuccess(page);
    });
  }

  test('US4.10 @focus B14 authenticated A first item binds immediately and logout discards', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1); await h.open(); await signIn(page); await expect(exit(page)).toBeVisible();
    await add(page); await expect(owner(page)).toHaveText(A); expect((await stored(page)).cart.ownerSub === A).toBe(true);
    await exit(page).click(); await notice(page, exit(page), false); await expect(rows(page)).toHaveCount(1);
    await exit(page).click(); await notice(page, exit(page), true); await cart(page); await expect(rows(page)).toHaveCount(0);
  });

  for (const action of ['renew', 'switch'] as const) {
    test('US4.12 @focus B15 first-item cart expires then ' + action + ' follows original A', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(2); await h.open(); await signIn(page);
      await expect(exit(page)).toBeVisible(); await pair(page); await expect(owner(page)).toHaveText(A);
      const before = (await stored(page)).cart; await h.advance(3_601_000); await kept(page, before);
      await expect(live(page, EXPIRED)).toBeVisible(); await h.account(action === 'renew' ? A : B); await signIn(page);
      if (action === 'switch') {
        expect(isDeepStrictEqual((await stored(page)).cart, before)).toBe(true);
        await notice(page, submit(page), true); await cart(page); await expect(rows(page)).toHaveCount(0);
        await add(page); await expect(owner(page)).toHaveText(B);
      } else {
        await expect(dialog(page)).toHaveCount(0); await kept(page, before); await h.advance(1_000);
        await expect(exit(page)).toBeVisible(); await expect(live(page, EXPIRED)).toHaveCount(0);
      }
    });
  }

  test('US4.3 @cp5 C01 ADMIN-only buys for exact Long self without buyer selector or admin UI', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await h.open(); await pair(page);
    await h.account(MAX, { roles: ['ADMIN'] }); await signIn(page); await cart(page); await expect(owner(page)).toHaveText(MAX);
    await expect(page.getByRole('link', { name: /Administr|Gerenciar/i })).toHaveCount(0);
    await expect(main(page).getByLabel(/Comprador|Escolher titular/i)).toHaveCount(0);
    await confirm(page).click(); await expect(live(page, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
    expect((await stored(page)).attempts.some(a => a.state === 'CONFIRMED' && a.ownerSub === MAX &&
      isDeepStrictEqual(a.confirmation, confirmation(MAX)))).toBe(true);
    expect(await main(page).evaluate((el, id) => el.textContent?.includes(id) === true, MAX)).toBe(true);
    await cart(page); await expect(rows(page)).toHaveCount(0);
  });

  for (const [profile, status] of [['no-roles', 403], ['revoked', 403], ['invalidated', 401]] as const) {
    test('US4.8 @cp5 C02 ' + profile + ' recusal retains items without retry or different buyer', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(2, 1); await h.open(); await pair(page);
      await h.account(A, { roles: profile === 'no-roles' ? [] : ['CLIENT'] }); await signIn(page); await bound(page);
      const before = (await stored(page)).cart; h.outcome(status); await confirm(page).click();
      await expect(main(page).getByRole('alert')).toBeVisible(); await kept(page, before); await noSuccess(page);
      expect((await stored(page)).attempts.some(a => a.ownerSub === A && a.state === 'REJECTED')).toBe(true);
      if (status === 401) await expect(live(page, EXPIRED)).toBeVisible();
      await h.account(); await signIn(page); await kept(page, before); expect(h.calls().posts === 1).toBe(true);
    });
  }

  for (const [action, scenarioIds] of [
    ['switch', 'US4.11'], ['renew', 'US4.12'], ['expire-switch', 'US4.11 US4.12'],
  ] as const) {
    test(scenarioIds + ' @cp5 C03 controlled 201 new first item and ' + action + ' preserve original confirmation', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(action === 'renew' ? 2 : 3, 1);
      await h.open(); await pair(page); await signIn(page); await bound(page);
      await confirm(page).click(); await expect(live(page, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
      const original = (await stored(page)).attempts.find(a => a.state === 'CONFIRMED');
      const expected = confirmation(A);
      expect(original?.ownerSub === A && isDeepStrictEqual(original.confirmation, expected)).toBe(true);
      if (!original) throw new Error('F4_B_CONFIRMED_ATTEMPT_MISSING');
      expect(isDeepStrictEqual((await stored(page)).attempts, [original])).toBe(true);
      await cart(page); await expect(rows(page)).toHaveCount(0); await expect(exit(page)).toBeVisible();
      await add(page); // Observe the FIRST item, before any quantity edit or later login.
      await expect(owner(page)).toHaveText(A);
      expect((await stored(page)).cart.ownerSub === A && h.calls().logins === 1).toBe(true);
      await expect(rows(page).getByLabel(/^Quantidade$/i)).toHaveValue('1');
      await rows(page).getByLabel(/^Quantidade$/i).fill('2'); await rows(page).getByLabel(/^Quantidade$/i).press('Tab');
      await expect(rows(page).getByLabel(/^Quantidade$/i)).toHaveValue('2');
      const before = (await stored(page)).cart;
      if (action !== 'switch') { await h.advance(3_601_000); await kept(page, before); await expect(live(page, EXPIRED)).toBeVisible(); }
      await h.account(action === 'renew' ? A : B); await signIn(page);
      if (action === 'renew') {
        await expect(dialog(page)).toHaveCount(0); await kept(page, before); await h.advance(1_000);
        await expect(exit(page)).toBeVisible(); await expect(live(page, EXPIRED)).toHaveCount(0);
      } else {
        await notice(page, submit(page), false); await kept(page, before);
        expect(isDeepStrictEqual((await stored(page)).attempts, [original])).toBe(true);
        await h.account(B); await signIn(page);
        await notice(page, submit(page), true); await cart(page); await expect(rows(page)).toHaveCount(0);
        expect(isDeepStrictEqual((await stored(page)).attempts, [original])).toBe(true);
        await foreignHidden(page);
        await add(page, OTHER); await expect(owner(page)).toHaveText(B); await foreignHidden(page);
        // Navigating back to A's local confirmation cannot expose/relabel it for B.
        await page.goto('/#/confirmation/' + encodeURIComponent(original.attemptId)); await foreignHidden(page);
      }
      expect(isDeepStrictEqual((await stored(page)).attempts, [original])).toBe(true);
    });
  }

  for (const state of ['in-flight', 'uncertain'] as const) for (const action of ['logout', 'switch'] as const) {
    test('US4.9 @joint6 J01 ' + state + ' ' + action + ' warns preserves A snapshot and protects B from late result', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(action === 'logout' ? 3 : 4, 1);
      await h.open(); await pair(page); await signIn(page); await bound(page); h.outcome('hold');
      await confirm(page).click(); await expect.poll(() => h.calls().posts).toBe(1);
      if (state === 'uncertain') { await h.advance(31_000); await expect(live(page, UNKNOWN)).toBeVisible(); }
      const original = (await stored(page)).attempts[0];
      expect(original?.ownerSub === A && isDeepStrictEqual(original.snapshot, { ownerSub: A,
        items: [{ productId: PRODUCT, quantity: 2, name: 'Produto F4', unitPrice: '10.00' }] })).toBe(true);
      if (!original) throw new Error('F4_B_ORIGINAL_ATTEMPT_MISSING');
      await soleAttempt(page, original);
      const trigger = action === 'logout' ? exit(page) : submit(page);
      const request = async () => {
        if (action === 'logout') await exit(page).click(); else { await h.account(B); await signIn(page); }
      };
      await request(); await notice(page, trigger, false, true);
      expect((await stored(page)).cart.ownerSub === A && (await stored(page)).cart.lines.length === 1).toBe(true);
      await soleAttempt(page, original);
      await request(); await notice(page, trigger, true, true);
      if (action === 'logout') { await h.account(B); await signIn(page); }
      await soleAttempt(page, original); await cart(page); await expect(rows(page)).toHaveCount(0); await foreignHidden(page);
      await add(page, OTHER); await expect(owner(page)).toHaveText(B); await foreignHidden(page);
      const cartB = (await stored(page)).cart;
      const received = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/orders') && r.request().method() === 'POST');
      h.release('success'); await received; await h.advance(31_000); await keptOne(page, cartB);
      await foreignHidden(page); await expect(live(page, UNKNOWN)).toHaveCount(0);
      const retained = await soleAttempt(page, original);
      expect(retained.state === 'UNCERTAIN' && retained.warnings.includes('OUTCOME_UNKNOWN')).toBe(true);
      await page.goto('/#/confirmation/' + encodeURIComponent(original.attemptId)); await foreignHidden(page);
      await page.reload(); await cart(page); await keptOne(page, cartB);
      expect(isDeepStrictEqual((await stored(page)).attempts, [retained])).toBe(true);
      await h.account(); await signIn(page); await notice(page, submit(page), true); await cart(page);
      expect(isDeepStrictEqual((await stored(page)).attempts, [retained])).toBe(true);
      const region = main(page).getByRole('region', { name: /Tentativa incerta|Resultado incerto/i });
      await expect(region).toBeVisible(); await expect(region).toContainText(A); await expect(region).toContainText(PRODUCT);
      await expect(region.getByText('Quantidade: 2', { exact: true })).toBeVisible(); await expect(live(page, UNKNOWN)).toBeVisible();
    });
  }
});

async function keptOne(p: Page, before: Envelope['cart']) {
  await cart(p); expect(isDeepStrictEqual((await stored(p)).cart, before)).toBe(true);
  await expect(rows(p)).toHaveCount(1); await expect(rows(p).getByLabel(/^Quantidade$/i)).toHaveValue('1');
}
