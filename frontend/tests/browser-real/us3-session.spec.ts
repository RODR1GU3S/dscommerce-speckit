import {
  test, expect, add, cart, confirm, go, heading, main, owner, orderGate, productRows,
  quantity, receipt, row, status, submitOrder, uncertain,
} from './support/harness';

test('US3.1 reload mantém linhas, titular e avisos da aba sem Bearer e sem POST', async ({ page, journey }) => {
  await go(page, '/catalog');
  await journey.login(page, 'A');
  const { first } = journey.ids;
  await add(page, first);
  await cart(page);
  await quantity(page, first, 2);
  await journey.price(first, '0');
  await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
  await expect(status(page, 'Item sinalizado no carrinho')).toBeVisible();
  await page.reload();
  await expect(owner(page)).toHaveText(journey.ids.A);
  await expect(row(page, first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
  await expect(status(page, 'Item sinalizado no carrinho')).toBeVisible();
  await expect(status(page, 'Autenticação necessária para confirmar')).toBeVisible();
  const beforeRead = journey.traffic.length;
  await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
  await expect(status(page, 'Prévia bloqueada')).toBeVisible();
  const calls = journey.traffic.slice(beforeRead);
  expect(calls.map(call => call.method)).toEqual(['GET']);
  expect(await calls[0]?.authorized).toBe(false);
  expect(journey.posts).toHaveLength(0);
  expect(journey.logins).toHaveLength(1);
});

test('US3.2 duas abas sem opener não sincronizam edição e confirmação', async ({ context, page, journey }) => {
  const secondTab = await context.newPage();
  await go(page, '/catalog');
  await go(secondTab, '/catalog');
  expect(await secondTab.evaluate(() => window.opener === null)).toBe(true);
  await journey.login(page, 'A');
  await add(page, journey.ids.first);
  await add(secondTab, journey.ids.second);
  await cart(page);
  await cart(secondTab);
  await quantity(page, journey.ids.first, 2);
  const response = await submitOrder(page, journey);
  expect(response.status()).toBe(201);
  await expect(receipt(page)).toBeVisible();
  await expect(productRows(secondTab)).toHaveCount(1);
  await expect(row(secondTab, journey.ids.second).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
  await expect(owner(secondTab)).toHaveCount(0);
  expect(journey.posts).toHaveLength(1);
});

test('US3.5 reload após envio e antes do retorno restaura incerteza sem nova tentativa', async ({ page, journey }) => {
  await go(page, '/catalog');
  await journey.login(page, 'A');
  await add(page, journey.ids.first);
  await cart(page);
  const gate = await orderGate(page, journey);
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
    await page.reload();
    await expect(status(page, 'Resultado incerto na retomada')).toBeVisible();
  } finally {
    await gate.release('drop');
  }
  await journey.login(page, 'A');
  await cart(page);
  await expect(uncertain(page)).toContainText(journey.ids.first);
  await expect(uncertain(page).getByText('Quantidade: 1', { exact: true })).toBeVisible();
  expect(journey.posts).toHaveLength(1);
  expect((await journey.orders()).filter(line => line.buyerId === journey.ids.A)).toHaveLength(1);
});

test('US3.6 fechar aba após commit não cancela o pedido observado por JDBC', async ({ page, context, journey }) => {
  await go(page, '/catalog');
  await journey.login(page, 'A');
  await add(page, journey.ids.first);
  await cart(page);
  const gate = await orderGate(page, journey);
  let persisted;
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
    persisted = await journey.orders();
    expect(persisted.some(line => line.buyerId === journey.ids.A && line.productId === journey.ids.first)).toBe(true);
    await page.close();
  } finally {
    await gate.release('drop');
  }
  const fresh = await context.newPage();
  await go(fresh, '/cart');
  await expect(status(fresh, 'Carrinho vazio')).toBeVisible();
  expect(await journey.orders()).toEqual(persisted);
  expect(journey.posts).toHaveLength(1);
});

test('US3.7 reload exige login e lê preço atual na decisão subsequente', async ({ page, journey }) => {
  await go(page, '/catalog');
  await journey.login(page, 'A');
  await add(page, journey.ids.first);
  await cart(page);
  await expect(row(page, journey.ids.first).getByLabel('Preço de prévia')).toHaveText('10.00');
  await page.reload();
  await confirm(page).click();
  await expect(heading(page)).toHaveText('Entrar na conta');
  await journey.price(journey.ids.first, '12.00');
  await journey.login(page, 'A');
  await cart(page);
  expect(journey.posts).toHaveLength(0);
  expect((await submitOrder(page, journey)).status()).toBe(201);
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('12.00');
});
