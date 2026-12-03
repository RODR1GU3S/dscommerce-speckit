import {
  test, expect, add, cart, confirm, dialog, go, main, nav, observeAttemptCompletion, orderGate, owner,
  quantity, receipt, row, savedAttempts, status, uncertain,
} from './support/harness';
import type { OrderLine } from './support/harness';
import type { ConsoleMessage, Page } from '@playwright/test';
import type { OrderAttempt } from '../../src/session/envelope';

async function original(page: Page, state: string) {
  await expect.poll(async () => (await savedAttempts(page))[0]?.state).toBe(state);
  return (await savedAttempts(page))[0]!;
}

async function ambiguity(page: Page, id: string, count = 1) {
  await expect(uncertain(page)).toContainText(id);
  await expect(uncertain(page).getByText('Quantidade: ' + count, { exact: true })).toBeVisible();
  await expect(receipt(page)).toHaveCount(0);
  await expect(main(page).getByText(/nenhum pedido foi criado|envio cancelado|rollback realizado/i)).toHaveCount(0);
}

function watchForeignProjection(page: Page, attempt: OrderAttempt, orderId: string, baseURL: string) {
  const namedId = (label: string, id: string) =>
    new RegExp('(?:' + label + ')["\x27]?\\s*(?:[:=#]|é)?\\s*["\x27]?' + id + '(?![0-9])', 'iu');
  const fields = [
    namedId('titular(?: do carrinho| do pedido)?|ownerSub|accountId|buyerId|conta', attempt.ownerSub),
    namedId('identificador do pedido|orderId|pedido', orderId),
    ...attempt.snapshot.items.map(item => namedId('identificador do produto|productId|produto', item.productId)),
  ];
  const containsForeign = (value: string) => value.includes(attempt.attemptId) ||
    attempt.snapshot.items.some(item => value.includes(item.name)) || fields.some(field => field.test(value));
  const foreignUrlIds = [attempt.ownerSub, orderId, ...attempt.snapshot.items.map(item => item.productId)];
  const urlId = new RegExp('(?:^|[^0-9])(?:' + foreignUrlIds.join('|') + ')(?![0-9])');
  const guardedHash = '#/confirmation/' + attempt.attemptId;
  const consoleChecks: Promise<{ inspected: boolean; foreign: boolean }>[] = [];
  const onConsole = (message: ConsoleMessage) => {
    // Console object previews differ by browser. Inspect their values in
    // memory too, and retain only the inspection and disclosure flags.
    consoleChecks.push((async () => {
      try {
        const values = await Promise.all(message.args().map(argument => argument.evaluate((value: unknown, expectedOrderId) => {
          const matchesOrderId = value === expectedOrderId ||
            (typeof value === 'number' && Number.isInteger(value) && BigInt(value) === BigInt(expectedOrderId));
          // Reject arguments that cannot be inspected as data instead of
          // letting JSON silently represent a Map or Error as an empty object.
          const text = value === undefined ? 'undefined' : JSON.stringify(structuredClone(value), (_key, part: unknown) => {
            if (part !== null && typeof part === 'object' && !Array.isArray(part) &&
                Object.getPrototypeOf(part) !== Object.prototype) throw new Error('Argumento não inspecionável.');
            return part;
          });
          return { matchesOrderId, text };
        }, orderId)));
        return {
          inspected: values.every(value => typeof value.text === 'string'),
          foreign: containsForeign(message.text()) ||
            values.some(value => value.matchesOrderId || (typeof value.text === 'string' && containsForeign(value.text))),
        };
      } catch {
        return { inspected: false, foreign: false };
      }
    })());
  };
  page.on('console', onConsole);
  return {
    async assertProjection(hash: string) {
      const projection = await page.evaluate(() => [
        document.title, document.body.textContent ?? '',
        ...Array.from(document.body.querySelectorAll('[aria-label], [title], a[href], img[alt]')).flatMap(element =>
          ['aria-label', 'title', 'href', 'alt'].map(name => element.getAttribute(name) ?? '')),
      ]);
      expect(projection.some(containsForeign), 'dados de A ausentes da projeção de B').toBe(false);
      const actual = page.url();
      const probe = new URL(actual);
      // The exact fragment explicitly supplied to the protected route is input
      // only. The same key is still forbidden in every other URL component.
      if (hash === guardedHash && probe.hash === guardedHash) probe.hash = '';
      const components = [probe.pathname, probe.search, probe.hash];
      let decoded: string[];
      try {
        decoded = components.map(component => decodeURIComponent(component));
      } catch {
        throw new Error('Não foi possível inspecionar a URL de B.');
      }
      const values = [...components, ...decoded, ...Array.from(probe.searchParams).flat()];
      expect(containsForeign(probe.href) || values.some(value => containsForeign(value) || urlId.test(value)),
        'dados de A ausentes da URL de B').toBe(false);
      expect(actual === new URL('/' + hash, baseURL).href, 'rota completa de B conforme esperado').toBe(true);
      await expect(receipt(page)).toHaveCount(0);
      await expect(uncertain(page)).toHaveCount(0);
    },
    async finish() {
      page.off('console', onConsole);
      const checks = await Promise.all(consoleChecks);
      expect(checks.every(check => check.inspected), 'Não foi possível inspecionar o console de B.').toBe(true);
      expect(checks.some(check => check.foreign), 'dados de A ausentes do console de B').toBe(false);
    },
  };
}

