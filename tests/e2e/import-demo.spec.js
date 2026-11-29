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

  test('fecha detalhes pelo clique fora e pelo Esc quando não há alterações', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();

    await page.locator('#transactions-body tr[data-key]').first().click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();

    await page.mouse.click(8, 8);
    await expect(page.locator('#transaction-dialog')).toBeHidden();

    await page.locator('#transactions-body tr[data-key]').first().click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#transaction-dialog')).toBeHidden();
  });

  test('pede confirmação ao descartar alterações da transação', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#transactions-body tr[data-key]').first().click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();

    await page.locator('#transaction-category').selectOption('leisure');
    await page.mouse.click(8, 8);

    await expect(page.locator('#discard-changes-dialog')).toBeVisible();
    await expect(page.locator('#discard-changes-keep')).toBeFocused();

    await page.locator('#discard-changes-keep').click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();
    await expect(page.locator('#transaction-category')).toHaveValue('leisure');

    await page.keyboard.press('Escape');
    await expect(page.locator('#discard-changes-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#discard-changes-dialog')).toBeHidden();
    await expect(page.locator('#transaction-dialog')).toBeVisible();

    await page.mouse.click(8, 8);
    await expect(page.locator('#discard-changes-dialog')).toBeVisible();
    await page.locator('#discard-changes-confirm').click();

    await expect(page.locator('#transaction-dialog')).toBeHidden();
    await expect(page.locator('#transactions-body .type-badge').first()).not.toContainText('Lazer');
  });

  test('cancela a revisão da importação pelo clique fora', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();

    await page.mouse.click(8, 8);

    await expect(page.locator('#import-review')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
  });

  test('fecha a confirmação de apagar dados pelo clique fora sem apagar', async ({ page }) => {
    await importDemo(page);
    await page.locator('#clear-data').click();
    await expect(page.locator('#clear-data-dialog')).toBeVisible();

    await page.mouse.click(8, 8);

    await expect(page.locator('#clear-data-dialog')).toBeHidden();
    await expect(page.locator('#results')).toBeVisible();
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
    await expect(page.locator('#transactions-body .type-badge').first()).toContainText('Lazer');
    await expect(page.locator('#transactions-body .type-badge--suggested').first()).toContainText(
      'Lazer',
    );

    await page
      .locator('#transactions-body tr[data-key]')
      .nth(1)
      .locator('.cell-description')
      .click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();
    await expect(page.locator('#transaction-classification')).toContainText('Sugestão automática');
    await page.locator('#transaction-cancel').click();

    const suggestedBefore = await page.locator('#transactions-body .type-badge--suggested').count();
    await page.locator('#transactions-body .type-badge--suggested').first().click();
    await page.locator('.md-menu__item', { hasText: 'Confirmar Lazer' }).click();

    await expect(page.locator('#snackbar-message')).toContainText('Categoria atualizada');
    const suggestedAfter = await page.locator('#transactions-body .type-badge--suggested').count();

    expect(suggestedBefore).toBeGreaterThanOrEqual(2);
    expect(suggestedAfter).toBe(suggestedBefore - 1);
  });

  test('edita a categoria inline pelo menu', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('expense');
    await page.locator('#transaction-search').fill('Supermercado');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows.first()).toContainText('Supermercado');

    await rows.first().locator('[data-category-key]').click();
    await page.getByRole('menuitemradio', { name: 'Lazer' }).click();

    await expect(page.locator('#snackbar-message')).toContainText('Categoria atualizada');
    await expect(rows.first().locator('[data-category-key]')).toContainText('Lazer');
    await expect(rows.first().locator('[data-category-key]')).toBeFocused();
  });

  test('categoriza transações em lote', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('expense');
    await page.locator('#transaction-search').fill('Supermercado');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows.first()).toContainText('Supermercado');

    await rows.nth(0).locator('[data-select-key]').check();
    await rows.nth(1).locator('[data-select-key]').check();

    await expect(page.locator('#transactions-bulk')).toBeVisible();
    await expect(page.locator('#bulk-count')).toContainText('2 selecionadas');

    await page.locator('#bulk-category').click();
    await page.getByRole('menuitemradio', { name: 'Lazer' }).click();

    await expect(page.locator('#snackbar-message')).toContainText('2 transações categorizadas');
    await expect(rows.nth(0).locator('[data-category-key]')).toContainText('Lazer');
    await expect(rows.nth(1).locator('[data-category-key]')).toContainText('Lazer');

    await page.locator('#snackbar-action').click();
    await expect(page.locator('#snackbar-message')).toContainText('Alteração desfeita');
    await expect(rows.nth(0).locator('[data-category-key]')).toContainText('Mercado');
  });

  test('separa investimentos das despesas e permite filtrar', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await expect(page.locator('#total-invested')).toContainText('300,00');
    await expect(page.locator('#total-expenses')).toContainText('120,00');
    await expect(page.locator('#sankey-description')).toContainText('investimentos de');

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('investment');
    await expect(page.locator('#transactions-body')).toContainText('Aporte Tesouro Direto');
    await expect(page.locator('#transactions-body')).toContainText('Investimentos');
  });

  test('filtra a tabela pela busca com debounce', async ({ page }) => {
    await importDemo(page);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#transaction-search').fill('mercado');

    await expect(page.locator('#transactions-count')).toHaveText(/\d+ de \d+ transações/);
    await expect(page.locator('#transactions-body')).toContainText('Mercado');

    const tableMetrics = await page.locator('.table-scroll').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      maxHeight: getComputedStyle(element).maxHeight,
      viewport: window.innerHeight,
    }));

    expect(tableMetrics.maxHeight).toBe('none');
    expect(tableMetrics.scrollHeight).toBeLessThanOrEqual(tableMetrics.clientHeight + 1);
    expect(tableMetrics.clientHeight).toBeGreaterThan(tableMetrics.viewport * 0.45);

    const amountSort = page.locator('[data-sort-field="amount"]');
    await amountSort.click();
    await expect(amountSort).toBeFocused();
    await expect(amountSort.locator('xpath=..')).toHaveAttribute('aria-sort', 'descending');

    await page.locator('#transaction-search').fill('zzzz-sem-resultado');

    await expect(page.locator('#transactions-list')).toContainText('Nenhuma transação encontrada');
  });

  test('pagina sem rolagem interna e mantém a tabela em vista', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#period-select').selectOption('all');

    const topPagination = page.locator('#transactions-pagination-top');
    const pageInfo = topPagination.locator('[data-page-info]');

    await expect(topPagination).toBeVisible();
    await expect(pageInfo).toContainText('Página 1 de');

    await topPagination.locator('[data-page-action="next"]').click();
    await expect(pageInfo).toContainText('Página 2 de');

    await expect
      .poll(() =>
        page.evaluate(() => {
          const pagination = document
            .querySelector('#transactions-pagination-top')
            .getBoundingClientRect();
          const styles = getComputedStyle(document.documentElement);
          const appBar = Number.parseFloat(styles.getPropertyValue('--md-app-bar-height')) || 0;
          const tabs = document.querySelector('#results-tabs').getBoundingClientRect().height;

          return Math.abs(pagination.top - (appBar + tabs + 8)) < 4;
        }),
      )
      .toBe(true);

    await expect
      .poll(() =>
        page.locator('.table-scroll').evaluate((element) => {
          const rect = element.getBoundingClientRect();

          return (
            document.activeElement === element &&
            rect.top >= 0 &&
            rect.top < window.innerHeight &&
            element.scrollHeight <= element.clientHeight + 1
          );
        }),
      )
      .toBe(true);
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

    await page.getByRole('tab', { name: 'Transações' }).click();
    await expect(page.locator('#transactions-body')).toHaveCount(0);
    await expect(page.locator('.transaction-item').first()).toBeVisible();
    await expect(page.locator('.transaction-day__header').first()).toBeVisible();
  });
});
