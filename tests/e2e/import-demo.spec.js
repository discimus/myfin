import { expect, test } from '@playwright/test';

async function importDemo(page) {
  await page.goto('/');
  await page.getByRole('button', { name: /dados de exemplo/i }).click();
  await expect(page.locator('#results')).toBeVisible();
}

test.describe('MyFin', () => {
  test('importa o exemplo em um clique e renderiza o painel', async ({ page }) => {
    await importDemo(page);

    await expect(page.locator('#import-review')).toBeHidden();
    await expect(page.locator('#total-income')).toContainText('R$');
    await expect(page.locator('#flow-chart')).toBeVisible();
    await expect(page.locator('#sankey-chart')).toBeVisible();
    await expect(page.locator('#sankey-description')).toContainText('Entradas de');
    await expect(page.locator('#monthly-chart')).toBeVisible();
    await expect(page.locator('#monthly-description')).toContainText('Evolução de');

    const incomeButton = page.locator('[data-distribution="income"]');
    await incomeButton.click();
    await expect(incomeButton).toHaveAttribute('aria-pressed', 'true');

    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', initialTheme ?? '');
    await expect(page.locator('#sankey-description')).toContainText('Entradas de');
  });

  test('reclassifica uma despesa e confirma no snackbar', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('expense');
    await page.locator('#transactions-body tr[data-key]').first().click();

    await expect(page.locator('#transaction-dialog')).toBeVisible();
    await expect(page.locator('#transaction-category')).toBeFocused();

    await page.locator('#transaction-category').selectOption('leisure');
    await page.locator('#transaction-save').click();

    await expect(page.locator('#snackbar-message')).toContainText('Categoria atualizada');
    await expect(page.locator('#snackbar-action')).toBeVisible();

    await page.waitForTimeout(6000);
    await expect(page.locator('#snackbar-message')).toBeVisible();
  });

  test('aprende a categoria do comerciante e aplica a transações semelhantes', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('expense');
    await page.locator('#transaction-search').fill('Supermercado');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first()).toContainText('Supermercado');
    expect(await rows.count()).toBeGreaterThan(1);

    await rows.first().click();
    await page.locator('#transaction-category').selectOption('leisure');
    await page.locator('#transaction-save').click();

    await expect(page.locator('#snackbar-message')).toContainText('Categoria atualizada');
    await expect(page.locator('#transactions-body .type-badge').first()).toHaveText('Lazer');

    const learned = await page
      .locator('#transactions-body .type-badge')
      .filter({ hasText: 'Lazer' })
      .count();

    expect(learned).toBeGreaterThanOrEqual(2);
  });

  test('filtra a tabela pela busca com debounce', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#transaction-search').fill('mercado');

    await expect(page.locator('#transactions-count')).toHaveText(/\d+ de \d+ transações/);
    await expect(page.locator('#transactions-body')).toContainText('Mercado');

    await page.locator('#transaction-search').fill('zzzz-sem-resultado');

    await expect(page.locator('#transactions-body')).toContainText('Nenhuma transação encontrada');
  });

  test('persiste a sessão e restaura ao recarregar', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');

    await expect(page.locator('#import-review')).toBeVisible();
    await expect(page.locator('#review-confirm')).toBeFocused();

    await page.locator('#review-remember').check();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.reload();

    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#snackbar-message')).toContainText('Sessão restaurada');
    await expect(page.locator('#total-income')).toContainText('R$');
  });

  test('não cria overflow horizontal no mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await importDemo(page);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );

    expect(hasOverflow).toBe(false);
    await expect(page.locator('#sankey-chart')).toBeVisible();
  });
});
