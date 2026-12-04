/**
 * T040 authorship only: B / US5.1–9. No discovery/execution/RED/GREEN here.
 * F5 has no stage tags: select the whole file in T041/C5, per tasks.md.
 * Use the real Vite document in controlled-* projects; metadata.apiContext is
 * root or /api once per invocation, never another loop inside these tests.
 * Only HTTP, clock and storage-write observation are controlled. No production
 * imports, HTML fixtures, seeded cart/attempts or test-side checkout provider.
 * Semantic UI protocol for T044 extends F2/F4: disabled composition controls,
 * live confirmation/impediment notices and a region "Confirmação do pedido";
 * labelled Identificador do pedido, Titular do pedido, Estado do pedido,
 * Total do pedido; item rows with Quantidade, Preço unitário and Subtotal.
 * A visible time[datetime] preserves the returned UTC instant. Optional names
 * are labelled as consultation data; no invented historical productName.
 * Same-tick repetition uses HTMLElement.click on the real confirm control.
 * It is synthetic DOM activation, not a
 * physical double-click/clipboard/manual accessibility proof.
 * ADMIN-only self purchase complements existing F4 @cp5 cases, without changing
 * their tags or approving authorization/JWT signature against real Java.
 * Invalid-response cases assert only absence of success/known recusal, preserved
 * intent and no retry; US6 timers/reload/late responses remain T047/T048/C6.
 * Controlled 201 is not commit proof. R/J/M, D009-01 end-to-end and IV005 remain
 * separate. No trace/HAR/video/screenshots/storageState or sensitive operands.
 * Future Checkout/Confirmation absence is preparation-blocked, never RED.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

const A = '9007199254740992', P = '9223372036854775806', Q = '9007199254740993';
const ORDER = '9223372036854775805', FOREIGN = '9223372036854775807';
const NOW = Date.parse('2026-11-12T12:00:00Z'), CREATED = '2026-11-12T12:00:00.123Z';
const NAME = 'f5-browser-account', PASSWORD = 'f5-browser-memory-only-password';
const IMAGE = 'https://images.invalid/f5.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
const equal = (a: unknown, b: unknown) => isDeepStrictEqual(a, b);
function token(role: 'CLIENT' | 'ADMIN') {
  return Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ sub: A, name: 'Conta F5', roles: [role], iat: NOW / 1000,
      exp: NOW / 1000 + 3600 })).toString('base64url') + '.Zml4dHVyZQ';
}
function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
type Reply = { readonly status: number; readonly body: string; readonly contentType?: string; readonly fails?: boolean };
function product(id: string, detail = false, price = id === P ? '10.00' : '7.50', name = id === P ? 'Consulta A' : 'Consulta B') {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"image":' + JSON.stringify(IMAGE) + ',"price":' + price +
    (detail ? ',"description":"Descrição F5","categories":[]' : '') + '}';
}
function body(single = false, quantity = 2) {
  return '{"items":[{"productId":' + P + ',"quantity":' + quantity + '}' + (single ? '' : ',{"productId":' + Q + ',"quantity":3}') + ']}';
}
function order(single = false) {
  return '{"id":' + ORDER + ',"accountId":' + A + ',"createdAt":"' + CREATED + '","status":"WAITING_PAYMENT",' +
    '"items":[{"productId":' + P + ',"quantity":2,"unitPrice":"12.00","subtotal":"24.00"}' +
    (single ? '' : ',{"productId":' + Q + ',"quantity":3,"unitPrice":"7.50","subtotal":"22.50"}') +
    '],"total":"' + (single ? '24.00' : '46.50') + '"}';
}
function expectedOrder(single = false) {
  // Independent literal expected result, not parsed from the response or SUT.
  return { id: ORDER, accountId: A, createdAt: CREATED, status: 'WAITING_PAYMENT', items: [
    { productId: P, quantity: 2, unitPrice: '12.00', subtotal: '24.00' },
    ...(single ? [] : [{ productId: Q, quantity: 3, unitPrice: '7.50', subtotal: '22.50' }]),
  ], total: single ? '24.00' : '46.50' };
}
type Cart = { cartId: string; revision: number; ownerSub: string | null; warnings: string[];
  lines: { productId: string; quantity: number; name: string; price: { lexeme: string } }[] };
type Attempt = { attemptId: string; ownerSub: string; cartId: string; cartRevision: number; authEpoch: number;
  documentId: string; state: string; snapshot: unknown; confirmation?: unknown };
type Envelope = { cart: Cart; attempts: Attempt[] };
async function stored(p: Page): Promise<Envelope> {
  // Session wire IDs/cents are strings: native parsing here does not parse API IDs.
  const values = await p.evaluate(() => Object.values(sessionStorage).flatMap(text => {
    try { const v = JSON.parse(text); return v?.schemaVersion === 1 && v.cart && Array.isArray(v.attempts) ? [v] : []; }
    catch { return []; }
  }));
  expect(values.length === 1).toBe(true);
  if (values.length !== 1) throw new Error('F5_B_SESSION_NOT_AVAILABLE');
  return values[0] as Envelope; // Fresh deserialization, no alias into application state.
}
const main = (p: Page) => p.getByRole('main');
const nav = (p: Page) => p.getByRole('navigation', { name: /Principal/i });
const rows = (p: Page) => main(p).getByRole('article').or(main(p).getByRole('row'))
  .filter({ has: p.getByRole('button', { name: /Remover/i }) });
const row = (p: Page, id: string) => rows(p).filter({ hasText: id });
const confirm = (p: Page) => main(p).getByRole('button', { name: /Confirmar (?:compra|pedido)/i });
const live = (p: Page, text: RegExp) => main(p).getByRole('status').or(main(p).getByRole('alert')).filter({ hasText: text });
const confirmation = (p: Page) => main(p).getByRole('region', { name: /Confirmação do pedido/i });
const confirmedRows = (p: Page) => confirmation(p).getByRole('article').or(confirmation(p).getByRole('row'));
const confirmedRow = (p: Page, id: string) => confirmedRows(p).filter({ hasText: id });
async function cart(p: Page) {
  await nav(p).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(main(p).getByRole('heading', { level: 1 })).toHaveText('Carrinho');
}
async function add(p: Page, id: string) {
  await nav(p).getByRole('link', { name: /^Catálogo$/i }).click();
  await main(p).getByRole('list', { name: /^Produtos$/i }).getByRole('article')
    .filter({ has: p.locator('a[href="#/products/' + id + '"]') }).getByRole('button', { name: /Adicionar ao carrinho/i }).click();
}
async function edit(p: Page, id: string, value: string) {
  const target = row(p, id).getByLabel(/^Quantidade$/i); await target.fill(value); await target.press('Tab');
  await expect(target).toHaveValue(value);
}
async function populate(p: Page, single = false) {
  await add(p, P); if (!single) await add(p, Q); await cart(p);
  await edit(p, P, '2'); if (!single) await edit(p, Q, '3');
}
async function guarded<T>(action: () => Promise<T>): Promise<T> {
  try { return await action(); } catch { throw new Error('F5_B_SENSITIVE_ACTION_FAILED'); }
}
async function signIn(p: Page) {
  await nav(p).getByRole('link', { name: /^Entrar$/i }).click();
  const password = main(p).getByLabel(/^Senha$/i); await expect(password).toHaveAttribute('type', 'password');
  await guarded(() => main(p).getByLabel(/^Nome(?: de usuário)?$/i).fill(NAME));
  await guarded(() => password.fill(PASSWORD));
  await main(p).getByRole('button', { name: /^Entrar$/i }).click();
  await expect(nav(p).getByRole('button', { name: /^Sair$/i })).toBeVisible();
  await cart(p); await expect(main(p).getByLabel(/Titular do carrinho/i)).toHaveText(A);
}
async function refresh(p: Page) {
  await main(p).getByRole('button', { name: /Atualizar prévia/i }).click();
  await expect(live(p, /^Prévia atualizada/i)).toBeVisible();
}
async function amount(target: Locator, literal: string) {
  const escaped = literal.replace('.', '[.,]');
  await expect(target).toHaveText(new RegExp('^\\s*(?:R\\$\\s*)?' + escaped + '\\s*$'));
}
function intention(cart: Cart) { return cart.lines.map(l => ({ productId: l.productId, quantity: l.quantity })); }
async function kept(p: Page, expected: Cart) {
  await cart(p);
  const current = (await stored(p)).cart;
  expect(current.cartId === expected.cartId && current.ownerSub === expected.ownerSub &&
    equal(intention(current), intention(expected))).toBe(true);
  await expect(rows(p)).toHaveCount(expected.lines.length);
  for (const line of expected.lines) await expect(row(p, line.productId).getByLabel(/^Quantidade$/i)).toHaveValue(String(line.quantity));
}
function unqualifiedClaim(text: string, kind: 'historical-name' | 'rollback'): boolean {
  // Scope explicit denials to each occurrence, never to the whole message:
  // "não comprova rollback, mas houve rollback" still contains an undue claim.
  const claim = kind === 'historical-name' ? /\b(?:nome|snapshot)\s+histórico\s+garantido\b/giu : /\brollback\b/giu;
  const deniedBefore = kind === 'historical-name' ?
    /(?:\bnão\s+(?:é|constitui|representa)\s+(?:(?:um|o)\s+)?|\bsem\s+(?:qualquer\s+)?garantia\s+de\s+(?:(?:um|o)\s+)?|\bnão\s+(?:há|existe)\s+garantia\s+de\s+(?:(?:um|o)\s+)?)$/iu :
    /(?:\bnão\s+(?:comprova|prova|confirma|garante|implica|demonstra|significa|houve|ocorreu)\s+(?:(?:um|o)\s+)?|\bnão\s+(?:é\s+possível|se\s+pode|podemos)\s+(?:afirmar|presumir|confirmar|garantir|comprovar)\s+(?:(?:um|o)\s+)?|\bnão\s+(?:sabemos|se\s+sabe)\s+se\s+(?:houve|ocorreu)\s+(?:(?:um|o)\s+)?|\bsem\s+(?:prova|confirmação|garantia)\s+de\s+(?:(?:um|o)\s+)?)$/iu;
  const deniedAfter = /^\s*[:,]?\s*(?:não\s+(?:(?:é|foi|está)\s+)?(?:comprovado|confirmado|garantido|assegurado|demonstrado)|(?:é|permanece)\s+(?:incerto|desconhecido))\b/iu;
  return text.split(/[.!?;\n]+|\b(?:mas|porém|contudo|entretanto)\b/iu).some(clause =>
    [...clause.matchAll(claim)].some(match => {
      const index = match.index!;
      return !deniedBefore.test(clause.slice(0, index)) && !deniedAfter.test(clause.slice(index + match[0].length));
    }));
}
async function noSuccess(p: Page) {
  await expect(live(p, /Pedido (?:criado|confirmado)|Compra concluída/i)).toHaveCount(0);
  await expect(confirmation(p)).toHaveCount(0);
  expect(await main(p).evaluate((el, id) => !el.textContent?.includes(id), ORDER)).toBe(true);
  expect(unqualifiedClaim(await main(p).innerText(), 'rollback')).toBe(false);
  await expect(main(p).getByText(/Nenhum pedido foi (?:criado|registrado)|Pedido não existe|Pedido (?:foi )?cancelado/i)).toHaveCount(0);
}
async function present(p: Page, single = false) {
  const region = confirmation(p); await expect(region).toBeVisible();
  await expect(live(p, /Pedido (?:criado|confirmado)|Compra concluída/i)).toBeVisible();
  await expect(region.getByLabel(/^Identificador do pedido$/i)).toHaveText(ORDER);
  await expect(region.getByLabel(/^Titular do pedido$/i)).toHaveText(A);
  await expect(region.getByLabel(/^Estado do pedido$/i)).toHaveText(/^(?:WAITING_PAYMENT|Aguardando pagamento)$/i);
  const time = region.locator('time'); await expect(time).toBeVisible();
  await expect(time).toHaveAttribute('datetime', CREATED);
  await expect(time).toHaveText(/(?:2026-11-12|12\/11\/2026).*12:00:00(?:[.,]123)?(?:Z|.*UTC)/);
  const ids = single ? [P] : [P, Q];
  // Item order is asserted from the actual DOM, not set-only membership.
  const actualOrder = await confirmedRows(p).filter({ has: p.getByLabel(/^Quantidade$/i) }).evaluateAll(elements =>
    elements.map(el => ['9223372036854775806', '9007199254740993'].find(id => el.textContent?.includes(id))));
  expect(equal(actualOrder, ids)).toBe(true);
  for (const [id, quantity, price, subtotal] of [[P, '2', '12.00', '24.00'], ...(single ? [] : [[Q, '3', '7.50', '22.50']])]) {
    const line = confirmedRow(p, id!); await expect(line).toContainText(id!);
    await expect(line.getByLabel(/^Quantidade$/i)).toHaveText(quantity!);
    await amount(line.getByLabel(/^Preço unitário$/i), price!); await amount(line.getByLabel(/^Subtotal$/i), subtotal!);
  }
  await amount(region.getByLabel(/^Total do pedido$/i), single ? '24.00' : '46.50');
  const attempts = (await stored(p)).attempts;
  expect(attempts.length === 1 && attempts[0]?.state === 'CONFIRMED' && attempts[0]?.ownerSub === A &&
    equal(attempts[0]?.confirmation, expectedOrder(single))).toBe(true);
}

async function controlled(p: Page, baseURL: string | undefined, info: TestInfo,
  single = false, role: 'CLIENT' | 'ADMIN' = 'CLIENT', quantity = 2) {
  const context: unknown = info.config.metadata.apiContext;
  if (!baseURL || (context !== '' && context !== '/api') || !info.project.name.startsWith('controlled-')) throw new Error('F5_B_PREPARATION_CONTEXT');
  const origin = new URL(baseURL).origin, bearer = token(role), secrets = [NAME, PASSWORD, bearer];
  let posts = 0, logins = 0, expectedPosts = 0, expectedLogins = 0, unsafe = 0, unexpected = 0, leaks = 0, routeErrors = 0;
  let reply: Reply = { status: 201, body: order(single) }, postGate: ReturnType<typeof deferred> | undefined;
  let postDelayMs = 0, fulfilledPosts = 0;
  let catalogPrice = '10.00', catalogName = 'Consulta A';
  const detailReplies = new Map<string, Reply>(), readGates = new Map<string, ReturnType<typeof deferred>>();
  const gates: ReturnType<typeof deferred>[] = [], requested = new Map<string, number>(), delivered = new Map<string, number>();
  const postSeen = deferred();
  const clean = (text: string) => secrets.every(s => !text.includes(s) && !text.includes(JSON.stringify(s).slice(1, -1)));
  p.on('console', message => { if (!clean(message.text())) leaks++; });
  p.on('pageerror', error => { if (!clean(error.message)) leaks++; });
  await p.exposeBinding('__f5StorageLeak', (_source, flag: unknown) => { if (flag === true) leaks++; else unsafe++; });
  await p.addInitScript(values => {
    const native = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      const text = key + String(value);
      if (this === localStorage || values.some(s => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1))) ||
        /"(?:password|representation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(text)) {
        void (window as unknown as { __f5StorageLeak: (flag: boolean) => Promise<void> }).__f5StorageLeak(true);
      }
      return native.call(this, key, value); // Observe/forward, never seed or emulate storage.
    };
  }, secrets);
  await p.clock.install({ time: new Date(NOW) });
  const h = {
    posts: () => posts, fulfilledPosts: () => fulfilledPosts, logins: () => logins, postSeen: postSeen.promise,
    reads: (id: string) => requested.get(id) ?? 0, delivered: (id: string) => delivered.get(id) ?? 0,
    expectCalls(l: number, o = 0) { expectedLogins = l; expectedPosts = o; },
    reply(value: Reply, firstPostDelayMs = 0) { reply = value; postDelayMs = firstPostDelayMs; },
    detail(id: string, value: Reply) { detailReplies.set(id, value); },
    holdDetail(id: string) { const gate = deferred(); readGates.set(id, gate); gates.push(gate); return gate; },
    holdPost() { postGate = deferred(); gates.push(postGate); return postGate; },
    catalogue(price: string, name: string) { catalogPrice = price; catalogName = name; },
    async open() { await p.goto('/#/catalog'); },
    async settle() { await p.clock.runFor(100); },
    async hygiene() {
      const hygienic = await guarded(() => p.evaluate(values => {
        const texts = [location.href, document.documentElement.outerHTML,
          ...Object.keys(sessionStorage), ...Object.values(sessionStorage), ...Object.keys(localStorage), ...Object.values(localStorage)];
        return localStorage.length === 0 && texts.every(t => values.every(s => !t.includes(s) && !t.includes(JSON.stringify(s).slice(1, -1)))) &&
          !Object.values(sessionStorage).some(t => /"(?:password|representation|bearer|accessToken|authorization|headers|loginPayload)"\s*:/i.test(t)) &&
          !['9007199254740992', '9223372036854775807'].some(id => location.href.includes(id));
      }, secrets));
      expect(hygienic && leaks === 0).toBe(true);
    },
    async finish() {
      for (const gate of gates) gate.resolve(); await h.settle(); await h.hygiene();
      expect(unsafe === 0 && unexpected === 0 && routeErrors === 0).toBe(true);
      expect(posts === expectedPosts && logins === expectedLogins).toBe(true);
    },
  };
  active = h;
  await p.route('**/*', async route => {
    try {
      const request = route.request(), url = new URL(request.url()), headers = await request.allHeaders();
      if (!clean(request.url()) || secrets.some(s => request.url().includes(encodeURIComponent(s)))) leaks++;
      if (headers.cookie !== undefined || headers['idempotency-key'] !== undefined) unsafe++;
      const path = url.origin === origin && url.pathname.startsWith(context + '/') ? url.pathname.slice(context.length) : '';
      if (request.method() === 'POST' && path === '/login') {
        logins++;
        try { const v = JSON.parse(request.postData() ?? '');
          if (!equal(Object.keys(v).sort(), ['name', 'password']) || v.name !== NAME || v.password !== PASSWORD ||
            headers.authorization !== undefined || !headers['content-type']?.startsWith('application/json') || url.search !== '') unsafe++;
        } catch { unsafe++; }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: bearer, tokenType: 'Bearer' }) }); return;
      }
      if (request.method() === 'POST' && path === '/orders') {
        const postNumber = ++posts;
        if (headers.authorization !== 'Bearer ' + bearer || request.postData() !== body(single, quantity) ||
          !headers['content-type']?.startsWith('application/json') || url.search !== '') unsafe++;
        const selected = reply, gate = postGate; postSeen.resolve(); if (gate) await gate.promise;
        if (postNumber === 1 && postDelayMs > 0) await delay(postDelayMs);
        await route.fulfill({ status: selected.status, contentType: selected.contentType ?? 'application/json', body: selected.body });
        fulfilledPosts++; return;
      }
      if (request.method() !== 'GET') { unexpected++; await route.abort(); return; }
      if (headers.authorization !== undefined) unsafe++;
      if (request.url() === IMAGE) { await route.fulfill({ contentType: 'image/png', body: PIXEL }); return; }
      if (path === '/products') {
        const params = [...url.searchParams];
        if (new Set(params.map(([k]) => k)).size !== params.length || params.some(([k, v]) =>
          !(k === 'page' && v === '0' || k === 'size' && v === '12' || k === 'name' && v === ''))) unsafe++;
        await route.fulfill({ contentType: 'application/json', body: '{"content":[' + product(P, false, catalogPrice, catalogName) +
          ',' + product(Q) + '],"page":0,"size":12,"totalElements":2,"totalPages":1}' }); return;
      }
      if (path === '/products/' + P || path === '/products/' + Q) {
        if (url.search !== '') unsafe++;
        const id = path.slice('/products/'.length), gate = readGates.get(id);
        const selected: Reply = detailReplies.get(id) ?? { status: 200, body: product(id, true, id === P ? catalogPrice : '7.50', id === P ? catalogName : 'Consulta B') };
        requested.set(id, (requested.get(id) ?? 0) + 1); if (gate) await gate.promise;
        if (selected.fails) { await route.abort('failed'); return; }
        await route.fulfill({ status: selected.status, contentType: selected.contentType ?? 'application/json', body: selected.body });
        delivered.set(id, (delivered.get(id) ?? 0) + 1); return;
      }
      const api = request.resourceType() === 'fetch' || request.resourceType() === 'xhr' ||
        /^(?:\/api)?\/(?:products|orders|login|payments|categories|accounts)(?:\/|$)/.test(url.pathname);
      if (api || url.origin !== origin) { unexpected++; await route.abort(); return; }
      await route.continue(); // Actual Vite document/modules/assets only.
    } catch {
      routeErrors++; try { await route.abort('failed'); } catch { /* Neutral counter, never raw request/error operands. */ }
    }
  });
  return h;
}
type Harness = Awaited<ReturnType<typeof controlled>>;
let active: Harness | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => { if (active) await active.finish(); });

