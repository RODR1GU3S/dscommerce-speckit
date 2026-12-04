/**
 * T013 authorship only: B / US1.1–8, no discovery, provider or execution here.
 * Sources: 010 spec/matrix/consumer-behavior, catalogue 006 and detail 002.
 * Runs against the actual app through the received controlled-* projects.
 * The API fixture supplies literal HTTP responses, never HTML/components or search logic.
 * UI contract uses roles/labels: Produtos list, named product articles/headings,
 * name search, page-size control, next/previous buttons, detail links and live states.
 * API context comes from approved config metadata, one context per invocation.
 * Missing app/modules/server at a future gate is preparation-blocked, not functional RED.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';

type Selection = { readonly name?: string; readonly page?: number; readonly size?: number };
interface Plan {
  readonly id: string;
  readonly path: string;
  readonly selection?: Selection;
  readonly body: string;
  readonly status?: number;
  readonly contentType?: string;
  readonly networkFails?: boolean;
  readonly gate?: ReturnType<typeof deferred>;
}
interface Probe {
  writes: number;
  consumed: { path: string; name: string; page: string; size: string }[];
}
const STATE_KEY = 'f1-received-state';
const RECEIVED = JSON.stringify({ cartId: 'received-fixture', ownerSub: '9007199254740993', revision: 7,
  lines: [{ productId: '9223372036854775807', quantity: 2 }] });
const IMAGE = 'https://images.invalid/known.png';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=', 'base64');
const A = '{"id":105,"name":"Fone A","image":"https://images.invalid/a.png","price":10.00}';
const B = '{"id":103,"name":"Fone B","image":"https://images.invalid/b.png","price":12.50}';
const C = '{"id":104,"name":"Fone C","image":"https://images.invalid/c.png","price":0.29}';
const D = '{"id":102,"name":"Fone D","image":"https://images.invalid/d.png","price":1.23}';
const E = '{"id":101,"name":"Fone E","image":"https://images.invalid/e.png","price":20.00}';

// Packing literal wire data is not a reference implementation of any consumer rule.
function product(id: string, name: string, price: string, detail = false): string {
  return '{"id":' + id + ',"name":' + JSON.stringify(name) + ',"image":' + JSON.stringify(IMAGE) + ',"price":' + price +
    (detail ? ',"description":"Descrição conhecida.","categories":["Computers","Electronics"]' : '') + '}';
}
function pageBody(items: readonly string[], page: number, size: number, total: string, pages: number): string {
  return '{"content":[' + items.join(',') + '],"page":' + page + ',"size":' + size +
    ',"totalElements":' + total + ',"totalPages":' + pages + '}';
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
const main = (page: Page) => page.getByRole('main');
const cards = (page: Page) => main(page).getByRole('list', { name: /^Produtos$/i }).getByRole('article');
const search = (page: Page) => main(page).getByRole('searchbox', { name: /Nome do produto|Buscar produtos/i });
const searchButton = (page: Page) => main(page).getByRole('button', { name: /^Buscar$/i });
const next = (page: Page) => main(page).getByRole('button', { name: /Próxima página/i });
const previous = (page: Page) => main(page).getByRole('button', { name: /Página anterior/i });
const live = (page: Page, text: RegExp) => main(page).getByRole('status').or(main(page).getByRole('alert')).filter({ hasText: text });
const readError = (page: Page) => main(page).getByRole('alert').filter({ hasText: /Falha|Não foi possível|Erro ao carregar/i });

function queryMatches(url: URL, plan: Plan): boolean {
  const keys = [...url.searchParams.keys()];
  if (plan.path !== '/products') return keys.length === 0;
  return keys.every((key) => ['name', 'page', 'size'].includes(key)) && new Set(keys).size === keys.length &&
    (url.searchParams.get('name') ?? '') === (plan.selection?.name ?? '') &&
    (url.searchParams.get('page') ?? '0') === String(plan.selection?.page ?? 0) &&
    (url.searchParams.get('size') ?? '12') === String(plan.selection?.size ?? 12);
}

async function controlled(page: Page, baseURL: string | undefined, info: TestInfo, plans: readonly Plan[], options: {
  readonly ineffectiveAbort?: boolean; readonly brokenImage?: boolean;
} = {}) {
  const apiContext: unknown = info.config.metadata.apiContext;
  if ((apiContext !== '' && apiContext !== '/api') || !baseURL || !info.project.name.startsWith('controlled-')) {
    throw new Error('F1_B_PREPARATION_CONTEXT');
  }
  const origin = new URL(baseURL).origin;
  let activePlans = plans;
  const knownGates = new Set(plans.flatMap((plan) => plan.gate ? [plan.gate] : []));
  const calls: { id: string; safe: boolean }[] = [];
  let writes = 0;
  let unexpected = 0;
  let unsafeImages = 0;
  let failedImages = 0;
  page.on('requestfailed', (request) => {
    if (new URL(request.url()).hostname === 'images.invalid') failedImages++;
  });
  await page.addInitScript(({ key, received, ineffectiveAbort }) => {
    // Instrument native storage; seeding is excluded, later writes are counted and forwarded.
    // This opaque sentinel is not a T028 envelope or an implementation of cart recovery.
    sessionStorage.setItem(key, received);
    const probe: Probe = { writes: 0, consumed: [] };
    Object.defineProperty(window, '__f1ReadProbe', { value: probe });
    const set = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    const clear = Storage.prototype.clear;
    Storage.prototype.setItem = function (this: Storage, name: string, value: string) { probe.writes++; return set.call(this, name, value); };
    Storage.prototype.removeItem = function (this: Storage, name: string) { probe.writes++; return remove.call(this, name); };
    Storage.prototype.clear = function (this: Storage) { probe.writes++; return clear.call(this); };
    if (ineffectiveAbort) {
      // Keep real Fetch and response text; only cancellation is made ineffective.
      // Body-consumption observation prevents claiming a cancelled A was applied/ignored.
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof Request ? input.url : input.href, location.href);
        const response = await nativeFetch(input, { ...init, signal: null });
        const text = response.text.bind(response);
        response.text = async () => {
          const body = await text();
          probe.consumed.push({ path: url.pathname, name: url.searchParams.get('name') ?? '',
            page: url.searchParams.get('page') ?? '0', size: url.searchParams.get('size') ?? '12' });
          return body;
        };
        return response;
      };
    }
  }, { key: STATE_KEY, received: RECEIVED, ineffectiveAbort: options.ineffectiveAbort === true });

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['GET', 'HEAD'].includes(request.method())) { writes++; await route.abort(); return; }
    if (url.hostname === 'images.invalid') {
      const headers = await request.allHeaders();
      if (headers.authorization !== undefined || headers.cookie !== undefined) unsafeImages++;
      if (options.brokenImage) await route.abort('failed');
      else await route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
      return;
    }
    const apiRequest = request.resourceType() === 'fetch' || request.resourceType() === 'xhr' ||
      /^(?:\/api)?\/(?:products|login|orders)(?:\/|$)/.test(url.pathname);
    if (apiRequest) {
      const plan = activePlans.find((item) => url.origin === origin && url.pathname === apiContext + item.path && queryMatches(url, item));
      if (!plan) { unexpected++; await route.abort(); return; }
      const headers = await request.allHeaders();
      calls.push({ id: plan.id, safe: request.method() === 'GET' && request.postData() === null &&
        headers.authorization === undefined && headers.cookie === undefined });
      if (plan.gate) await plan.gate.promise;
      if (plan.networkFails) await route.abort('failed');
      else {
        // A navigation may cancel a response. Race tests separately require consumed text.
        try { await route.fulfill({ status: plan.status ?? 200, contentType: plan.contentType ?? 'application/json; charset=utf-8', body: plan.body }); }
        catch { /* no raw transport exception is sent to a reporter */ }
      }
      return;
    }
    if (url.origin !== origin) { unexpected++; await route.abort(); return; }
    await route.continue(); // Actual document/Vite assets, never a supplied fake UI.
  });

  const harness = {
    context: apiContext,
    requests: (id: string) => calls.filter((call) => call.id === id).length,
    failedImages: () => failedImages,
    setPlans(value: readonly Plan[]) { activePlans = value; for (const plan of value) if (plan.gate) knownGates.add(plan.gate); },
    async open(hash = '#/catalog') { await page.goto('/' + hash); },
    async navigate(hash: string) { await page.evaluate((value) => { location.hash = value; }, hash); },
    async consumed(plan: Plan) {
      await expect.poll(() => page.evaluate(({ path, name, pageNumber, size }) => {
        const probe = (window as unknown as { __f1ReadProbe: Probe }).__f1ReadProbe;
        return probe.consumed.some((item) => item.path === path && item.name === name && item.page === pageNumber && item.size === size);
      }, { path: apiContext + plan.path, name: plan.selection?.name ?? '', pageNumber: String(plan.selection?.page ?? 0), size: String(plan.selection?.size ?? 12) })).toBe(true);
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    },
    releaseAll() { for (const gate of knownGates) gate.resolve(); },
    async assertReadOnly() {
      expect(calls.length).toBeGreaterThan(0);
      expect(writes).toBe(0);
      expect(unexpected).toBe(0);
      expect(unsafeImages).toBe(0);
      expect(calls.every((call) => call.safe)).toBe(true);
      const state = await page.evaluate(({ key, received }) => {
        const probe = (window as unknown as { __f1ReadProbe: Probe }).__f1ReadProbe;
        return { writes: probe.writes, unchanged: sessionStorage.getItem(key) === received,
          noExtraState: sessionStorage.length === 1 && localStorage.length === 0 };
      }, { key: STATE_KEY, received: RECEIVED });
      expect(state).toEqual({ writes: 0, unchanged: true, noExtraState: true });
    },
  };
  active = harness;
  return harness;
}