async function allowNewOrder(page: Page) {
  await confirm(page).click();
  await expect(dialog(page)).toContainText('Um novo envio pode criar outro pedido');
  await dialog(page).getByRole('button', { name: 'Enviar novo pedido' }).click();
}

test('US6.1 US6.4 perda após commit real mantém snapshot e não repete o envio', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  await quantity(page, journey.ids.first, 2);
  const before = await journey.orders();
  const gate = await orderGate(page, journey);
  let inFlight;
  let committed: OrderLine[];
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
    inFlight = await original(page, 'IN_FLIGHT');
    committed = await journey.orders();
    const independent = committed.slice(before.length);
    expect(independent.map(line => [line.buyerId, line.productId, line.quantity, line.unitPrice]))
      .toEqual([[journey.ids.A, journey.ids.first, 2, '10.00']]);
  } finally {
    await gate.release('drop');
  }
  await ambiguity(page, journey.ids.first, 2);
  const saved = await original(page, 'UNCERTAIN');
  expect(await journey.orders()).toEqual(committed);
  expect(saved.attemptId).toBe(inFlight.attemptId);
  expect(saved.snapshot).toEqual(inFlight.snapshot);
  expect(saved.ownerSub).toBe(journey.ids.A);
  expect(journey.posts).toHaveLength(1);
  expect(journey.orderReads).toHaveLength(0);
});

test('US6.5 navegação, retorno da rede, relogin e reload não repetem o envio', async ({ page, context, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  const gate = await orderGate(page, journey);
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
  } finally {
    await gate.release('drop');
  }
  const saved = await original(page, 'UNCERTAIN');
  await context.setOffline(true);
  try {
    await nav(page).getByRole('link', { name: 'Catálogo', exact: true }).click();
    await page.goBack();
    await ambiguity(page, journey.ids.first);
  } finally {
    await context.setOffline(false);
  }
  await page.reload();
  await expect(status(page, 'Resultado incerto na retomada')).toBeVisible();
  await journey.login(page, 'A');
  await cart(page);
  await ambiguity(page, journey.ids.first);
  expect(await original(page, 'UNCERTAIN')).toEqual(saved);
  expect(journey.posts).toHaveLength(1);
  expect(journey.orderReads).toHaveLength(0);
});

