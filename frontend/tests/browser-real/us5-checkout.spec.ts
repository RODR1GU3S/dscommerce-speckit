import {
  test, expect, add, cart, confirm, expectRefusal, go, main, orderGate, owner, preview, productRows,
  quantity, receipt, row, status, submitOrder,
} from './support/harness';
import type { OrderLine } from './support/harness';

test('US5.1 prévia e login reais enviam somente itens com IDs inteiros exatos', async ({ page, journey }) => {
  const { large, second } = journey.ids;
  await add(page, large);
  await add(page, second);
  await add(page, second);
  await journey.login(page, 'A');
  await cart(page);
  // The sum would exceed decimal(19,2) with the boundary product alone at
  // its fixture price plus the second item. Use one exact large-ID line here.
  await row(page, second).getByRole('button', { name: 'Remover', exact: true }).click();
  await preview(page);
  expect(journey.posts).toHaveLength(0);
  expect((await submitOrder(page, journey)).status()).toBe(201);
  await expect(receipt(page).getByLabel('Titular do pedido')).toHaveText(journey.ids.A);
  expect(journey.posts).toHaveLength(1);
  expect(journey.posts[0]?.orderBody === '{"items":[{"productId":9007199254740993,"quantity":1}]}',
    'shape, unidade e ID inteiro sem coerção').toBe(true);
  expect(await journey.posts[0]?.authorized).toBe(true);
  const items = (await journey.orders()).filter(line => line.buyerId === journey.ids.A);
  expect(items.map(line => [line.productId, line.quantity, line.unitPrice]))
    .toEqual([[large, 1, '99999999999999999.99']]);
});

for (const condition of ['preço inválido', 'falha de leitura'] as const) {
  test('US5.2 ' + condition + ' impede envio, preservando a composição', async ({ page, journey }) => {
    const { first } = journey.ids;
    await add(page, first);
    await journey.login(page, 'A');
    await cart(page);
    const before = await journey.orders();
    if (condition === 'preço inválido') await journey.price(first, '0');
    else await page.route(url => url.pathname === journey.path('/products/' + first), async route => {
      const response = await route.fetch({ maxRetries: 0 });
      expect(response.status()).toBe(200);
      await route.abort('failed');
    }, { times: 1 });
    await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
    await expect(status(page, condition === 'preço inválido' ? 'Prévia bloqueada' : 'Prévia não atualizada')).toBeVisible();
    await expect(confirm(page)).toBeDisabled();
    await expect(row(page, first).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
    expect(journey.posts).toHaveLength(0);
    expect(await journey.orders()).toEqual(before);
  });
}

test('US5.3 atraso real bloqueia edição e duplo clique mantém um único snapshot', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  await quantity(page, journey.ids.first, 2);
  const gate = await orderGate(page, journey);
  try {
    await confirm(page).evaluate(button => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    expect(await gate.received).toBe(201);
    await expect(confirm(page)).toBeDisabled();
    await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toBeDisabled();
    await expect(row(page, journey.ids.first).getByRole('button', { name: 'Remover', exact: true })).toBeDisabled();
    await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
    expect(journey.posts).toHaveLength(1);
    expect(journey.posts[0]?.orderBody === '{"items":[{"productId":' + journey.ids.first + ',"quantity":2}]}',
      'produto e quantidade do snapshot congelado').toBe(true);
  } finally {
    await gate.release();
  }
  await expect(receipt(page).getByLabel('Quantidade', { exact: true })).toHaveText('2');
  expect((await journey.orders()).filter(line => line.buyerId === journey.ids.A).map(line => [line.productId, line.quantity]))
    .toEqual([[journey.ids.first, 2]]);
  expect(journey.posts).toHaveLength(1);
});

test('US5.4 preço muda após prévia e o 201 de Java é autoridade', async ({ page, journey }) => {
  const { first } = journey.ids;
  await add(page, first);
  await journey.login(page, 'A');
  await cart(page);
  await quantity(page, first, 2);
  await preview(page);
  await expect(row(page, first).getByLabel('Preço de prévia')).toHaveText('10.00');
  const gate = await orderGate(page, journey, { beforeSend: () => journey.price(first, '12.00') });
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
  } finally {
    await gate.release();
  }
  await expect(receipt(page).getByLabel('Preço unitário')).toHaveText('12.00');
  await expect(receipt(page).getByLabel('Subtotal', { exact: true })).toHaveText('24.00');
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('24.00');
  expect((await journey.orders()).find(line => line.buyerId === journey.ids.A)?.unitPrice).toBe('12.00');
  expect(journey.posts).toHaveLength(1);
});

