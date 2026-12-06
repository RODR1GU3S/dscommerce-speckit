/**
 * T019 authorship only: B / US2.1–9. No discovery/providers/execution here.
 * Sources: 010 spec, validation-matrix, consumer-behavior and T018 contracts.
 * Exercise the actual app in controlled-* projects; never fulfill the document/UI or seed
 * cart/session state. Fixtures supply literal public HTTP responses only.
 * Semantic UI contract for T023: product add buttons; cart lines as articles or
 * table rows with explicit Remover; labelled quantity editor and +/- buttons;
 * labelled Preço de prévia/Subtotal/Total values; Atualizar prévia action;
 * named live loading/empty/error states and associated quantity errors.
 * Quantity editor takes the complete textual buffer, commits by blur/Enter and
 * restores the previous accepted value on rejection. A native control that cannot
 * deliver a vector is an instrumentation/preparation issue, never functional RED.
 * No CSS classes, domain imports, SUT pricing algorithms or session schema here.
 * API context is metadata.apiContext, once per invocation; three controlled projects.
 * T021/cart.ts, T022/preview.ts and T023 integration remain future dependencies.
 * Missing modules/UI/server at T020 are preparation-blocked, never functional RED.
 * Controlled API/browser observations do not prove the Java backend or R/J/M.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';

interface Plan {
  readonly id: string;
  readonly path: string;
  readonly body: string;
  readonly status?: number;
  readonly contentType?: string;
  readonly networkFails?: boolean;
  readonly gate?: ReturnType<typeof deferred>;
}
const ID_A = '9007199254740993';
const ID_B = '9007199254740992';
const ID_LONG = '9223372036854775807';
const IMAGE = 'https://images.invalid/known.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
// Packing literal wire data is not a cart/preview/eligibility implementation.
function product(id: string, name: string, price: string, detail = false): string {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"image":' + JSON.stringify(IMAGE) +
    ',"price":' + price + (detail ? ',"description":"Descrição conhecida.","categories":[]' : '') + '}';
}
const A = product(ID_A, 'Produto A', '10.00');
const B = product(ID_B, 'Produto B', '7.50');
function catalogue(a = A, b = B): string {
  return '{"content":[' + a + ',' + b + '],"page":0,"size":12,"totalElements":2,"totalPages":1}';
}
const DETAIL_B: Plan = { id: 'detail-B', path: '/products/' + ID_B, body: product(ID_B, 'Produto B', '7.50', true) };
function defaults(body = catalogue()): readonly Plan[] {
  return [
    { id: 'catalogue', path: '/products', body },
    { id: 'detail-A', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '10.00', true) },
    DETAIL_B,
    { id: 'detail-Long', path: '/products/' + ID_LONG, body: product(ID_LONG, 'Produto Long', '0.01', true) },
  ];
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
function queryMatches(url: URL, plan: Plan): boolean {
  const keys = [...url.searchParams.keys()];
  if (plan.path !== '/products') return keys.length === 0;
  return keys.every((key) => ['page', 'size', 'name'].includes(key)) && new Set(keys).size === keys.length &&
    (url.searchParams.get('page') ?? '0') === '0' && (url.searchParams.get('size') ?? '12') === '12' &&
    (url.searchParams.get('name') ?? '') === '';
}
async function controlled(page: Page, baseURL: string | undefined, info: TestInfo, plans = defaults()) {
  const context: unknown = info.config.metadata.apiContext;
  if ((context !== '' && context !== '/api') || !baseURL || !info.project.name.startsWith('controlled-')) {
    throw new Error('F2_B_PREPARATION_CONTEXT');
  }
  const origin = new URL(baseURL).origin;
  let currentPlans = plans;
  const gates = new Set(plans.flatMap((plan) => plan.gate ? [plan.gate] : []));
  const calls: { id: string; safe: boolean }[] = [];
  let posts = 0;
  let writes = 0;
  let unexpected = 0;
  let unsafeImages = 0;
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'POST') posts++;
    if (!['GET', 'HEAD'].includes(request.method())) { writes++; await route.abort(); return; }
    if (url.hostname === 'images.invalid') {
      const headers = await request.allHeaders();
      if (headers.authorization !== undefined || headers.cookie !== undefined) unsafeImages++;
      await route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
      return;
    }
    const apiRequest = request.resourceType() === 'fetch' || request.resourceType() === 'xhr' ||
      /^(?:\/api)?\/(?:products|orders|login)(?:\/|$)/.test(url.pathname);
    if (apiRequest) {
      const plan = currentPlans.find((item) => url.origin === origin && url.pathname === context + item.path && queryMatches(url, item));
      if (!plan) { unexpected++; await route.abort(); return; }
      const headers = await request.allHeaders();
      calls.push({ id: plan.id, safe: request.method() === 'GET' && request.postData() === null &&
        headers.authorization === undefined && headers.cookie === undefined && headers['idempotency-key'] === undefined });
      if (plan.gate) await plan.gate.promise;
      if (plan.networkFails) await route.abort('failed');
      else {
        try { await route.fulfill({ status: plan.status ?? 200,
          contentType: plan.contentType ?? 'application/json; charset=utf-8', body: plan.body }); }
        catch { /* A cancelled GET exposes no raw transport exception to the reporter. */ }
      }
      return;
    }
    if (url.origin !== origin) { unexpected++; await route.abort(); return; }
    await route.continue(); // Actual document/Vite assets, no manufactured cart UI.
  });
  const harness = {
    context,
    requests: (id: string) => calls.filter((call) => call.id === id).length,
    async open(hash = '#/catalog') { await page.goto('/' + hash); },
    setPlans(value: readonly Plan[]) {
      currentPlans = value;
      for (const plan of value) if (plan.gate) gates.add(plan.gate);
    },
    releaseAll() { for (const gate of gates) gate.resolve(); },
    async noWrites() {
      expect(posts).toBe(0);
      expect(writes).toBe(0);
      expect(unexpected).toBe(0);
      expect(unsafeImages).toBe(0);
      expect(calls.every((call) => call.safe)).toBe(true);
    },
  };
  active = harness;
  return harness;
}
let active: Awaited<ReturnType<typeof controlled>> | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => {
  if (active) { active.releaseAll(); await active.noWrites(); }
});

