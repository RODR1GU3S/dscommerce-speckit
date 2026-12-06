import { randomUUID } from 'node:crypto';
import {
  test, expect, add, cart, confirm, dialog, expectRefusal, expectSecretFieldCleared, go, heading, logout, main,
  observeAttemptCompletion, owner, orderGate, productRows, quantity, receipt, row, savedAttempts, status, submitOrder, uncertain,
} from './support/harness';
import type { PasswordVariant } from './support/harness';

test('US4.1 anônimo vai ao login com itens e sem POST de pedido', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await cart(page);
  await confirm(page).click();
  await expect(heading(page)).toHaveText('Entrar na conta');
  expect(journey.posts).toHaveLength(0);
  await cart(page);
  await expect(productRows(page)).toHaveCount(1);
  await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
  await expect(owner(page)).toHaveCount(0);
});

test('US4.2 login A vincula o carrinho anônimo por ID sem enviar pedido', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await cart(page);
  await quantity(page, journey.ids.first, 2);
  await journey.login(page, 'A');
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.A);
  await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
  expect(journey.posts).toHaveLength(0);
});

test('US4.3 ADMIN-only compra para a própria conta na jornada comum', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'ADMIN_ONLY');
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.ADMIN_ONLY);
  await expect(page.getByRole('link', { name: /administração/i })).toHaveCount(0);
  const buyerChoice = { name: /comprador|escolher titular|selecionar conta/i };
  await expect(main(page).getByRole('combobox', buyerChoice)
    .or(main(page).getByRole('textbox', buyerChoice))
    .or(main(page).getByRole('spinbutton', buyerChoice))
    .or(main(page).getByRole('button', buyerChoice))).toHaveCount(0);
  expect((await submitOrder(page, journey)).status()).toBe(201);
  await expect(receipt(page).getByLabel('Titular do pedido')).toHaveText(journey.ids.ADMIN_ONLY);
  expect((await journey.orders()).filter(line => line.buyerId === journey.ids.ADMIN_ONLY)).toHaveLength(1);
  expect(journey.posts).toHaveLength(1);
  expect(journey.posts[0]?.orderBody === '{"items":[{"productId":' + journey.ids.first + ',"quantity":1}]}',
    'POST ADMIN-only sem escolha de comprador').toBe(true);
});

for (const variant of ['literal', 'nul-first', 'nul-middle', 'nul-last', 'escaped'] as const satisfies readonly PasswordVariant[]) {
  test.describe('canário ' + variant, () => {
    test.use({ variant });
    test('US4.4 entrada de senha chega integralmente ao Java e autentica', async ({ page, journey }) => {
      await add(page, journey.ids.first);
      await journey.login(page, 'A', { mode: variant === 'literal' ? 'common' : 'ascii' });
      await cart(page);
      await expect(owner(page)).toHaveText(journey.ids.A);
      await expect(productRows(page)).toHaveCount(1);
      expect(journey.posts).toHaveLength(0);
    });
  });
}

test('US4.4 gramática inválida bloqueia login e preserva o carrinho', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  for (const invalid of ['false', 'sem-aspas', ' "x"', '"x" ', '"x"extra', '\uFEFF"x"', '"\\u12"', '"\\u12xz"', '"\\q"']) {
    await journey.invalidRepresentation(page, invalid);
  }
  const canary = randomUUID();
  const representation = JSON.stringify(canary);
  // Populate the app's input buffer through its browser event. This is a
  // synthetic paste within the form, independent of native clipboard tests.
  const present = await page.locator('input[type=password]').evaluate((input, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
    if (event.clipboardData?.getData('text/plain') !== value) Object.defineProperty(event, 'clipboardData', { value: data });
    input.dispatchEvent(event);
    return (input as HTMLInputElement).value === value;
  }, representation);
  expect(present, 'representação presente antes da troca').toBe(true);
  await main(page).getByRole('button', { name: 'Usar modo comum' }).click();
  const notice = main(page).getByText('Preencha a senha novamente.', { exact: true });
  await expect(notice).toBeVisible();
  await expectSecretFieldCleared(page);
  await journey.assertSecretFree(main(page), [canary, representation]);
  await main(page).getByRole('button', { name: 'Usar representação JSON ASCII' }).click();
  await expect(notice).toBeVisible();
  await expectSecretFieldCleared(page);
  await journey.assertSecretFree(main(page), [canary, representation]);
  expect(journey.logins).toHaveLength(0);
  await cart(page);
  await expect(productRows(page)).toHaveCount(1);
  await expect(owner(page)).toHaveCount(0);
  expect(journey.posts).toHaveLength(0);
});