test('US5.5 US5.6 201 real completo, sem productName, e limpeza da composição correspondente', async ({ page, journey }) => {
  const { first, second, A } = journey.ids;
  await add(page, first);
  await add(page, second);
  await journey.login(page, 'A');
  await cart(page);
  await quantity(page, first, 2);
  await quantity(page, second, 3);
  const response = await submitOrder(page, journey);
  expect(response.status()).toBe(201);
  const order = await response.json() as {
    id: number; accountId: number; createdAt: string; status: string; total: string;
    items: { productId: number; quantity: number; unitPrice: string; subtotal: string }[];
  };
  expect(String(order.accountId)).toBe(A);
  expect(order.status).toBe('WAITING_PAYMENT');
  expect(order.total).toBe('42.50');
  expect(order.items.map(item => Object.hasOwn(item, 'productName'))).toEqual([false, false]);
  expect(order.items.map(item => [String(item.productId), item.quantity, item.unitPrice, item.subtotal]))
    .toEqual([[first, 2, '10.00', '20.00'], [second, 3, '7.50', '22.50']]);
  expect(journey.posts[0]?.orderBody ===
    '{"items":[{"productId":' + first + ',"quantity":2},{"productId":' + second + ',"quantity":3}]}',
  'itens inteiros e únicos no POST real').toBe(true);
  await expect(receipt(page).getByLabel('Identificador do pedido')).toHaveText(String(order.id));
  await expect(receipt(page).getByLabel('Titular do pedido')).toHaveText(A);
  await expect(receipt(page).getByLabel('Estado do pedido')).toHaveText('Aguardando pagamento');
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('42.50');
  await expect(receipt(page).locator('time')).toHaveAttribute('datetime', order.createdAt);
  const items = receipt(page).getByRole('article');
  await expect(items).toHaveCount(order.items.length);
  for (const item of order.items) {
    const line = items.filter({ has: page.getByText('Identificador do produto: ' + item.productId, { exact: true }) });
    await expect(line).toHaveCount(1);
    await expect(line.getByLabel('Quantidade', { exact: true })).toHaveText(String(item.quantity));
    await expect(line.getByLabel('Preço unitário', { exact: true })).toHaveText(item.unitPrice);
    await expect(line.getByLabel('Subtotal', { exact: true })).toHaveText(item.subtotal);
  }
  await expect(receipt(page).getByText('Nome de consulta: Consumer 010 purchase A')).toBeVisible();
  await expect(receipt(page).getByText(/rótulo vem da consulta/)).toHaveCount(2);
  const stored = (await journey.orders()).filter(line => line.buyerId === A);
  expect(stored.map(line => [line.orderId, line.productId, line.quantity, line.unitPrice]))
    .toEqual([[String(order.id), first, 2, '10.00'], [String(order.id), second, 3, '7.50']]);
  await cart(page);
  await expect(status(page, 'Carrinho vazio')).toBeVisible();
  expect(journey.posts).toHaveLength(1);
});

const rejections = [
  { status: 400, reason: 'invalid', race: false },
  { status: 403, reason: 'permission', race: false },
  { status: 404, reason: 'missing', race: true },
  { status: 422, reason: 'price', race: true },
  { status: 422, reason: 'capacity', race: true },
] as const;