test('US6.6 leituras próprias correspondentes, ausentes ou recusadas não resolvem a incerteza', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  const gate = await orderGate(page, journey);
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
  } finally {
    await gate.release('drop');
  }
  const saved = await original(page, 'UNCERTAIN');
  await ambiguity(page, journey.ids.first);
  await expect(main(page).getByText('O envio anterior pode ter criado um pedido. Fechar ou descartar o carrinho não desfaz o envio.',
    { exact: true })).toBeVisible();
  const beforeQueries = await main(page).innerText();
  const stillInconclusive = async () => {
    await ambiguity(page, journey.ids.first);
    await expect(main(page).getByText(/(?:pedido|compra|tentativa).{0,45}(?:identificad[oa]|correlacionad[oa]|localizad[oa]|correspondente|encontrad[oa])/i))
      .toHaveCount(0);
    expect((await main(page).innerText()) === beforeQueries, 'consulta de apoio não altera a projeção da tentativa').toBe(true);
  };
  const persisted = (await journey.orders()).find(line => line.buyerId === journey.ids.A)!;
  const match = await journey.own('A', '/orders/' + persisted.orderId);
  expect(match.status).toBe(200);
  const detail = match.body as { id: unknown; items: { productId: unknown; quantity: unknown }[] };
  expect(String(detail.id)).toBe(persisted.orderId);
  expect(detail.items.map(item => [String(item.productId), String(item.quantity)])).toEqual([[journey.ids.first, '1']]);
  await stillInconclusive();
  expect((await journey.own('A', '/orders/9223372036854775807')).status).toBe(404);
  await stillInconclusive();
  await journey.revoke('A');
  expect((await journey.own('A', '/orders/' + persisted.orderId)).status).toBe(403);
  await stillInconclusive();
  expect(await original(page, 'UNCERTAIN')).toEqual(saved);
  expect(journey.orderReads).toHaveLength(0);
  expect(journey.posts).toHaveLength(1);
});

test('US6.7 US6.8 cancelar não envia e decisão explícita gera outro ID para os mesmos itens', async ({ page, journey }) => {
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  const gate = await orderGate(page, journey);
  try {
    await confirm(page).click();
    expect(await gate.received).toBe(201);
  } finally {
    await gate.release('drop');
  }
  const saved = await original(page, 'UNCERTAIN');
  const first = (await journey.orders()).find(line => line.buyerId === journey.ids.A)!;
  await confirm(page).click();
  await expect(dialog(page)).toContainText('Um novo envio pode criar outro pedido');
  await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
  await ambiguity(page, journey.ids.first);
  expect(journey.posts).toHaveLength(1);
  await journey.price(journey.ids.first, '12.00');
  const beforeReads = journey.traffic.filter(call => call.url.pathname === journey.path('/products/' + journey.ids.first)).length;
  await allowNewOrder(page);
  await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('12.00');
  await expect(receipt(page).getByLabel('Titular do pedido')).toHaveText(journey.ids.A);
  const orders = (await journey.orders()).filter(line => line.buyerId === journey.ids.A);
  expect(orders.map(line => [line.productId, line.quantity])).toEqual([[journey.ids.first, 1], [journey.ids.first, 1]]);
  expect(orders[1]?.orderId).not.toBe(first.orderId);
  await expect(receipt(page).getByLabel('Identificador do pedido')).toHaveText(orders[1]!.orderId);
  expect(journey.traffic.filter(call => call.url.pathname === journey.path('/products/' + journey.ids.first)).length)
    .toBeGreaterThan(beforeReads);
  expect(await original(page, 'UNCERTAIN')).toEqual(saved);
  expect(journey.posts).toHaveLength(2);
});