let active: Awaited<ReturnType<typeof controlled>> | undefined;
test.beforeEach(() => { active = undefined; });
test.afterEach(async () => {
  if (active) {
    active.releaseAll();
    await active.assertReadOnly();
  }
});

async function applyFilter(page: Page, value: string) {
  await search(page).fill(value);
  await searchButton(page).click();
}
async function pageSize(page: Page, size: string) {
  const control = main(page).getByLabel(/Produtos por página|Itens por página|Tamanho da página/i);
  if (await control.evaluate((element) => element instanceof HTMLSelectElement)) await control.selectOption(size);
  else { await control.fill(size); await control.press('Enter'); }
}
async function tabTo(page: Page, target: Locator) {
  for (let index = 0; index < 24; index++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}
async function names(page: Page, expected: readonly string[]) {
  await expect(cards(page).getByRole('heading')).toHaveText([...expected]);
}

test.describe('F1-B US1 controlled API, configured context', () => {
  test('US1.1 B01 displays twelve known public products at the default page size', async ({ page, baseURL }, info) => {
    const raw = [product('1','Produto 01','10.00'),product('2','Produto 02','10.00'),product('3','Produto 03','10.00'),
      product('4','Produto 04','10.00'),product('5','Produto 05','10.00'),product('6','Produto 06','10.00'),
      product('7','Produto 07','10.00'),product('8','Produto 08','10.00'),product('9','Produto 09','10.00'),
      product('10','Produto 10','10.00'),product('11','Produto 11','10.00'),product('12','Produto 12','10.00')];
    const h = await controlled(page, baseURL, info, [{ id: 'default', path: '/products', selection: {}, body: pageBody(raw,0,12,'13',2) }]);
    await h.open();
    await names(page, ['Produto 01','Produto 02','Produto 03','Produto 04','Produto 05','Produto 06','Produto 07','Produto 08','Produto 09','Produto 10','Produto 11','Produto 12']);
    await expect(cards(page)).toHaveCount(12);
    const first = cards(page).filter({ has: page.getByRole('heading', { name: 'Produto 01', exact: true }) });
    await expect(first).toContainText(/10[.,]00/);
    await expect(first.getByRole('img', { name: /Produto 01/ })).toBeVisible();
    await expect(first.getByRole('link', { name: /Detalhes/i })).toHaveAttribute('href', /#\/products\/1$/);
    expect(h.requests('default')).toBeGreaterThan(0);
  });

  test('US1.1 B02 announces loading before publishing the catalogue', async ({ page, baseURL }, info) => {
    const gate = deferred();
    const h = await controlled(page, baseURL, info, [{ id: 'loading', path: '/products', selection: {}, body: pageBody([A],0,12,'1',1), gate }]);
    await h.open();
    await expect.poll(() => h.requests('loading')).toBeGreaterThan(0);
    await expect(live(page, /Carregando/i)).toBeVisible();
    await expect(live(page, /Carregando/i)).toHaveAccessibleName(/\S/);
    await expect(cards(page)).toHaveCount(0);
    gate.resolve();
    await names(page, ['Fone A']);
    await expect(live(page, /Carregando/i)).toHaveCount(0);
  });

  test('US1.2 B03 navigates five fixed matches as pages 2/2/1 without losing order', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [
      { id: 'p0', path: '/products', selection: { name:'Fone',size:2,page:0 }, body: pageBody([A,B],0,2,'5',3) },
      { id: 'p1', path: '/products', selection: { name:'Fone',size:2,page:1 }, body: pageBody([C,D],1,2,'5',3) },
      { id: 'p2', path: '/products', selection: { name:'Fone',size:2,page:2 }, body: pageBody([E],2,2,'5',3) },
    ]);
    await h.open('#/catalog?name=Fone&page=0&size=2');
    await names(page, ['Fone A','Fone B']);
    await expect(cards(page).first()).toContainText(/10[.,]00/);
    await expect(cards(page).last()).toContainText(/12[.,]50/);
    await expect(main(page)).toContainText(/5 produtos|Total[^\d]*5/i);
    await expect(previous(page)).toBeDisabled();
    await next(page).click(); await names(page, ['Fone C','Fone D']);
    await expect(cards(page).first()).toContainText(/0[.,]29/);
    await expect(cards(page).last()).toContainText(/1[.,]23/);
    await next(page).click(); await names(page, ['Fone E']);
    await expect(cards(page)).toContainText(/20[.,]00/);
    await expect(next(page)).toBeDisabled();
    await previous(page).click(); await names(page, ['Fone C','Fone D']);
    expect(h.requests('p0') > 0 && h.requests('p1') > 0 && h.requests('p2') > 0).toBe(true);
  });

  const filters = [
    ['Q01','CAFÉ','Café'], ['Q02',' \u00a0CAFÉ\u2003 ','Café'], ['Q03','%','Café 10%'],
    ['Q04','_','Kit_Áudio'], ['Q05','a/b','a/b'], ['Q06','kit  áudio','kit  áudio'],
    ['Q07','Caf%C3%A9','Caf%C3%A9'], ['Q08','+','Café+'], ['Q09','','Produto sem filtro'],
  ] as const;
  for (const [id, filter, resultName] of filters) {
    test('US1.3 ' + id + ' preserves literal filter transport and the known response', async ({ page, baseURL }, info) => {
      const filtered: Plan = { id:'filter',path:'/products',selection:{name:filter},body:pageBody([product('9',resultName,'10.00')],0,12,'1',1) };
      // Empty name and omitted name are the same selection, not two competing fixtures.
      const plans: readonly Plan[] = filter === '' ? [filtered] : [
        { id:'initial',path:'/products',selection:{},body:pageBody([],0,12,'0',0) }, filtered,
      ];
      const h = await controlled(page, baseURL, info, plans);
      await h.open();
      await expect(search(page)).toBeVisible();
      await applyFilter(page, filter);
      await names(page, [resultName]);
      expect(h.requests('filter')).toBeGreaterThan(0);
    });
  }

  test('US1.3 B04 changes a filter from a later page by requesting page zero', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [
      { id:'old',path:'/products',selection:{name:'Fone',page:2,size:2},body:pageBody([E],2,2,'5',3) },
      { id:'new',path:'/products',selection:{name:'Café',page:0,size:2},body:pageBody([product('8','Café','10.00')],0,2,'1',1) },
    ]);
    await h.open('#/catalog?name=Fone&page=2&size=2');
    await names(page, ['Fone E']);
    await applyFilter(page, 'Café');
    await names(page, ['Café']);
    await expect(previous(page)).toBeDisabled();
    expect(h.requests('new')).toBeGreaterThan(0);
  });

  test('US1.3 B05 preserves an accent-sensitive no-match response without local replacement', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [{ id:'accent',path:'/products',selection:{name:'Cafe'},body:pageBody([],0,12,'0',0) }]);
    await h.open('#/catalog?name=Cafe');
    await expect(live(page, /Nenhum produto|Nenhum resultado|Catálogo vazio/i)).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    expect(h.requests('accent')).toBeGreaterThan(0);
  });

  test('US1.4 B06 announces a successful empty catalogue separately from an error', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [{ id:'empty',path:'/products',selection:{},body:pageBody([],0,12,'0',0) }]);
    await h.open();
    await expect(live(page, /Nenhum produto|Nenhum resultado|Catálogo vazio/i)).toBeVisible();
    await expect(live(page, /Nenhum produto|Nenhum resultado|Catálogo vazio/i)).toHaveAccessibleName(/\S/);
    await expect(readError(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
  });

  test('US1.4 B07 a page beyond the set stays empty with its positive totals', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [{ id:'beyond',path:'/products',selection:{name:'Fone',page:3,size:2},body:pageBody([],3,2,'5',3) }]);
    await h.open('#/catalog?name=Fone&page=3&size=2');
    await expect(cards(page)).toHaveCount(0);
    await expect(live(page, /Nenhum produto|Nenhum resultado|Página sem produtos/i)).toBeVisible();
    await expect(main(page)).toContainText(/5 produtos|Total[^\d]*5/i);
    await expect(previous(page)).toBeEnabled();
    expect(h.requests('beyond')).toBeGreaterThan(0);
  });

  test('US1.5 B08 reads a detail outside the filtered page with an exact Long path', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [
      { id:'list',path:'/products',selection:{name:'Fone',size:2},body:pageBody([A,B],0,2,'5',3) },
      { id:'detail',path:'/products/9223372036854775807',body:product('9223372036854775807','Notebook Gamer','4599.90',true) },
    ]);
    await h.open('#/catalog?name=Fone&size=2'); await names(page, ['Fone A','Fone B']);
    await h.navigate('#/products/9223372036854775807');
    await expect(main(page).getByRole('heading', { name:'Notebook Gamer',exact:true })).toBeVisible();
    await expect(main(page)).toContainText('Descrição conhecida.');
    await expect(main(page)).toContainText(/4599[.,]90|4[.,]599[.,]90/);
    await expect(main(page).getByRole('img', { name:/Notebook Gamer/ })).toBeVisible();
    await expect(main(page).getByRole('list', { name:/Categorias/i }).getByRole('listitem')).toHaveText(['Computers','Electronics']);
    expect(h.requests('detail')).toBeGreaterThan(0);
  });

  test('US1.5 B09 announces loading for a directly opened detail', async ({ page, baseURL }, info) => {
    const gate = deferred();
    const h = await controlled(page, baseURL, info, [{ id:'detail',path:'/products/105',body:product('105','Fone A','10.00',true),gate }]);
    await h.open('#/products/105');
    await expect.poll(() => h.requests('detail')).toBeGreaterThan(0);
    await expect(live(page, /Carregando/i)).toBeVisible();
    gate.resolve();
    await expect(main(page).getByRole('heading', { name:'Fone A',exact:true })).toBeVisible();
    await expect(live(page, /Carregando/i)).toHaveCount(0);
  });

  test('US1.6 B10 distinguishes a usable missing detail from failed reading', async ({ page, baseURL }, info) => {
    const context = info.config.metadata.apiContext as string;
    const h = await controlled(page, baseURL, info, [{ id:'missing',path:'/products/999',status:404,
      body:'{"status":404,"error":"Not Found","message":"Product not found","path":"'+context+'/products/999"}' }]);
    await h.open('#/products/999');
    await expect(live(page, /Produto não encontrado|Produto inexistente/i)).toBeVisible();
    await expect(readError(page)).toHaveCount(0);
    await expect(main(page).getByRole('img')).toHaveCount(0);
  });

  const failures = [['E01','network'],['E02','html'],['E03','json'],['E04','server'],['E05','wrong-path']] as const;
  for (const [id, variant] of failures) {
    test('US1.6 ' + id + ' presents an unusable detail as an error without invented product data', async ({ page, baseURL }, info) => {
      const context = info.config.metadata.apiContext as string;
      const h = await controlled(page, baseURL, info, [{ id:'failure',path:'/products/999',networkFails:variant==='network',
        status:variant==='server'?500:variant==='wrong-path'?404:200,contentType:variant==='html'?'text/html':'application/json',
        body:variant==='html'?'<html>UNTRUSTED_RESPONSE</html>':variant==='json'?'{"id":':
          '{"status":'+(variant==='server'?'500':'404')+',"error":"'+(variant==='server'?'Internal Server Error':'Not Found')+'","message":"'+(variant==='wrong-path'?'Product not found':'UNTRUSTED_RESPONSE')+'","path":"'+
          (variant==='wrong-path'?(context===''?'/api/products/999':'/products/999'):context+'/products/999')+'"}' }]);
      await h.open('#/products/999');
      await expect(readError(page)).toBeVisible();
      await expect(readError(page)).toHaveAccessibleName(/\S/);
      await expect(live(page, /Produto não encontrado|Produto inexistente/i)).toHaveCount(0);
      await expect(main(page).getByRole('img')).toHaveCount(0);
      expect(await main(page).evaluate((element) => !element.textContent?.includes('UNTRUSTED_RESPONSE'))).toBe(true);
    });
  }

  test('US1.6 B11 keeps failure distinct from an empty catalogue and retries only after a decision', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [{ id:'failure',path:'/products',selection:{},networkFails:true,body:'' }]);
    await h.open(); await expect(readError(page)).toBeVisible();
    await expect(live(page, /Nenhum produto|Nenhum resultado|Catálogo vazio/i)).toHaveCount(0);
    const before = h.requests('success');
    h.setPlans([{ id:'success',path:'/products',selection:{},body:pageBody([A],0,12,'1',1) }]);
    await main(page).getByRole('button', { name:/Tentar novamente|Repetir leitura/i }).click();
    await names(page, ['Fone A']);
    expect(h.requests('success')).toBeGreaterThan(before);
    await expect(readError(page)).toHaveCount(0);
  });

  test('US1.6 B12 a failed image leaves the product name price and detail navigation usable', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [{ id:'list',path:'/products',selection:{},body:pageBody([A],0,12,'1',1) }], { brokenImage:true });
    await h.open(); await names(page, ['Fone A']);
    await expect.poll(() => h.failedImages()).toBeGreaterThan(0);
    await names(page, ['Fone A']);
    await expect(cards(page)).toContainText(/10[.,]00/);
    await expect(cards(page).getByRole('link', { name:/Detalhes/i })).toHaveAttribute('href', /#\/products\/105$/);
  });

  test('US1.7 B13 a late filter A cannot replace B after real response consumption', async ({ page, baseURL }, info) => {
    const gate = deferred();
    const a: Plan = { id:'A',path:'/products',selection:{name:'A'},body:pageBody([A],0,12,'1',1),gate };
    const h = await controlled(page, baseURL, info, [a,{id:'B',path:'/products',selection:{name:'B'},body:pageBody([B],0,12,'1',1)}], { ineffectiveAbort:true });
    await h.open('#/catalog?name=A');
    await expect.poll(() => h.requests('A')).toBeGreaterThan(0);
    await applyFilter(page, 'B'); await names(page, ['Fone B']);
    gate.resolve(); await h.consumed(a);
    await names(page, ['Fone B']);
    await expect(main(page).getByRole('heading', { name:'Fone A',exact:true })).toHaveCount(0);
  });

  test('US1.7 B14 a late page zero cannot replace the selected second page', async ({ page, baseURL }, info) => {
    const gate = deferred();
    const a: Plan = { id:'p0',path:'/products',selection:{page:0,size:2},body:pageBody([A,B],0,2,'5',3),gate };
    const h = await controlled(page, baseURL, info, [a,{id:'p1',path:'/products',selection:{page:1,size:2},body:pageBody([C,D],1,2,'5',3)}], { ineffectiveAbort:true });
    await h.open('#/catalog?page=0&size=2');
    await expect.poll(() => h.requests('p0')).toBeGreaterThan(0);
    await h.navigate('#/catalog?page=1&size=2'); await names(page, ['Fone C','Fone D']);
    gate.resolve(); await h.consumed(a);
    await names(page, ['Fone C','Fone D']);
  });

  test('US1.7 B15 a late detail cannot replace the newer selected product', async ({ page, baseURL }, info) => {
    const gate = deferred();
    const a: Plan = { id:'A',path:'/products/105',body:product('105','Fone A','10.00',true),gate };
    const h = await controlled(page, baseURL, info, [a,{id:'B',path:'/products/103',body:product('103','Fone B','12.50',true)}], { ineffectiveAbort:true });
    await h.open('#/products/105'); await expect.poll(() => h.requests('A')).toBeGreaterThan(0);
    await h.navigate('#/products/103');
    await expect(main(page).getByRole('heading', { name:'Fone B',exact:true })).toBeVisible();
    gate.resolve(); await h.consumed(a);
    await expect(main(page).getByRole('heading', { name:'Fone B',exact:true })).toBeVisible();
    await expect(main(page).getByRole('heading', { name:'Fone A',exact:true })).toHaveCount(0);
  });

  const legacies = [['L01','0',/0[.,]00/],['L02','0.001',/0[.,]001/],['L03','1e17',/1e17|100000000000000000[.,]00/]] as const;
  for (const [id, lexeme, displayed] of legacies) {
    test('US1.8 ' + id + ' keeps legacy data readable and visibly ineligible without regularization', async ({ page, baseURL }, info) => {
      const body = '{"id":9007199254740993,"name":"Legado","description":"D","image":'+JSON.stringify(IMAGE)+',"price":'+lexeme+',"categories":[]}';
      const h = await controlled(page, baseURL, info, [{id:'legacy',path:'/products/9007199254740993',body}]);
      await h.open('#/products/9007199254740993');
      await expect(main(page).getByRole('heading', { name:'Legado',exact:true })).toBeVisible();
      await expect(main(page)).toContainText(displayed);
      await expect(main(page).getByText(/^D$/)).toBeVisible();
      await expect(main(page).getByText(/Sem categorias|Nenhuma categoria/i)).toBeVisible();
      await expect(live(page, /Indisponível para compra|Não elegível|Preço inválido/i)).toBeVisible();
    });
  }

  test('US1.1 US1.5 B16 keyboard navigation exposes labels status and route focus', async ({ page, baseURL }, info) => {
    const body = pageBody([A],0,12,'1',1);
    const h = await controlled(page, baseURL, info, [
      {id:'initial',path:'/products',selection:{},body},
      ...['F','Fo','Fon','Fone'].map((name) => ({id:'filter',path:'/products',selection:{name},body})),
      {id:'detail',path:'/products/105',body:product('105','Fone A','10.00',true)},
    ]);
    await h.open(); await names(page, ['Fone A']);
    await expect(page.getByRole('navigation', {name:/Principal/i})).toBeVisible();
    await search(page).focus(); await page.keyboard.type('Fone');
    await tabTo(page, searchButton(page)); await page.keyboard.press('Enter');
    await expect.poll(() => h.requests('filter')).toBeGreaterThan(0);
    await names(page, ['Fone A']);
    await expect(live(page, /Resultado|produto|Total|Leitura concluída/i)).toBeVisible();
    await expect(live(page, /Resultado|produto|Total|Leitura concluída/i)).toHaveAccessibleName(/\S/);
    const detail = cards(page).getByRole('link', {name:/Detalhes/i});
    await tabTo(page, detail); await page.keyboard.press('Enter');
    await expect(main(page).getByRole('heading', {level:1})).toBeFocused();
    await expect(main(page).getByRole('heading', {name:'Fone A',exact:true})).toBeVisible();
  });

  for (const [id, width] of [['V01',320],['V02',1280]] as const) {
    test('US1.1 ' + id + ' keeps public controls readable at ' + width + ' CSS pixels', async ({ page, baseURL }, info) => {
      await page.setViewportSize({width,height:720});
      const h = await controlled(page, baseURL, info, [
        {id:'default',path:'/products',selection:{},body:pageBody([A,B],0,12,'2',1)},
        {id:'size',path:'/products',selection:{size:2},body:pageBody([A,B],0,2,'2',1)},
      ]);
      await h.open(); await names(page, ['Fone A','Fone B']);
      await expect(search(page)).toBeVisible(); await expect(searchButton(page)).toBeVisible();
      await pageSize(page, '2'); await expect.poll(() => h.requests('size')).toBeGreaterThan(0);
      await names(page, ['Fone A','Fone B']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  test('US1.5 B17 back and forward remain read-only and do not manufacture an order', async ({ page, baseURL }, info) => {
    const h = await controlled(page, baseURL, info, [
      {id:'list',path:'/products',selection:{},body:pageBody([A],0,12,'1',1)},
      {id:'detail',path:'/products/105',body:product('105','Fone A','10.00',true)},
    ]);
    await h.open(); await names(page, ['Fone A']);
    await cards(page).getByRole('link', {name:/Detalhes/i}).click();
    await expect(main(page).getByRole('heading', {name:'Fone A',exact:true})).toBeVisible();
    await page.goBack(); await names(page, ['Fone A']);
    await page.goForward();
    await expect(main(page).getByRole('heading', {name:'Fone A',exact:true})).toBeVisible();
    await expect(page.getByText(/Pedido confirmado|Compra concluída/i)).toHaveCount(0);
  });
});
