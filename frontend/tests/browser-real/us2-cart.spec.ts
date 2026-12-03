import { test, expect, add, cart, confirm, main, productRows, quantity, row, status } from './support/harness';

test('US2.2 catálogo real fornece preços e composição exata 20.00 + 22.50', async ({ page, journey }) => {
  const { first, second } = journey.ids;
  await add(page, first);
  await add(page, second);
  await cart(page);
  await quantity(page, first, 2);
  await quantity(page, second, 3);
  await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
  await expect(status(page, 'Prévia atualizada')).toBeVisible();
  await expect(row(page, first)).toContainText('Consumer 010 purchase A');
  await expect(row(page, first).getByLabel('Preço de prévia')).toHaveText('10.00');
  await expect(row(page, second).getByLabel('Preço de prévia')).toHaveText('7.50');
  await expect(row(page, first).getByLabel('Subtotal de prévia')).toHaveText('20.00');
  await expect(row(page, second).getByLabel('Subtotal de prévia')).toHaveText('22.50');
  await expect(main(page).getByLabel('Total de prévia', { exact: true })).toHaveText('42.50');
  expect(journey.posts).toHaveLength(0);
});

for (const problem of ['remoção', 'preço zero'] as const) {
  test('US2.8 linha sinalizada após ' + problem + ' real exige ação explícita', async ({ page, journey }) => {
    const { first, second } = journey.ids;
    await add(page, first);
    await add(page, second);
    await cart(page);
    await quantity(page, first, 2);
    if (problem === 'remoção') await journey.remove(first);
    else await journey.price(first, '0.00');
    await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
    await expect(status(page, 'Prévia bloqueada')).toBeVisible();
    await expect(row(page, first)).toContainText(problem === 'remoção' ? 'Produto não encontrado' : 'Preço inválido');
    await expect(row(page, first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
    await expect(confirm(page)).toBeDisabled();
    if (problem === 'remoção') {
      await row(page, first).getByRole('button', { name: 'Remover', exact: true }).click();
      await expect(productRows(page)).toHaveCount(1);
    } else {
      await journey.price(first, '10.00');
      await main(page).getByRole('button', { name: 'Atualizar prévia' }).click();
      await expect(status(page, 'Prévia atualizada')).toBeVisible();
      await expect(row(page, first).getByLabel('Quantidade', { exact: true })).toHaveValue('2');
    }
    await expect(row(page, second).getByLabel('Quantidade', { exact: true })).toHaveValue('1');
    expect(journey.posts).toHaveLength(0);
  });
}