async function ready(p: Page, h: Harness, single = false) {
  await h.open(); await populate(p, single); await signIn(p); await refresh(p);
}
async function repeated(target: Locator) {
  await target.evaluate(el => { const button = el as HTMLButtonElement; button.click(); button.click(); button.click(); });
}
async function locked(p: Page) {
  const expected = structuredClone((await stored(p)).cart);
  const attempts = structuredClone((await stored(p)).attempts.map(a => ({ attemptId: a.attemptId, ownerSub: a.ownerSub, snapshot: a.snapshot })));
  const unchanged = async () => {
    const current = await stored(p);
    expect(equal(current.cart, expected) && equal(current.attempts.map(a => ({ attemptId: a.attemptId, ownerSub: a.ownerSub, snapshot: a.snapshot })), attempts)).toBe(true);
  };
  await expect(confirm(p)).toBeDisabled(); await repeated(confirm(p)); await unchanged();
  await expect(live(p, /Atualizando prévia|Confirmando|Enviando|Aguarde/i)).toBeVisible();
  for (const id of [P, Q]) {
    await expect(row(p, id).getByLabel(/^Quantidade$/i)).toBeDisabled(); await unchanged();
    for (const name of [/Aumentar quantidade/i, /Diminuir quantidade/i, /^Remover$/i]) {
      const control = row(p, id).getByRole('button', { name }); await expect(control).toBeDisabled();
      await control.evaluate(el => (el as HTMLButtonElement).click()); await unchanged();
    }
  }
  await nav(p).getByRole('link', { name: /^Catálogo$/i }).click();
  for (const id of [P, Q]) {
    const control = main(p).getByRole('list', { name: /^Produtos$/i }).getByRole('article')
      .filter({ has: p.locator('a[href="#/products/' + id + '"]') }).getByRole('button', { name: /Adicionar ao carrinho/i });
    await expect(control).toBeDisabled(); await control.evaluate(el => (el as HTMLButtonElement).click()); await unchanged();
  }
  await cart(p); await unchanged();
}

