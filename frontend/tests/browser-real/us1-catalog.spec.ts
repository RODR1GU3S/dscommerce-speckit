import { test, expect, add, cart, confirm, FILTER, go, main, productRows, row, status } from './support/harness';

const cards = (page: Parameters<typeof main>[0]) => main(page).getByRole('list', { name: 'Produtos', exact: true }).getByRole('article');
const links = (page: Parameters<typeof main>[0]) => cards(page).getByRole('link', { name: /^Detalhes de / });
type PageBody = { content: { id: unknown; name: string; price: unknown; image: string }[]; totalElements: unknown; totalPages: unknown };
const filtered = '/catalog?' + new URLSearchParams({ name: FILTER, size: '2' });

test('US1.1 catálogo público, ordenação real e página padrão', async ({ page, journey }) => {
  // Stabilize the image elements without contacting external image hosts.
  await page.route('**/*', async route => {
    if (route.request().resourceType() !== 'image') return route.fallback();
    await route.fulfill({ contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') });
  });
  await go(page, '/catalog');
  await expect(cards(page)).toHaveCount(12);
  const call = journey.traffic.find(entry => entry.url.pathname === journey.path('/products'));
  expect(await call?.authorized).toBe(false);
  expect(call?.url.searchParams.get('size')).toBe('12');
  const backend = await journey.read('/products' + call!.url.search);
  expect(backend.status).toBe(200);
  const products = (backend.body as PageBody).content;
  const expectedOrder = products.slice().sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1
    : BigInt(String(a.id)) < BigInt(String(b.id)) ? -1 : 1);
  expect(products.map(product => String(product.id))).toEqual(expectedOrder.map(product => String(product.id)));
  await expect(cards(page).getByRole('heading')).toHaveText(products.map(product => product.name));
  expect(await links(page).evaluateAll(elements => elements.map(element => element.getAttribute('href'))))
    .toEqual(products.map(product => '#/products/' + String(product.id)));
  for (const [index, product] of products.entries()) {
    const [units, decimals = ''] = String(product.price).split('.');
    await expect(cards(page).nth(index).getByText('Preço: ' + units + '.' + decimals.padEnd(2, '0'), { exact: true })).toBeVisible();
    await expect(cards(page).nth(index).getByRole('img', { name: product.name, exact: true }))
      .toHaveAttribute('src', new URL(product.image, page.url()).href);
  }
  expect(journey.posts).toHaveLength(0);
  expect(journey.logins).toHaveLength(0);
});

test('US1.2 filtro real preserva cinco IDs na paginação 2/2/1', async ({ page, journey }) => {
  await go(page, filtered);
  const seen: string[] = [];
  for (const count of [2, 2, 1]) {
    await expect(cards(page)).toHaveCount(count);
    await expect(main(page).getByText('5 produtos. Total de páginas: 3.')).toBeVisible();
    seen.push(...await links(page).evaluateAll(elements =>
      elements.map(element => element.getAttribute('href')!.split('/').at(-1)!)));
    const next = main(page).getByRole('button', { name: 'Próxima página' });
    if (count === 1) await expect(next).toBeDisabled();
    else {
      const newPage = page.waitForResponse(response => response.request().method() === 'GET' &&
        new URL(response.url()).pathname === journey.path('/products'));
      await next.click();
      expect((await newPage).status()).toBe(200);
      await expect(main(page).getByText('Página solicitada: ' + (seen.length / 2 + 1) + '.')).toBeVisible();
    }
  }
  expect([...seen].sort()).toEqual([...journey.ids.filter].sort());
  expect(journey.posts).toHaveLength(0);
});

test('US1.3 nome literal codificado uma vez e vazio sem filtro', async ({ page, journey }) => {
  await go(page, '/catalog');
  const input = main(page).getByRole('searchbox', { name: 'Nome do produto' });
  await expect(cards(page)).toHaveCount(12);
  const withoutFilter = await links(page).evaluateAll(elements => elements.map(element => element.getAttribute('href')));
  const needle = 'fÔNE  aZUL %_';
  await input.fill(needle);
  await main(page).getByRole('button', { name: 'Buscar' }).click();
  await expect(cards(page)).toHaveCount(5);
  const call = journey.traffic.filter(entry => entry.url.pathname === journey.path('/products')).at(-1)!;
  expect(call.url.searchParams.getAll('name')).toEqual([needle]);
  expect(call.url.search).toMatch(/%25_/);
  const response = await journey.read('/products' + call.url.search);
  expect(response.status).toBe(200);
  const serverIds = (response.body as PageBody).content.map(product => String(product.id));
  expect([...serverIds].sort()).toEqual([...journey.ids.filter].sort());
  expect(await links(page).evaluateAll(elements => elements.map(element => element.getAttribute('href'))))
    .toEqual(serverIds.map(id => '#/products/' + id));
  await input.fill('');
  await main(page).getByRole('button', { name: 'Buscar' }).click();
  await expect(cards(page)).toHaveCount(12);
  expect(await links(page).evaluateAll(elements => elements.map(element => element.getAttribute('href')))).toEqual(withoutFilter);
});

test('US1.4 vazio real e página além mantêm significados e totais distintos', async ({ page, journey }) => {
  await go(page, '/catalog?name=sem-correspondencia-010');
  await expect(status(page, 'Nenhum produto nesta página')).toBeVisible();
  await expect(main(page).getByText('0 produtos. Total de páginas: 0.')).toBeVisible();
  await go(page, filtered + '&page=7');
  await expect(main(page).getByText('Página solicitada: 8.')).toBeVisible();
  await expect(main(page).getByText('5 produtos. Total de páginas: 3.')).toBeVisible();
  await expect(status(page, 'Nenhum produto nesta página')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await page.route(url => url.pathname === journey.path('/products'), async route => {
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(200);
    await route.abort('failed');
  }, { times: 1 });
  await go(page, '/catalog?name=sem-correspondencia-010');
  await expect(status(page, 'Não foi possível carregar os produtos')).toBeVisible();
  await expect(status(page, 'Nenhum produto nesta página')).toHaveCount(0);
  await expect(main(page).getByText(/Total de páginas:/)).toHaveCount(0);
  expect(journey.posts).toHaveLength(0);
});

test('US1.5 detalhe real fora do filtro e categorias únicas', async ({ page, journey }) => {
  await go(page, filtered);
  await expect(cards(page)).toHaveCount(2);
  await expect(page.locator('a[href="#/products/' + journey.ids.first + '"]')).toHaveCount(0);
  const imageRequests = new Set<string>();
  page.on('request', request => {
    if (request.resourceType() === 'image') imageRequests.add(request.url());
  });
  await go(page, '/products/' + journey.ids.first);
  await expect(status(page, 'Consumer 010 purchase A')).toBeVisible();
  await expect(main(page).getByText(/10[.,]00/)).toBeVisible();
  await expect(main(page).getByRole('img', { name: /Consumer 010 purchase A/ })).toBeVisible();
  const backend = await journey.read('/products/' + journey.ids.first);
  const product = backend.body as { description: string; image: string; categories: string[] };
  expect(backend.status).toBe(200);
  await expect.poll(() => imageRequests.has(product.image)).toBe(true);
  await expect(main(page).locator('p').and(main(page).getByText(product.description, { exact: true }))).toBeVisible();
  expect(product.categories).toEqual(['Consumer 010 category A', 'Consumer 010 category B']);
  await expect(main(page).getByRole('list', { name: 'Categorias' }).getByRole('listitem'))
    .toHaveText(product.categories);
});

test('US1.6 distingue 404 real de falha de retorno GET e repete somente leitura', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  const missing = '/products/9223372036854775807';
  const real404 = page.waitForResponse(response => journey.matches(response.request(), 'GET', missing));
  await go(page, missing);
  const refusal = await real404;
  expect(refusal.status()).toBe(404);
  expect((await refusal.json() as { path: string }).path).toBe(journey.path(missing));
  await expect(status(page, 'Produto não encontrado')).toBeVisible();
  const existing = '/products/' + journey.ids.second;
  for (const failure of ['transporte', 'json']) {
    if (failure === 'json') {
      await go(page, missing);
      await expect(status(page, 'Produto não encontrado')).toBeVisible();
    }
    await page.route(url => url.pathname === journey.path(existing), async route => {
      const response = await route.fetch({ maxRetries: 0 });
      if (failure === 'transporte') await route.abort('failed');
      else await route.fulfill({ status: response.status(), contentType: 'application/json', body: '{' });
    }, { times: 1 });
    await go(page, existing);
    await expect(status(page, 'Não foi possível carregar o produto')).toBeVisible();
    await expect(main(page).getByText(/Preço:/)).toHaveCount(0);
    await main(page).getByRole('button', { name: /Tentar novamente|Repetir leitura/ }).click();
    await expect(status(page, 'Consumer 010 purchase B')).toBeVisible();
    await cart(page);
    await expect(productRows(page)).toHaveCount(1);
    await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
  }
  expect(journey.traffic.filter(entry => entry.url.pathname === journey.path(existing)).map(entry => entry.method))
    .toEqual(['GET', 'GET', 'GET', 'GET']);
  expect(journey.posts).toHaveLength(0);
});

test('US1.8 legado legível e inelegível, e fronteira decimal/ID exata', async ({ page, journey }) => {
  await go(page, '/products/' + journey.ids.legacy);
  await expect(main(page).getByText('Sem categorias.')).toBeVisible();
  await expect(main(page).getByText(/Preço: 0[.,]00/)).toBeVisible();
  await expect(status(page, 'Indisponível para compra')).toBeVisible();
  await main(page).getByRole('button', { name: 'Adicionar ao carrinho' }).click();
  await cart(page);
  await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
  await expect(status(page, 'Prévia bloqueada')).toBeVisible();
  await expect(row(page, journey.ids.legacy)).toContainText('Preço inválido para compra');
  await expect(confirm(page)).toBeDisabled();
  const legacy = await journey.read('/products/' + journey.ids.legacy);
  expect(legacy.status).toBe(200);
  expect(String((legacy.body as { price: unknown }).price)).toMatch(/^0(?:\.0+)?$/);
  await go(page, '/products/' + journey.ids.large);
  await expect(main(page).getByText('Identificador: 9007199254740993')).toBeVisible();
  await expect(main(page).getByText(/99999999999999999[.,]99/)).toBeVisible();
  expect(journey.posts).toHaveLength(0);
});