test('US6.9 US6.10 troca A para B protege snapshot, URL e interface da resposta tardia', async ({ page, journey, baseURL }) => {
  if (!baseURL) throw new Error('Origem esperada do consumidor indisponível.');
  await page.clock.install({ time: new Date() });
  const waitHandled = await observeAttemptCompletion(page);
  await add(page, journey.ids.first);
  await journey.login(page, 'A');
  await cart(page);
  const gate = await orderGate(page, journey);
  let old;
  let orderA;
  let foreign: ReturnType<typeof watchForeignProjection> | undefined;
  try {
    try {
      await confirm(page).click();
      expect(await gate.received).toBe(201);
      await page.clock.fastForward(31_000);
      old = await original(page, 'UNCERTAIN');
      orderA = (await journey.orders()).find(line => line.buyerId === journey.ids.A)!;
      foreign = watchForeignProjection(page, old, orderA.orderId, baseURL);
      await journey.login(page, 'B');
      await expect(dialog(page)).toContainText('não cancela nem desfaz');
      await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
      await add(page, journey.ids.second);
      await cart(page);
      await foreign.assertProjection('#/cart');
    } finally {
      await gate.release();
    }
    await waitHandled(old);
    await expect(owner(page)).toHaveText(journey.ids.B);
    await expect(row(page, journey.ids.second)).toBeVisible();
    await expect(row(page, journey.ids.first)).toHaveCount(0);
    await foreign.assertProjection('#/cart');
    expect((await journey.own('B', '/orders/' + orderA.orderId)).status).toBe(404);
    // In the explicit route the local key is permitted only as input.
    await go(page, '/confirmation/' + old.attemptId);
    await expect(status(page, 'Confirmação indisponível')).toBeVisible();
    await foreign.assertProjection('#/confirmation/' + old.attemptId);
  } finally {
    await foreign?.finish();
  }
  await journey.login(page, 'A');
  await dialog(page).getByRole('button', { name: 'Descartar carrinho e continuar' }).click();
  await cart(page);
  await ambiguity(page, journey.ids.first);
  expect(await original(page, 'UNCERTAIN')).toEqual(old);
  expect(journey.posts).toHaveLength(1);
  expect(journey.orderReads).toHaveLength(0);
});

for (const timing of ['antes', 'depois'] as const) {
  test('US6.11 resposta antiga de A ' + timing + ' do novo resultado não confirma nem limpa o posterior',
    async ({ page, journey }) => {
      await page.clock.install({ time: new Date() });
      const waitHandled = await observeAttemptCompletion(page);
      await add(page, journey.ids.first);
      await journey.login(page, 'A');
      await cart(page);
      const oldGate = await orderGate(page, journey);
      try {
        await confirm(page).click();
        expect(await oldGate.received).toBe(201);
        await page.clock.fastForward(31_000);
        const old = await original(page, 'UNCERTAIN');
        await row(page, journey.ids.first).getByRole('button', { name: 'Remover', exact: true }).click();
        await add(page, journey.ids.second);
        await cart(page);
        const nextGate = await orderGate(page, journey);
        try {
          await allowNewOrder(page);
          expect(await nextGate.received).toBe(201);
          if (timing === 'antes') {
            await oldGate.release();
            await waitHandled(old);
            await expect(row(page, journey.ids.second)).toBeVisible();
            await expect(receipt(page)).toHaveCount(0);
            expect((await savedAttempts(page)).some(attempt => attempt.attemptId !== old.attemptId && attempt.state === 'IN_FLIGHT'))
              .toBe(true);
          }
        } finally {
          await nextGate.release();
        }
        await expect(receipt(page).getByLabel('Total do pedido')).toHaveText('7.50');
        const nextRoute = new URL(page.url()).hash.slice(1);
        const persisted = (await journey.orders()).filter(line => line.buyerId === journey.ids.A);
        expect(persisted).toHaveLength(2);
        await expect(receipt(page).getByLabel('Identificador do pedido')).toHaveText(persisted[1]!.orderId);
        await add(page, journey.ids.second);
        await cart(page);
        await quantity(page, journey.ids.second, 2);
        if (timing === 'depois') {
          await go(page, nextRoute);
          await expect(receipt(page).getByLabel('Identificador do pedido')).toHaveText(persisted[1]!.orderId);
          await oldGate.release();
          await waitHandled(old);
          await expect(receipt(page).getByLabel('Identificador do pedido')).toHaveText(persisted[1]!.orderId);
          await cart(page);
        }
        await expect(row(page, journey.ids.second).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
        expect(await original(page, 'UNCERTAIN')).toEqual(old);
        expect(journey.posts).toHaveLength(2);
      } finally {
        await oldGate.release();
      }
    });
}