test.describe('F5-B checkout with controlled HTTP', () => {
  for (const role of ['CLIENT', 'ADMIN'] as const) {
    test('US5.1 B01 exact self body and all fresh details before POST / ' + role, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info, false, role); h.expectCalls(1, 1); await ready(page, h);
      expect(h.posts() === 0).toBe(true);
      await expect(main(page).getByLabel(/Comprador|Escolher titular/i)).toHaveCount(0);
      await expect(page.getByRole('link', { name: /Administr|Gerenciar/i })).toHaveCount(0);
      await amount(row(page, P).getByLabel(/^Preço de prévia$/i), '10.00');
      await amount(row(page, Q).getByLabel(/^Preço de prévia$/i), '7.50');
      h.detail(P, { status: 200, body: product(P, true, '11.00') });
      h.detail(Q, { status: 200, body: product(Q, true, '8.00') });
      const response = h.holdPost();
      const before = { [P]: h.reads(P), [Q]: h.reads(Q) }, delivered = { [P]: h.delivered(P), [Q]: h.delivered(Q) };
      const gates = { [P]: h.holdDetail(P), [Q]: h.holdDetail(Q) };
      await confirm(page).click();
      // Accept sequential or concurrent preflight, in either detail-read order.
      await expect.poll(() => h.reads(P) > before[P]! || h.reads(Q) > before[Q]!).toBe(true);
      const first = h.reads(P) > before[P]! ? P : Q, last = first === P ? Q : P;
      gates[first]!.resolve(); await expect.poll(() => h.reads(last) > before[last]!).toBe(true);
      expect(h.posts() === 0).toBe(true); gates[last]!.resolve(); await h.postSeen;
      // The HTTP response remains held: both fresh values must already be in
      // the preview, not merely fetched and then ignored in favor of old data.
      await amount(row(page, P).getByLabel(/^Preço de prévia$/i), '11.00');
      await amount(row(page, P).getByLabel(/^Subtotal de prévia$/i), '22.00');
      await amount(row(page, Q).getByLabel(/^Preço de prévia$/i), '8.00');
      await amount(row(page, Q).getByLabel(/^Subtotal de prévia$/i), '24.00');
      await amount(main(page).getByLabel(/^Total de prévia$/i), '46.00');
      expect(h.posts() === 1 && h.delivered(P) === delivered[P]! + 1 && h.delivered(Q) === delivered[Q]! + 1).toBe(true);
      response.resolve(); await present(page); expect(h.posts() === 1).toBe(true);
      await cart(page); await expect(rows(page)).toHaveCount(0);
    });
  }
  for (const mode of ['network', 'missing', 'invalid-price', 'overflow'] as const) {
    test('US5.2 B02 preflight impediment preserves every line and sends nothing / ' + mode, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1); await ready(page, h);
      const before = structuredClone((await stored(page)).cart);
      h.detail(Q, mode === 'network' ? { status: 200, body: '', fails: true } : mode === 'missing' ? { status: 404, body: '{}' } :
        { status: 200, body: product(Q, true, mode === 'invalid-price' ? '0.00' : '99999999999999999.99') });
      const observed = h.reads(Q); await confirm(page).click(); await expect.poll(() => h.reads(Q) > observed).toBe(true);
      await expect(live(page, /Prévia (?:não atualizada|bloqueada)|Não foi possível|Produto não encontrado|inválido|representável/i)).toBeVisible();
      await kept(page, before); await noSuccess(page); expect(h.posts() === 0 && (await stored(page)).attempts.length === 0).toBe(true);
    });
  }
  for (const repeat of ['same-tick', 'pending'] as const) {
    test('US5.3 B03 composition locked during preflight and POST with one call / ' + repeat, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
      const read = h.holdDetail(P), response = h.holdPost(), baseline = h.reads(P);
      if (repeat === 'same-tick') await repeated(confirm(page)); else await confirm(page).click();
      await expect.poll(() => h.reads(P) > baseline).toBe(true); await locked(page); expect(h.posts() === 0).toBe(true);
      read.resolve(); await h.postSeen;
      const prepared = structuredClone((await stored(page)).attempts);
      expect(prepared.length === 1 && prepared[0]?.ownerSub === A).toBe(true);
      await locked(page); await repeated(confirm(page));
      expect(h.posts() === 1 && equal((await stored(page)).attempts, prepared)).toBe(true);
      response.resolve(); await present(page); expect(h.posts() === 1).toBe(true);
      await cart(page); await expect(rows(page)).toHaveCount(0);
    });
  }
  test('US5.3 B03 T061 keyboard focus stays visible during delayed confirmation', async ({ page, baseURL }, info) => {
    test.setTimeout(60_000); // Allow browser setup and the real ten-second hold.
    const h = await controlled(page, baseURL, info, true, 'CLIENT', 1);
    h.expectCalls(1, 1);
    await h.open(); await add(page, P); await signIn(page); await refresh(page);
    const initial = await stored(page);
    expect(initial.cart.lines.map(line => line.quantity)).toEqual([1]);
    expect(initial.attempts).toHaveLength(0);
    expect(h.posts()).toBe(0);

    const path = info.config.metadata.apiContext + '/orders';
    const delayMs = 10_000;
    h.reply({ status: 502, body: JSON.stringify({ status: 502, error: 'Bad Gateway', path }) }, delayMs);
    const idleRegions = await main(page).getByRole('status').filter({ hasText: /^\s*$/ }).elementHandles();
    expect.soft(idleRegions.length, 'Região de status vazia antes do envio').toBe(1);
    const idleRegion = idleRegions[0];
    if (idleRegion) {
      expect.soft(await idleRegion.getAttribute('aria-live')).toBe('polite');
      expect.soft(await idleRegion.getAttribute('aria-atomic')).toBe('true');
    }
    const button = main(page).getByRole('button', { name: 'Confirmar pedido', exact: true });
    await main(page).getByRole('button', { name: 'Atualizar prévia' }).focus();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    const original = await button.elementHandle();
    const readFocus = await original.evaluateHandle(element => {
      let blurred = false;
      element.addEventListener('blur', () => { blurred = true; }, { once: true });
      return () => {
        const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(element);
        return {
          activeTag: document.activeElement?.tagName,
          originalFocused: document.activeElement === element,
          focusVisible: element.matches(':focus-visible'),
          outlined: outlineStyle !== 'none' && outlineStyle !== 'hidden' && parseFloat(outlineWidth) > 0 &&
            outlineColor !== 'transparent' && outlineColor !== 'rgba(0, 0, 0, 0)',
          blurred,
        };
      };
    });
    const expectedFocus = { activeTag: 'BUTTON', originalFocused: true, focusVisible: true, outlined: true, blurred: false };
    const received = page.waitForResponse(r => new URL(r.url()).pathname === path && r.request().method() === 'POST');
    await page.keyboard.press('Enter');
    await h.postSeen;
    const started = performance.now();
    await expect(button).toBeDisabled();
    const waitingRegion = main(page).getByRole('status').filter({
      has: page.getByRole('heading', { name: 'Confirmando pedido', exact: true }),
    });
    await expect(waitingRegion).toBeVisible();
    const sameRegion = idleRegion !== undefined && await waitingRegion.evaluate((region, idle) => region === idle, idleRegion);
    expect.soft(sameRegion, 'Mesmo nó de status preenchido durante o envio').toBe(true);
    const outsideBusy = await waitingRegion.evaluate(region => region.closest('[aria-busy]') === null);
    expect(outsideBusy, 'Região de status fora do contêiner aria-busy').toBe(true);
    const afterFirstEnter = await readFocus.evaluate(read => read());
    expect.soft(afterFirstEnter, 'Foco pendente após o primeiro Enter').toEqual(expectedFocus);
    await page.keyboard.press('Enter');
    const afterSecondEnter = await readFocus.evaluate(read => read());
    expect.soft(afterSecondEnter, 'Foco pendente após o segundo Enter').toEqual(expectedFocus);
    await expect(button).toBeInViewport({ ratio: 1 });
    const secondEnterMs = Math.round(performance.now() - started);
    expect(secondEnterMs).toBeLessThan(delayMs);

    const response = await received;
    const responseMs = Math.round(performance.now() - started);
    expect(response.status()).toBe(502);
    await expect(main(page).getByRole('heading', { name: 'Aviso da confirmação' })).toBeVisible();
    expect((await stored(page)).attempts.map(attempt => attempt.state)).toEqual(['UNCERTAIN']);
    expect(h.posts()).toBe(1);
    // Every order POST is fulfilled by the route. Only Vite assets may continue upstream.
    expect(h.fulfilledPosts()).toBe(1);
    console.log('T061_CONFIRMATION_FOCUS ' + JSON.stringify({
      afterFirstEnter, afterSecondEnter, secondEnterMs, responseMs, status: response.status(),
      statusRegion: { emptyBefore: idleRegions.length, sameRegion, outsideBusy },
      interceptedPosts: h.posts(), fulfilledPosts: h.fulfilledPosts(),
    }));
  });
  test('US5.4 B04 preview ten is replaced by returned twelve times two equals twenty four', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, true); h.expectCalls(1, 1); await ready(page, h, true);
    await amount(row(page, P).getByLabel(/^Preço de prévia$/i), '10.00');
    await amount(row(page, P).getByLabel(/^Subtotal de prévia$/i), '20.00');
    await confirm(page).click(); await present(page, true);
    await amount(confirmedRow(page, P).getByLabel(/^Preço unitário$/i), '12.00');
    await amount(confirmedRow(page, P).getByLabel(/^Subtotal$/i), '24.00');
  });
  test('US5.5 B05 complete valid 201 exposes exact identity UTC status ordered items and clears matching cart', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
    const before = structuredClone((await stored(page)).cart); await confirm(page).click(); await present(page);
    const result = await stored(page);
    expect(result.attempts[0]?.cartId === before.cartId && result.attempts[0]?.cartRevision === before.revision && result.cart.lines.length === 0).toBe(true);
    await cart(page); await expect(rows(page)).toHaveCount(0); await expect(nav(page).getByRole('button', { name: /^Sair$/i })).toBeVisible();
  });
  test('US5.6 B06 no productName or Location required and optional name is consultation label only', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
    await confirm(page).click(); await present(page);
    for (const [id, name] of [[P, 'Consulta A'], [Q, 'Consulta B']]) {
      const line = confirmedRow(page, id!);
      const nameShown = await line.evaluate((el, label) => el.textContent?.includes(label) === true, name!);
      if (nameShown) await expect(line).toContainText(/nome.*(?:consulta|consultado)|rótulo.*(?:consulta|consumidor)/i);
      expect(unqualifiedClaim(await line.innerText(), 'historical-name')).toBe(false);
    }
    expect(equal((await stored(page)).attempts[0]?.confirmation, expectedOrder())).toBe(true);
  });
  const refusals = [
    ['US5.7', 'E01', 400, 'Bad Request', 'Invalid order data', /dados|entrada|inválid/i],
    ['US5.7', 'E02', 401, 'Unauthorized', 'Authentication required or invalid', /autentic|entrar|sessão/i],
    ['US5.7', 'E03', 403, 'Forbidden', 'Order registration not permitted', /permi|autoriz/i],
    ['US5.7 US5.8', 'E04', 404, 'Not Found', 'Product not found', /produto.*(?:encontr|dispon)/i],
    ['US5.7', 'E05', 422, 'Unprocessable Entity', 'Duplicate product in order', /duplicad/i],
    ['US5.7 US5.8', 'E06', 422, 'Unprocessable Entity', 'Product price is not valid for order', /preço|valor.*inválid/i],
    ['US5.7 US5.8', 'E07', 422, 'Unprocessable Entity', 'Order value cannot be represented', /valor|represent/i],
  ] as const;
  for (const [ids, id, status, error, message, notice] of refusals) {
    test(ids + ' B07 integral usable recusal no correction/login retry / ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(2, 1); await ready(page, h);
      const before = structuredClone((await stored(page)).cart);
      h.reply({ status, body: JSON.stringify({ status, error, message, path: info.config.metadata.apiContext + '/orders' }) });
      await confirm(page).click(); await expect(main(page).getByRole('alert').filter({ hasText: notice })).toBeVisible(); await h.hygiene();
      await kept(page, before); await noSuccess(page);
      expect((await stored(page)).attempts[0]?.state === 'REJECTED' && h.posts() === 1).toBe(true);
      if (status === 401) await expect(nav(page).getByRole('button', { name: /^Sair$/i })).toHaveCount(0);
      else await expect(nav(page).getByRole('button', { name: /^Sair$/i })).toBeVisible();
      await edit(page, P, '1'); await signIn(page); await h.settle();
      expect(h.posts() === 1 && (await stored(page)).cart.lines.length === 2).toBe(true); await noSuccess(page);
    });
  }
  const invalid201 = [
    ['D01', '"accountId":' + A, '"accountId":' + FOREIGN], ['D02', '"total":"46.50"', '"total":"46.51"'],
    ['D03', '"quantity":2', '"quantity":1'], ['D04', '"status":"WAITING_PAYMENT",', ''],
    ['D05', '"productId":' + Q, '"productId":' + P], ['D06', '"subtotal":"24.00"', '"subtotal":"23.99"'],
    ['D07', '"id":' + ORDER, '"id":' + ORDER + ',"id":' + ORDER], ['D08', order(), PASSWORD],
    ['D09', order(), order(true)], ['D10', CREATED, '2026-02-29T12:00:00Z'],
  ] as const;
  for (const [id, from, to] of invalid201) {
    test('US5.5 B08 unusable 201 never fabricates success or clears intent / ' + id, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
      const before = structuredClone((await stored(page)).cart); h.reply({ status: 201, body: order().replace(from, to) });
      const received = page.waitForResponse(r => new URL(r.url()).pathname === info.config.metadata.apiContext + '/orders' && r.request().method() === 'POST');
      await confirm(page).click(); await (await received).finished(); await h.settle(); await h.hygiene();
      await kept(page, before); await noSuccess(page);
      expect((await stored(page)).attempts.every(a => a.state !== 'CONFIRMED') && h.posts() === 1).toBe(true);
    });
  }
  for (const mode of ['wrong-path', 'wrong-status', 'unknown-category', 'private-message', 'html', 'server-error'] as const) {
    test('US5.7 B09 unusable observation is neither success nor known recusal / ' + mode, async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
      const before = structuredClone((await stored(page)).cart), path = info.config.metadata.apiContext + '/orders';
      h.reply(mode === 'html' ? { status: 400, contentType: 'text/html', body: '<html>error</html>' } : mode === 'server-error' ?
        { status: 500, body: JSON.stringify({ status: 500, error: 'Internal Server Error', message: 'Order registration could not be completed', path }) } :
        { status: 400, body: JSON.stringify({ status: mode === 'wrong-status' ? 403 : 400, error: mode === 'unknown-category' ? 'Unknown' : 'Bad Request',
          message: mode === 'private-message' ? PASSWORD : 'Invalid order data', path: mode === 'wrong-path' ? '/wrong/orders' : path }) });
      const received = page.waitForResponse(r => new URL(r.url()).pathname === path && r.request().method() === 'POST');
      await confirm(page).click(); await (await received).finished(); await h.settle(); await h.hygiene();
      await kept(page, before); await noSuccess(page);
      expect((await stored(page)).attempts.every(a => a.state !== 'REJECTED' && a.state !== 'CONFIRMED') && h.posts() === 1).toBe(true);
    });
  }
  test('US5.9 B10 subsequent catalogue and cart never rewrite financial confirmation or remote resources', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); h.expectCalls(1, 1); await ready(page, h);
    await confirm(page).click(); await present(page);
    const recorded = structuredClone((await stored(page)).attempts[0]), expected = structuredClone(expectedOrder());
    const destination = new URL(page.url()).hash; expect(destination.startsWith('#/confirmation/')).toBe(true);
    h.catalogue('999.00', 'Nome atual diferente'); await add(page, P); await cart(page); await edit(page, P, '3'); await refresh(page);
    await amount(row(page, P).getByLabel(/^Preço de prévia$/i), '999.00');
    expect((await stored(page)).cart.lines.length === 1).toBe(true);
    expect(equal((await stored(page)).attempts[0], recorded) && equal((await stored(page)).attempts[0]?.confirmation, expected)).toBe(true);
    await page.evaluate(hash => { location.hash = hash; }, destination); await present(page);
    await cart(page); await expect(row(page, P).getByLabel(/^Quantidade$/i)).toHaveValue('3');
    expect(h.posts() === 1 && equal((await stored(page)).attempts[0]?.confirmation, expected)).toBe(true);
  });
});