for (const refusal of ['401', '500', 'ilegível'] as const) {
  test('US4.4 retorno de login ' + refusal + ' mantém sessão sem sucesso nem compra', async ({ page, journey }) => {
    await add(page, journey.ids.first);
    if (refusal === '500') await journey.loginReads(false);
    try {
      await journey.login(page, 'A', refusal === '401' ? { wrong: true, response: 401 }
        : refusal === '500' ? { response: 500 } : { dropBody: true });
      const alert = main(page).getByRole('alert');
      await expect(alert).toBeVisible();
      await journey.assertSecretFree(alert);
      await expectSecretFieldCleared(page);
    } finally {
      if (refusal === '500') await journey.loginReads(true);
    }
    await cart(page);
    await expect(productRows(page)).toHaveCount(1);
    await expect(owner(page)).toHaveCount(0);
    expect(journey.posts).toHaveLength(0);
  });
}

test.describe('TTL real PT2S', () => {
  test.use({ ttl: 'PT2S' });

  test('US4.5 expiração real e reautenticação do mesmo ID mantêm linhas e avisos', async ({ page, journey }) => {
    await add(page, journey.ids.first);
    await cart(page);
    await quantity(page, journey.ids.first, 2);
    await journey.price(journey.ids.first, '0');
    await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
    await expect(status(page, 'Item sinalizado no carrinho')).toBeVisible();
    await journey.login(page, 'A');
    await cart(page);
    await expect.poll(async () => (await journey.own('A')).status).toBe(401);
    await expect(status(page, 'Autenticação necessária para confirmar')).toBeVisible();
    await journey.login(page, 'A');
    await cart(page);
    await expect(owner(page)).toHaveText(journey.ids.A);
    await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
    await expect(status(page, 'Item sinalizado no carrinho')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(journey.posts).toHaveLength(0);
  });

  test('US4.12 pós-compra expira, mesmo A mantém e B requer descarte', async ({ page, journey }) => {
    await add(page, journey.ids.second);
    await cart(page);
    await journey.login(page, 'A');
    await cart(page);
    expect((await submitOrder(page, journey)).status()).toBe(201);
    await expect(receipt(page)).toBeVisible();
    await journey.login(page, 'A');
    await add(page, journey.ids.first);
    await cart(page);
    await expect(owner(page)).toHaveText(journey.ids.A);
    await expect.poll(async () => (await journey.own('A')).status).toBe(401);
    await expect(status(page, 'Autenticação necessária para confirmar')).toBeVisible();
    await journey.login(page, 'A');
    await cart(page);
    await expect(row(page, journey.ids.first)).toBeVisible();
    await expect.poll(async () => (await journey.own('A')).status).toBe(401);
    await journey.login(page, 'B');
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
    await cart(page);
    await expect(status(page, 'Carrinho vazio')).toBeVisible();
    expect(journey.posts).toHaveLength(1);
    expect((await journey.orders()).filter(line => line.buyerId === journey.ids.A)).toHaveLength(1);
  });
});

test('US4.6 logout cancelado, login B falho e troca aceita não transferem o vínculo', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  await quantity(page, journey.ids.first, 2);
  const original = async () => {
    await expect(owner(page)).toHaveText(journey.ids.A);
    await expect(productRows(page)).toHaveCount(1);
    await expect(row(page, journey.ids.first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
  };
  await logout(page, 'cancel');
  await original();
  await journey.login(page, 'B', { wrong: true, response: 401 });
  await expect(main(page).getByRole('alert')).toBeVisible();
  await cart(page);
  await original();
  await journey.login(page, 'B');
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
  await cart(page);
  await original();
  await journey.login(page, 'B');
  await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
  await cart(page);
  await expect(status(page, 'Carrinho vazio')).toBeVisible();
  expect(journey.posts).toHaveLength(0);
});

test('US4.7 contas parecidas têm IDs distintos e retorno ilegível não autoriza compra', async ({ page, journey }) => {
  expect(journey.ids.A).not.toBe(journey.ids.B);
  await add(page, journey.ids.first);
  await journey.login(page, 'B', { dropBody: true });
  await expect(main(page).getByRole('alert')).toBeVisible();
  await cart(page);
  await confirm(page).click();
  await expect(heading(page)).toHaveText('Entrar na conta');
  expect(journey.posts).toHaveLength(0);
  await journey.login(page, 'B');
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.B);
  await journey.login(page, 'A');
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.B);
});