const main = (page: Page) => page.getByRole('main');
const nav = (page: Page) => page.getByRole('navigation', { name: /Principal/i });
const cards = (page: Page) => main(page).getByRole('list', { name: /^Produtos$/i }).getByRole('article');
const card = (page: Page, id: string) => cards(page).filter({ has: page.locator('a[href="#/products/' + id + '"]') });
// Both responsive cards and semantic tables are allowed, without a CSS/layout contract.
const lines = (page: Page) => main(page).getByRole('article').or(main(page).getByRole('row'))
  .filter({ has: page.getByRole('button', { name: /Remover/i }) });
const line = (page: Page, id: string) => lines(page).filter({ hasText: id });
const quantity = (row: Locator) => row.getByLabel(/Quantidade/i);
const remove = (row: Locator) => row.getByRole('button', { name: /Remover/i });
const increment = (row: Locator) => row.getByRole('button', { name: /Aumentar quantidade|Incrementar quantidade/i });
const decrement = (row: Locator) => row.getByRole('button', { name: /Diminuir quantidade|Decrementar quantidade/i });
const unitPrice = (row: Locator) => row.getByLabel(/^Preço (?:unitário )?de prévia$/i);
const subtotal = (row: Locator) => row.getByLabel(/^Subtotal(?: de prévia)?$/i);
const total = (page: Page) => main(page).getByLabel(/^Total(?: de prévia)?$/i);
const confirm = (page: Page) => main(page).getByRole('button', { name: /Confirmar (?:compra|pedido)/i });
const refresh = (page: Page) => main(page).getByRole('button', { name: /Atualizar prévia|Atualizar preços|Repetir leitura|Tentar novamente/i });
const live = (page: Page, text: RegExp) => main(page).getByRole('status').or(main(page).getByRole('alert')).filter({ hasText: text });
const quantityError = (page: Page) => main(page).getByRole('alert').filter({ hasText: /Quantidade|inteiro|capacidade|limite/i });
const PREVIEW_FAILURE = /Prévia (?:não atualizada|desatualizada)|Falha.*prévia|Não foi possível atualizar/i;
const UNAVAILABLE = /Não calculável|Não representável|Indisponível|Excede.*capacidade/i;
async function amount(target: Locator, expected: RegExp) {
  // Only display syntax alternatives, never calculation/rounding of an expected amount.
  await expect(target).toHaveText(new RegExp('^\\s*(?:R\\$\\s*)?(?:' + expected.source + ')\\s*$', 'i'));
}
async function unavailableAmount(target: Locator) {
  await expect(target).toContainText(UNAVAILABLE);
  await expect(target).not.toContainText(/[0-9]+[.,][0-9]{2}/); // No invented zero or partial total.
}
async function openCart(page: Page) {
  await nav(page).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(/^Carrinho$/i);
}
async function addFromCatalogue(page: Page, id: string) {
  // Tolerate either staying in the catalogue or navigating after an addition.
  await nav(page).getByRole('link', { name: /^Catálogo$/i }).click();
  await card(page, id).getByRole('button', { name: /Adicionar ao carrinho/i }).click();
}
async function edit(row: Locator, value: string) {
  const field = quantity(row);
  await field.fill(value); // Full literal buffer: do not pre-parse/coerce for the app.
  await field.press('Tab');
}
async function currentPair(page: Page) {
  await addFromCatalogue(page, ID_A);
  await addFromCatalogue(page, ID_B);
  await openCart(page);
  await edit(line(page, ID_A), '2');
  await edit(line(page, ID_B), '3');
  await refresh(page).click();
  await amount(total(page), /42[.,]50/);
}
async function retainedPair(page: Page) {
  await expect(lines(page)).toHaveCount(2);
  await expect(quantity(line(page, ID_A))).toHaveValue('2');
  await expect(quantity(line(page, ID_B))).toHaveValue('3');
  await expect(line(page, ID_A)).toContainText('Produto A');
  await expect(line(page, ID_B)).toContainText('Produto B');
}
async function associatedQuantityError(page: Page, row: Locator) {
  const field = quantity(row);
  await expect(quantityError(page)).toBeVisible();
  await expect(quantityError(page)).toHaveAccessibleName(/\S/);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  const associated = await field.evaluate((element) => {
    const ids = [element.getAttribute('aria-describedby'), element.getAttribute('aria-errormessage')]
      .filter((value): value is string => value !== null).join(' ').split(/\s+/).filter(Boolean);
    return ids.some((id) => /Quantidade|inteiro|capacidade|limite/i.test(document.getElementById(id)?.textContent ?? ''));
  });
  expect(associated).toBe(true);
}
async function tabTo(page: Page, target: Locator) {
  for (let count = 0; count < 32; count++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test.describe('F2-B US2 anonymous cart, controlled API and configured context', () => {
  test('US2.1 B01 empty cart shows zero and a catalogue path with confirmation disabled', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info);
    await h.open('#/cart');
    await expect(lines(page)).toHaveCount(0);
    await expect(live(page, /Carrinho vazio|Nenhum item/i)).toBeVisible();
    await expect(live(page, /Carrinho vazio|Nenhum item/i)).toHaveAccessibleName(/\S/);
    await amount(total(page), /0[.,]00/);
    await expect(confirm(page)).toBeDisabled();
    const catalogueLink = main(page).getByRole('link', { name: /Catálogo|Continuar comprando/i });
    await expect(catalogueLink).toHaveAttribute('href', '#/catalog');
    await catalogueLink.click();
    await expect(cards(page)).toHaveCount(2);
  });

  test('US2.2 B02 shows exact IDs line fields subtotals 20.00 and 22.50 and total 42.50', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    await currentPair(page); await retainedPair(page);
    await expect(line(page, ID_A)).toContainText(ID_A);
    await expect(line(page, ID_B)).toContainText(ID_B);
    await amount(unitPrice(line(page, ID_A)), /10[.,]00/);
    await amount(unitPrice(line(page, ID_B)), /7[.,]50/);
    await amount(subtotal(line(page, ID_A)), /20[.,]00/);
    await amount(subtotal(line(page, ID_B)), /22[.,]50/);
    await amount(total(page), /42[.,]50/); // No freight, discount or other charge.
    await expect(main(page).getByText(/Prévia/i).first()).toBeVisible();
  });

  test('US2.3 B03 another addition changes the unique line from two to three and keeps the other', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    await addFromCatalogue(page, ID_A); await openCart(page); await refresh(page).click();
    await expect(lines(page)).toHaveCount(2);
    await expect(line(page, ID_A)).toHaveCount(1);
    await expect(quantity(line(page, ID_A))).toHaveValue('3');
    await expect(quantity(line(page, ID_B))).toHaveValue('3');
    await amount(subtotal(line(page, ID_A)), /30[.,]00/);
    await amount(subtotal(line(page, ID_B)), /22[.,]50/);
    await amount(total(page), /52[.,]50/);
  });

  test('US2.3 B04 adjacent Long IDs with equal names remain two distinct lines', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [
      { id: 'catalogue', path: '/products', body: catalogue(product(ID_A, 'Mesmo nome', '10.00'), product(ID_B, 'Mesmo nome', '7.50')) },
      { id: 'same-A', path: '/products/' + ID_A, body: product(ID_A, 'Mesmo nome', '10.00', true) },
      { id: 'same-B', path: '/products/' + ID_B, body: product(ID_B, 'Mesmo nome', '7.50', true) },
    ]);
    await h.open(); await addFromCatalogue(page, ID_A); await addFromCatalogue(page, ID_B); await openCart(page);
    await refresh(page).click();
    await expect(lines(page)).toHaveCount(2);
    await expect(line(page, ID_A)).toContainText('Mesmo nome');
    await expect(line(page, ID_B)).toContainText('Mesmo nome');
    await expect(quantity(line(page, ID_A))).toHaveValue('1');
    await expect(quantity(line(page, ID_B))).toHaveValue('1');
    await amount(total(page), /17[.,]50/);
  });

  test('US2.3 B05 a directly opened detail outside the catalogue can add its exact Long ID', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open('#/products/' + ID_LONG);
    await expect(main(page).getByRole('heading', { name: 'Produto Long', exact: true })).toBeVisible();
    await main(page).getByRole('button', { name: /Adicionar ao carrinho/i }).click();
    await openCart(page); await refresh(page).click();
    await expect(lines(page)).toHaveCount(1);
    await expect(line(page, ID_LONG)).toContainText('Produto Long');
    await expect(quantity(line(page, ID_LONG))).toHaveValue('1');
    await amount(total(page), /0[.,]01/);
    expect(h.requests('detail-Long')).toBeGreaterThan(0);
  });

  test('US2.4 B06 replacing a quantity updates only that line and its estimate', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    await edit(line(page, ID_A), '4'); await refresh(page).click();
    await expect(quantity(line(page, ID_A))).toHaveValue('4');
    await expect(quantity(line(page, ID_B))).toHaveValue('3');
    await amount(subtotal(line(page, ID_A)), /40[.,]00/);
    await amount(subtotal(line(page, ID_B)), /22[.,]50/);
    await amount(total(page), /62[.,]50/);
  });

  test('US2.4 B07 increment and decrement update exact amounts without changing another line', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    await increment(line(page, ID_B)).click(); await refresh(page).click();
    await expect(quantity(line(page, ID_B))).toHaveValue('4');
    await amount(subtotal(line(page, ID_B)), /30[.,]00/); await amount(total(page), /50[.,]00/);
    await decrement(line(page, ID_B)).click(); await refresh(page).click();
    await retainedPair(page); await amount(total(page), /42[.,]50/);
  });

  test('US2.5 B08 decrement at one preserves the line and removal is a separate explicit action', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    await addFromCatalogue(page, ID_A); await openCart(page);
    const step = decrement(line(page, ID_A));
    if (await step.isEnabled()) {
      await step.click();
      await expect(live(page, /mínim|Quantidade|Remover/i)).toBeVisible();
    } else await expect(step).toBeDisabled();
    await expect(quantity(line(page, ID_A))).toHaveValue('1');
    await expect(lines(page)).toHaveCount(1);
    await expect(remove(line(page, ID_A))).toHaveAccessibleName(/Remover/i);
    await remove(line(page, ID_A)).click();
    await expect(lines(page)).toHaveCount(0);
    await expect(live(page, /Carrinho vazio|Nenhum item/i)).toBeVisible();
    await amount(total(page), /0[.,]00/); await expect(confirm(page)).toBeDisabled();
  });

  test('US2.5 B09 explicit removal of one line preserves the other and its subtotal', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    await remove(line(page, ID_A)).click(); await refresh(page).click();
    await expect(lines(page)).toHaveCount(1); await expect(line(page, ID_A)).toHaveCount(0);
    await expect(quantity(line(page, ID_B))).toHaveValue('3');
    await amount(subtotal(line(page, ID_B)), /22[.,]50/); await amount(total(page), /22[.,]50/);
  });

  const invalid = [['Q01', '0'], ['Q02', '-1'], ['Q03', '1.5'], ['Q04', 'abc'],
    ['Q05', '2147483648'], ['Q06', '']] as const;
  for (const [id, raw] of invalid) {
    test('US2.6 ' + id + ' rejects the whole input and restores the previous quantity field and totals', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
      await edit(line(page, ID_A), raw);
      await associatedQuantityError(page, line(page, ID_A));
      await retainedPair(page);
      await amount(subtotal(line(page, ID_A)), /20[.,]00/);
      await amount(subtotal(line(page, ID_B)), /22[.,]50/); await amount(total(page), /42[.,]50/);
    });
  }

  test('US2.6 B10 a valid correction changes only the edited field and clears its invalid state', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    await edit(line(page, ID_A), '0'); await associatedQuantityError(page, line(page, ID_A));
    await expect(quantity(line(page, ID_A))).toHaveValue('2');
    await edit(line(page, ID_A), '3'); await refresh(page).click();
    await expect(quantity(line(page, ID_A))).toHaveValue('3');
    await expect(quantity(line(page, ID_A))).not.toHaveAttribute('aria-invalid', 'true');
    await expect(quantityError(page)).toHaveCount(0);
    await expect(quantity(line(page, ID_B))).toHaveValue('3'); await amount(total(page), /52[.,]50/);
  });

  test('US2.7 B11 accepts maximum quantity with a representable penny-price subtotal', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open('#/products/' + ID_LONG);
    await main(page).getByRole('button', { name: /Adicionar ao carrinho/i }).click(); await openCart(page);
    await edit(line(page, ID_LONG), '2147483647'); await refresh(page).click();
    await expect(quantity(line(page, ID_LONG))).toHaveValue('2147483647');
    await amount(subtotal(line(page, ID_LONG)), /21474836[.,]47|21[.,]474[.,]836[.,]47/);
    await amount(total(page), /21474836[.,]47|21[.,]474[.,]836[.,]47/);
  });

  test('US2.7 B12 increment at capacity preserves the maximum field and does not wrap or truncate', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    await addFromCatalogue(page, ID_A); await openCart(page); await edit(line(page, ID_A), '2147483647');
    const step = increment(line(page, ID_A));
    if (await step.isEnabled()) { await step.click(); await associatedQuantityError(page, line(page, ID_A)); }
    else await expect(step).toBeDisabled();
    await expect(lines(page)).toHaveCount(1); await expect(quantity(line(page, ID_A))).toHaveValue('2147483647');
  });

  test('US2.7 B13 adding the same product above capacity rejects the addition without a duplicate line', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    await addFromCatalogue(page, ID_A); await openCart(page); await edit(line(page, ID_A), '2147483647');
    await addFromCatalogue(page, ID_A);
    await expect(live(page, /Quantidade|capacidade|limite/i)).toBeVisible();
    await openCart(page); await expect(lines(page)).toHaveCount(1);
    await expect(quantity(line(page, ID_A))).toHaveValue('2147483647');
  });

  test('US2.7 B14 a nonrepresentable subtotal is announced without reducing the maximum quantity', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    await addFromCatalogue(page, ID_A); await openCart(page); await edit(line(page, ID_A), '2147483647');
    h.setPlans([{ id: 'overflow', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '99999999999999999.99', true) }]);
    await refresh(page).click();
    await expect(live(page, /Subtotal|Valor|Prévia/i).filter({ hasText: UNAVAILABLE })).toBeVisible();
    await expect(lines(page)).toHaveCount(1); await expect(quantity(line(page, ID_A))).toHaveValue('2147483647');
    await amount(unitPrice(line(page, ID_A)), /99999999999999999[.,]99|99(?:[.,]999){5}[.,]99/);
    await unavailableAmount(subtotal(line(page, ID_A))); await unavailableAmount(total(page));
    await expect(confirm(page)).toBeDisabled();
  });

  test('US2.7 B15 overflowing total keeps both valid subtotals without publishing a partial total', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    h.setPlans([
      { id: 'sum-A', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '49999999999999999.99', true) },
      { id: 'sum-B', path: '/products/' + ID_B, body: product(ID_B, 'Produto B', '0.01', true) },
    ]);
    await refresh(page).click(); await retainedPair(page);
    await amount(subtotal(line(page, ID_A)), /99999999999999999[.,]98|99(?:[.,]999){5}[.,]98/);
    await amount(subtotal(line(page, ID_B)), /0[.,]03/);
    await unavailableAmount(total(page)); await expect(confirm(page)).toBeDisabled();
  });

  test('US2.8 B16 a missing selected product remains signalled until explicit removal', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    h.setPlans([
      { id: 'missing', path: '/products/' + ID_A, status: 404,
        body: '{"status":404,"error":"Not Found","message":"Product not found","path":"' + h.context + '/products/' + ID_A + '"}' },
      DETAIL_B,
    ]);
    await refresh(page).click(); await retainedPair(page);
    await expect(line(page, ID_A)).toContainText(/Produto (?:não encontrado|removido)|Indisponível/i);
    await unavailableAmount(subtotal(line(page, ID_A))); await unavailableAmount(total(page));
    await expect(confirm(page)).toBeDisabled();
    await remove(line(page, ID_A)).click();
    h.setPlans([{ id: 'remaining', path: '/products/' + ID_B, body: product(ID_B, 'Produto B', '7.50', true) }]);
    await refresh(page).click(); await expect(lines(page)).toHaveCount(1);
    await expect(quantity(line(page, ID_B))).toHaveValue('3'); await amount(total(page), /22[.,]50/);
  });

  const legacy = [['L01', '0', /0[.,]00/], ['L02', '-1', /-1[.,]00/],
    ['L03', '0.001', /0[.,]001/], ['L04', '1e17', /1e17|100000000000000000[.,]00|100(?:[.,]000){5}[.,]00/]] as const;
  for (const [id, lexeme, displayed] of legacy) {
    test('US2.8 ' + id + ' keeps the selected item and original invalid price readable without inventing a subtotal', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
      h.setPlans([
        { id: 'legacy', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', lexeme, true) },
        DETAIL_B,
      ]);
      await refresh(page).click(); await retainedPair(page);
      await expect(line(page, ID_A)).toContainText(/Preço inválido|Não elegível|Indisponível para compra/i);
      await amount(unitPrice(line(page, ID_A)), displayed);
      await unavailableAmount(subtotal(line(page, ID_A))); await unavailableAmount(total(page));
      await amount(subtotal(line(page, ID_B)), /22[.,]50/); await expect(confirm(page)).toBeDisabled();
    });
  }

  test('US2.8 B17 a deliberate reread can recover a corrected price without changing quantities', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    h.setPlans([
      { id: 'zero', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '0', true) }, DETAIL_B,
    ]);
    await refresh(page).click(); await expect(line(page, ID_A)).toContainText(/Preço inválido|Não elegível|Indisponível para compra/i);
    h.setPlans([
      { id: 'corrected', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '12.00', true) }, DETAIL_B,
    ]);
    await refresh(page).click(); await retainedPair(page);
    await amount(subtotal(line(page, ID_A)), /24[.,]00/); await amount(total(page), /46[.,]50/);
    await expect(line(page, ID_A).getByText(/Preço inválido|Não elegível|Indisponível para compra/i)).toHaveCount(0);
    await expect(confirm(page)).toBeEnabled();
  });

  const failures = [['N01', 'network'], ['N02', 'html'], ['N03', 'json'],
    ['N04', 'server'], ['N05', '404-path'], ['N06', 'schema']] as const;
  for (const [id, variant] of failures) {
    test('US2.9 ' + id + ' distinguishes failed preview from missing or invalid product and preserves every line', async ({ page, baseURL }, info) => {
      const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
      const wrongContext = h.context === '' ? '/api' : '';
      const body = variant === 'html' ? '<html>UNTRUSTED_F2_RESPONSE</html>' : variant === 'json' ? '{"id":' :
        variant === 'schema' ? '{"id":' + ID_A + ',"name":"Produto A","description":"D","image":"x","categories":[]}' :
        '{"status":' + (variant === '404-path' ? '404' : '500') + ',"error":"' +
        (variant === '404-path' ? 'Not Found' : 'Internal Server Error') + '","message":"' +
        (variant === '404-path' ? 'Product not found' : 'UNTRUSTED_F2_RESPONSE') + '","path":"' +
        (variant === '404-path' ? wrongContext : h.context) + '/products/' + ID_A + '"}';
      h.setPlans([
        { id: 'failure', path: '/products/' + ID_A, body, networkFails: variant === 'network',
          status: variant === '404-path' ? 404 : variant === 'server' ? 500 : 200,
          contentType: variant === 'html' ? 'text/html' : 'application/json' }, DETAIL_B,
      ]);
      await refresh(page).click(); await retainedPair(page);
      await expect(live(page, PREVIEW_FAILURE)).toBeVisible();
      await expect(live(page, PREVIEW_FAILURE)).toHaveAccessibleName(/\S/);
      await expect(line(page, ID_A).getByText(/Produto não encontrado|Produto removido|Preço inválido/i)).toHaveCount(0);
      await unavailableAmount(total(page)); await expect(confirm(page)).toBeDisabled();
      expect(await main(page).evaluate((element) => !element.textContent?.includes('UNTRUSTED_F2_RESPONSE'))).toBe(true);
    });
  }

  test('US2.9 B18 preview loading is announced with preserved quantities and blocked confirmation', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    const gate = deferred();
    h.setPlans([
      { id: 'loading', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '12.00', true), gate }, DETAIL_B,
    ]);
    try {
      await refresh(page).click(); await expect.poll(() => h.requests('loading')).toBeGreaterThan(0);
      await expect(live(page, /Atualizando prévia|Carregando prévia/i)).toBeVisible();
      await expect(live(page, /Atualizando prévia|Carregando prévia/i)).toHaveAccessibleName(/\S/);
      await retainedPair(page); await expect(confirm(page)).toBeDisabled();
    } finally { gate.resolve(); }
    await amount(total(page), /46[.,]50/); await retainedPair(page);
    await expect(live(page, /Atualizando prévia|Carregando prévia/i)).toHaveCount(0);
  });

  test('US2.9 B19 recovery repeats public reads only after the explicit retry action', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
    h.setPlans([{ id: 'failure', path: '/products/' + ID_A, body: '', networkFails: true }, DETAIL_B]);
    await refresh(page).click(); await expect(live(page, PREVIEW_FAILURE)).toBeVisible();
    const failedReads = h.requests('failure'); expect(failedReads).toBeGreaterThan(0);
    h.setPlans([
      { id: 'recovered', path: '/products/' + ID_A, body: product(ID_A, 'Produto A', '12.00', true) }, DETAIL_B,
    ]);
    // Give ordinary rendering two frames; a deliberate retry is a separate action.
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    expect(h.requests('recovered')).toBe(0);
    await retainedPair(page); await expect(confirm(page)).toBeDisabled();
    await refresh(page).click(); await amount(total(page), /46[.,]50/);
    expect(h.requests('recovered')).toBeGreaterThan(0);
    await expect(live(page, PREVIEW_FAILURE)).toHaveCount(0); await retainedPair(page);
  });

  test('US2.4 US2.5 B20 labelled quantity and explicit removal work through keyboard and focus', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info); await h.open();
    const addButton = card(page, ID_A).getByRole('button', { name: /Adicionar ao carrinho/i });
    await addButton.focus(); await page.keyboard.press('Enter');
    const cartLink = nav(page).getByRole('link', { name: /^Carrinho$/i });
    await cartLink.focus(); await page.keyboard.press('Enter');
    const field = quantity(line(page, ID_A));
    await expect(field).toHaveAccessibleName(/Quantidade/i);
    await field.focus(); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.type('2'); await page.keyboard.press('Enter');
    await expect(field).toHaveValue('2');
    const up = increment(line(page, ID_A)); await tabTo(page, up); await expect(up).toBeFocused();
    await page.keyboard.press('Enter'); await expect(field).toHaveValue('3');
    const removeButton = remove(line(page, ID_A)); await tabTo(page, removeButton); await expect(removeButton).toBeFocused();
    await page.keyboard.press('Enter'); await expect(lines(page)).toHaveCount(0);
    await expect(live(page, /Carrinho vazio|Nenhum item/i)).toBeVisible();
    await expect(live(page, /Carrinho vazio|Nenhum item/i)).toHaveAccessibleName(/\S/);
  });

  for (const [id, width] of [['V01', 320], ['V02', 1280]] as const) {
    test('US2.2 ' + id + ' keeps cart labels quantities and exact amounts readable at ' + width + ' CSS pixels', async ({ page, baseURL }, info) => {
      await page.setViewportSize({ width, height: 720 });
      const h = await controlled(page, baseURL, info); await h.open(); await currentPair(page);
      await retainedPair(page); await amount(total(page), /42[.,]50/);
      await expect(quantity(line(page, ID_A))).toBeVisible(); await expect(remove(line(page, ID_A))).toBeVisible();
      await expect(refresh(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});
