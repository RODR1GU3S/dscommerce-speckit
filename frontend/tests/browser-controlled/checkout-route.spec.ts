/** T044: fragment navigation is never evidence of a successful purchase. */
import { expect, test } from '@playwright/test';

test('T044 unknown confirmation route reload and history never fabricate success or send orders', async ({ page }) => {
  let apiCalls = 0;
  await page.route('**/*', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (/^(?:\/api)?\/(?:orders|products|login)(?:\/|$)/.test(path)) {
      apiCalls++; await route.abort(); return;
    }
    await route.continue();
  });
  const absent = async () => {
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Confirmação do pedido');
    await expect(main.getByRole('heading', { name: 'Confirmação indisponível' })).toBeVisible();
    await expect(main.getByRole('region', { name: 'Confirmação do pedido' })).toHaveCount(0);
    await expect(main.getByRole('status').filter({ hasText: /Pedido confirmado|Pedido criado/i })).toHaveCount(0);
    expect(apiCalls === 0 && await page.evaluate(() => sessionStorage.length === 0)).toBe(true);
  };
  await page.goto('/#/confirmation/unknown-local-attempt'); await absent();
  await page.getByRole('navigation', { name: /Principal/i }).getByRole('link', { name: /^Carrinho$/i }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Carrinho');
  await page.goBack(); await absent();
  await page.reload(); await absent();
});