for (const account of ['NO_ROLES', 'A'] as const) {
  test('US4.8 recusa real de ' + (account === 'A' ? 'conta revogada' : 'conta sem perfil'), async ({ page, journey }) => {
    await add(page, journey.ids.first);
    await journey.login(page, account);
    await cart(page);
    const before = await journey.orders();
    if (account === 'A') await journey.revoke(account);
    expect((await submitOrder(page, journey)).status()).toBe(403);
    await expectRefusal(page, 'permission');
    await expect(owner(page)).toHaveText(journey.ids[account]);
    await expect(row(page, journey.ids.first)).toBeVisible();
    expect(await journey.orders()).toEqual(before);
    expect(journey.posts).toHaveLength(1);
  });
}

test('US4.9 troca durante envio avisa e mantém pedido A separado de B', async ({ page, journey }) => {
  const handled = await observeAttemptCompletion(page);
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  const gate = await orderGate(page, journey);
  let original;
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
    original = (await savedAttempts(page))[0]!;
    expect(original.state).toBe('IN_FLIGHT');
    expect(original.ownerSub).toBe(journey.ids.A);
    await journey.login(page, 'B');
    await expect(dialog(page)).toContainText('não cancela nem desfaz');
    await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
    await add(page, journey.ids.second);
    await cart(page);
    await expect(owner(page)).toHaveText(journey.ids.B);
  } finally {
    await gate.release();
  }
  await handled(original);
  const stored = (await savedAttempts(page)).find(attempt => attempt.attemptId === original.attemptId);
  expect(stored?.state).toBe('UNCERTAIN');
  expect(stored?.ownerSub).toBe(journey.ids.A);
  expect(stored?.snapshot).toEqual(original.snapshot);
  await expect(receipt(page)).toHaveCount(0);
  await expect(uncertain(page)).toHaveCount(0);
  await expect(owner(page)).toHaveText(journey.ids.B);
  await expect(productRows(page)).toHaveCount(1);
  await expect(row(page, journey.ids.second).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
  expect((await journey.orders()).filter(line => line.buyerId === journey.ids.A)).toHaveLength(1);
  expect(journey.posts).toHaveLength(1);
});

test('US4.10 primeiro item autenticado é de A e sair exige descarte', async ({ page, journey }) => {
  await go(page, '/catalog');
  await journey.login(page, 'A');
  await add(page, journey.ids.first);
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.A);
  await logout(page, 'cancel');
  await expect(row(page, journey.ids.first)).toBeVisible();
  await logout(page, 'discard');
  await cart(page);
  await expect(status(page, 'Carrinho vazio')).toBeVisible();
  await expect(owner(page)).toHaveCount(0);
  expect(journey.posts).toHaveLength(0);
});

test('US4.11 após 201, novo primeiro item pertence a A e troca preserva pedido anterior', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  expect((await submitOrder(page, journey)).status()).toBe(201);
  await expect(receipt(page)).toBeVisible();
  await cart(page);
  await expect(status(page, 'Carrinho vazio')).toBeVisible();
  const before = await journey.orders();
  await add(page, journey.ids.second);
  await cart(page);
  await expect(owner(page)).toHaveText(journey.ids.A);
  await journey.login(page, 'B');
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
  await cart(page);
  await expect(status(page, 'Carrinho vazio')).toBeVisible();
  expect(await journey.orders()).toEqual(before);
  expect(journey.posts).toHaveLength(1);
});