for (const rejection of rejections) {
  test('US5.7 ' + (rejection.race ? 'US5.8 ' : '') +
      'recusa real ' + rejection.status + ' ' + rejection.reason + ' mantém composição integral', async ({ page, journey }) => {
    const { first, second } = journey.ids;
    await add(page, first);
    await add(page, second);
    await journey.login(page, 'A');
    await cart(page);
    await quantity(page, first, 2);
    const before = await journey.orders();
    const gate = await orderGate(page, journey, {
      malformedRequest: rejection.reason === 'invalid',
      beforeSend: async () => {
        if (rejection.reason === 'permission') await journey.revoke('A');
        if (rejection.reason === 'missing') await journey.remove(first);
        if (rejection.reason === 'price') await journey.price(first, '0');
        if (rejection.reason === 'capacity') await journey.price(first, '99999999999999999.99');
      },
    });
    try {
      await confirm(page).click();
      expect(await gate.received).toBe(rejection.status);
    } finally {
      await gate.release();
    }
    await expectRefusal(page, rejection.reason);
    await expect(productRows(page)).toHaveCount(2);
    await expect(row(page, first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
    await expect(row(page, second).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
    expect(await journey.orders()).toEqual(before);
    expect(journey.posts).toHaveLength(1);
    expect(journey.posts[0]?.orderBody ===
      '{"items":[{"productId":' + first + ',"quantity":2},{"productId":' + second + ',"quantity":1}]}',
    'corpo integral do consumidor, antes do controle de transporte').toBe(true);
    await row(page, first).getByRole('button', { name: 'Remover', exact: true }).click();
    await expect(row(page, second)).toBeVisible();
    expect(journey.posts).toHaveLength(1);
  });
}

test.describe('expiração no transporte', () => {
  test.use({ ttl: 'PT2S' });
  test('US5.7 token expira antes do POST real e reauth não repete', async ({ page, journey }) => {
    await add(page, journey.ids.first);
    await cart(page);
    const before = await journey.orders();
    const gate = await orderGate(page, journey, {
      beforeSend: async () => { await expect.poll(async () => (await journey.own('A')).status).toBe(401); },
    });
    try {
      await journey.login(page, 'A');
      await cart(page);
      await confirm(page).click();
      expect(await gate.received).toBe(401);
    } finally {
      await gate.release();
    }
    await expectRefusal(page, 'authentication');
    await journey.login(page, 'A');
    await cart(page);
    await expect(owner(page)).toHaveText(journey.ids.A);
    await expect(row(page, journey.ids.first)).toBeVisible();
    expect(await journey.orders()).toEqual(before);
    expect(journey.posts).toHaveLength(1);
  });
});

test('US5.9 histórico financeiro independe de alterações posteriores ao catálogo/carrinho', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  expect((await submitOrder(page, journey)).status()).toBe(201);
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('10.00');
  const originalReceipt = await receipt(page).innerText();
  const originalTimestamp = await receipt(page).locator('time').getAttribute('datetime') ?? '';
  expect(originalTimestamp.length > 0).toBe(true);
  const originalRoute = new URL(page.url()).hash.slice(1);
  const original: OrderLine[] = await journey.orders();
  await journey.price(journey.ids.first, '12.00');
  await add(page, journey.ids.first);
  await cart(page);
  await quantity(page, journey.ids.first, 3);
  await preview(page);
  await expect(main(page).getByLabel('Total de prévia', { exact: true })).toHaveText('36.00');
  await go(page, originalRoute);
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('10.00');
  expect(await receipt(page).innerText()).toBe(originalReceipt);
  await expect(receipt(page).locator('time')).toHaveAttribute('datetime', originalTimestamp);
  expect(await journey.orders()).toEqual(original);
  expect(journey.posts).toHaveLength(1);
});
