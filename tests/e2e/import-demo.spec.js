import { readFileSync } from 'node:fs';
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

    const chartOrder = (
      await page.locator('.charts-grid .chart-card__title').allTextContents()
    ).map((title) => title.trim());
    expect(chartOrder).toEqual([
      'Evolução do saldo',
      'Evolução mensal',
      'Fluxo por dia',
      'Distribuição',
      'Fluxo do dinheiro',
    ]);

    const incomeButton = page.locator('[data-distribution="income"]');
    await incomeButton.click();
    await expect(incomeButton).toHaveAttribute('aria-pressed', 'true');

    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', initialTheme ?? '');
    await expect(page.locator('#sankey-description')).toContainText('Entradas de');
  });

  test('mostra evolução do saldo e filtra transações a partir das mudanças do período', async ({
    page,
  }) => {
    await importDemo(page);

    await expect(page.locator('#balance-evolution-chart')).toBeVisible();
    await expect(page.locator('#balance-evolution-description')).toContainText('Evolução do saldo');
    await expect(page.locator('#comparison-section')).toBeVisible();

    const monthlyBox = await page.locator('#monthly-chart').boundingBox();
    await page.locator('#monthly-chart').click({
      position: { x: monthlyBox.width / 2, y: monthlyBox.height / 2 },
    });
    await expect(page.locator('#period-select')).toHaveValue('custom');

    const firstChange = page.locator('.comparison-item').first();
    const category = await firstChange.locator('.comparison-item__label').textContent();
    await firstChange.click();

    await expect(page.getByRole('tab', { name: 'Transações' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('#active-filters')).toContainText(category ?? '');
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

  test('mantém a demonstração isolada e temporária', async ({ page }) => {
    await importDemo(page);

    await expect(page.locator('#demo-banner')).toBeVisible();
    await expect(page.locator('#demo-chip')).toBeVisible();
    await expect(page.locator('#clear-data')).toBeHidden();

    await page.reload();

    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
    await expect(page.locator('#demo-banner')).toBeHidden();
    await expect(page.locator('#clear-data')).toBeVisible();
  });

  test('sai da demonstração ao importar o primeiro extrato real', async ({ page }) => {
    await importDemo(page);
    await expect(page.locator('#demo-banner')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await expect(page.locator('#demo-banner')).toBeHidden();
    await expect(page.locator('#demo-chip')).toBeHidden();
    await expect(page.locator('#clear-data')).toBeVisible();

    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card')).toHaveCount(1);
    await expect(page.locator('.account-card').first()).toContainText('Ag. 1234');
    await expect(page.locator('.account-card').first()).not.toContainText('Ag. 0001');
  });

  test('cancelar importação real a partir do demo mantém o workspace real', async ({ page }) => {
    await importDemo(page);
    await expect(page.locator('#demo-banner')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-cancel').click();

    await expect(page.locator('#demo-banner')).toBeHidden();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
  });

  test('fecha a confirmação de apagar dados pelo clique fora sem apagar', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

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

  test('alterna um grupo de transações entre fora e dentro do resumo', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-category').selectOption('groceries');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows).toHaveCount(4);
    await rows.nth(0).locator('[data-select-key]').check();
    await rows.nth(1).locator('[data-select-key]').check();

    const bulk = page.locator('#bulk-exclude');
    await expect(bulk).toHaveText('Fora do resumo');
    await expect(bulk).toHaveAttribute('aria-label', /Excluir 2 transações do resumo/);

    const totalBefore = await page.locator('#total-expenses').textContent();
    await bulk.click();

    await expect(page.locator('#snackbar-message')).toContainText('2 transações fora do resumo');
    await expect(bulk).toHaveText('Incluir no resumo');
    await expect(bulk).toHaveAttribute('aria-label', /Incluir 2 transações no resumo/);
    await expect(rows.nth(0)).toContainText('Fora do resumo');
    await expect(rows.nth(1)).toContainText('Fora do resumo');

    const totalAfterExclude = await page.locator('#total-expenses').textContent();
    expect(totalAfterExclude).not.toBe(totalBefore);

    await bulk.click();

    await expect(page.locator('#snackbar-message')).toContainText(
      '2 transações incluídas no resumo',
    );
    await expect(bulk).toHaveText('Fora do resumo');
    await expect(rows.nth(0)).not.toContainText('Fora do resumo');
    await expect(rows.nth(1)).not.toContainText('Fora do resumo');
    await expect(page.locator('#total-expenses')).toHaveText(totalBefore ?? '');
  });

  test('mantém a ação disponível quando o filtro esconde as transações', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-type').selectOption('expense');
    await page.locator('#transaction-search').fill('Supermercado');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows).toHaveCount(4);
    await rows.nth(0).locator('[data-select-key]').check();
    await rows.nth(1).locator('[data-select-key]').check();

    const bulk = page.locator('#bulk-exclude');
    await bulk.click();

    await expect(page.locator('#transactions-bulk')).toBeVisible();
    await expect(page.locator('#bulk-count')).toContainText('2 selecionadas');
    await expect(page.locator('#bulk-count')).toContainText('2 ocultas pelo filtro');
    await expect(bulk).toHaveText('Incluir no resumo');

    await bulk.click();

    await expect(rows).toHaveCount(4);
    await expect(bulk).toHaveText('Fora do resumo');
  });

  test('desfaz a inclusão em lote no resumo', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-category').selectOption('groceries');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows).toHaveCount(4);
    await rows.nth(0).locator('[data-select-key]').check();
    await rows.nth(1).locator('[data-select-key]').check();

    const bulk = page.locator('#bulk-exclude');
    const totalBefore = await page.locator('#total-expenses').textContent();

    await bulk.click();
    await expect(bulk).toHaveText('Incluir no resumo');
    await bulk.click();
    await expect(bulk).toHaveText('Fora do resumo');

    await page.locator('#snackbar-action').click();

    await expect(page.locator('#snackbar-message')).toContainText('Alteração desfeita');
    await expect(bulk).toHaveText('Incluir no resumo');
    await expect(rows.nth(0)).toContainText('Fora do resumo');

    const totalAfterUndo = await page.locator('#total-expenses').textContent();
    expect(totalAfterUndo).not.toBe(totalBefore);
  });

  test('não permite incluir transferências internas no resumo em lote', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.getByRole('tab', { name: 'Contas' }).click();
    await page.locator('#new-account').click();
    await page.locator('#account-nickname').fill('Poupança');
    await page.locator('#account-bank').fill('001');
    await page.locator('#account-branch').fill('655');
    await page.locator('#account-number').fill('35462431-8');
    await page.locator('#account-save').click();

    const sourceCard = page.locator('.account-card', { hasText: 'Ag. 1234' });
    await sourceCard.getByRole('button', { name: 'Ver transações' }).click();

    const transferRow = page.locator('#transactions-body tr[data-key]', { hasText: 'TED' });
    await expect(transferRow).toContainText('Transferências');
    await transferRow.locator('[data-select-key]').check();

    await expect(page.locator('#bulk-exclude')).toBeDisabled();
    await expect(page.locator('#bulk-exclude')).toHaveAttribute(
      'aria-label',
      'Transferências internas já ficam fora do resumo',
    );
  });

  test('mostra o total das transações selecionadas no resumo', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Transações' }).click();
    await page.locator('#filter-category').selectOption('groceries');

    const rows = page.locator('#transactions-body tr[data-key]');
    await expect(rows).toHaveCount(4);
    await rows.nth(0).locator('[data-select-key]').check();
    await rows.nth(1).locator('[data-select-key]').check();

    const total = page.locator('#bulk-total');
    await expect(total).toContainText('Total no resumo');
    await expect(total).toContainText('471,00');
    await expect(total).toHaveAttribute(
      'title',
      'Soma de 2 de 2 transações selecionadas que entram no resumo.',
    );

    await rows.nth(0).locator('[data-select-key]').uncheck();
    await expect(total).toContainText('221,70');

    await page.locator('#bulk-exclude').click();
    await expect(total).toContainText('0,00');
    await expect(total).toHaveAttribute(
      'title',
      'Nenhuma das transações selecionadas entra no resumo.',
    );

    await page.locator('#bulk-exclude').click();
    await expect(total).toContainText('221,70');
  });

  test('não soma transferências internas no total da seleção', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia-destino.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.getByRole('tab', { name: 'Transações' }).click();
    const row = page.locator('#transactions-body tr[data-key]', {
      hasText: 'Transferência recebida',
    });
    await row.locator('[data-select-key]').check();

    await expect(page.locator('#bulk-total')).toContainText('0,00');
    await expect(page.locator('#bulk-total')).toHaveAttribute(
      'title',
      'Nenhuma das transações selecionadas entra no resumo.',
    );
  });

  test('conta transferência para conta não cadastrada como despesa', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia-externa.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await expect(page.locator('#total-income')).toContainText('1.000,00');
    await expect(page.locator('#total-expenses')).toContainText('500,00');

    await page.getByRole('tab', { name: 'Transações' }).click();
    const row = page.locator('#transactions-body tr[data-key]', {
      hasText: 'Transferência para conta externa',
    });
    await expect(row).toContainText('Transferências');
    await expect(row).not.toContainText('Fora do resumo');
    await expect(page.locator('#transactions-total')).toContainText('500,00');

    await page.locator('#filter-type').selectOption('expense');
    await expect(row).toBeVisible();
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
    await expect(page.locator('#review-register-yes')).toBeFocused();
    await expect(page.locator('#review-register-yes')).toBeChecked();
    await expect(page.locator('#review-confirm')).toContainText('Cadastrar conta');

    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.reload();

    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#snackbar-message')).toContainText('Sessão restaurada');
    await expect(page.locator('#total-income')).toContainText('R$');
  });

  test('salva a importação no histórico com saldo inicial e conciliação', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();

    await expect(page.locator('#review-nickname')).toHaveValue('Conta corrente');
    await expect(page.locator('#review-ledger')).toContainText('2.380,00');
    await page.locator('#review-opening-balance').fill('300');
    await page.locator('#review-save-raw').check();
    await page.locator('#review-confirm').click();

    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#account-select')).toHaveValue('acct-001-1234-12345-6');

    await page.getByRole('tab', { name: 'Contas' }).click();
    const card = page.locator('.account-card').first();
    await expect(card).toContainText('Conta corrente');
    await expect(card).toContainText('2.380,00');
    await expect(card).toContainText('Saldo reconciliado');

    await card.getByRole('button', { name: 'Ver importações' }).click();
    await expect(page.getByRole('tab', { name: 'Importações' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('.import-log')).toHaveCount(1);
    await expect(page.locator('.import-log')).toContainText('extrato.ofx');
    await expect(page.locator('.import-log')).toContainText('Concluída');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Baixar OFX' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('extrato.ofx');
  });

  test('mantém várias importações sem duplicar transações da mesma conta', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-opening-balance').fill('300');
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await expect(page.locator('#review-duplicate')).toBeVisible();
    await expect(page.locator('#review-duplicate-message')).toContainText('já foi importado');
    await expect(page.locator('#review-confirm')).toBeHidden();
    await expect(page.locator('#review-remember-row')).toBeHidden();
    await page.locator('#review-open-imports').click();

    await expect(page.getByRole('tab', { name: 'Importações' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('.import-log')).toHaveCount(2);
    await expect(page.locator('.import-log', { hasText: 'Duplicada' })).toHaveCount(1);

    await page.getByRole('tab', { name: 'Transações' }).click();
    await expect(page.locator('#transactions-count')).toHaveText('3 transações');

    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card').first()).toContainText('2.380,00');
  });

  test('cria uma conta manual e alterna o seletor global', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card')).toHaveCount(1);

    await page.locator('#new-account').click();
    await expect(page.locator('#account-dialog')).toBeVisible();
    await page.locator('#account-nickname').fill('Reserva');
    await page.locator('#account-bank').fill('341');
    await page.locator('#account-number').fill('99999-9');
    await page.locator('#account-balance').fill('500');
    await page.locator('#account-save').click();

    await expect(page.locator('.account-card')).toHaveCount(2);
    await expect(page.locator('#account-select')).toHaveValue('acct-341-99999-9');
    const reserve = page.locator('.account-card', { hasText: 'Reserva' });
    await expect(reserve).toContainText('500,00');

    const options = await page
      .locator('#account-select option')
      .evaluateAll((items) => items.map((item) => item.value));
    expect(options).toContain('all');

    await page.locator('#account-select').selectOption('all');
    await expect(page.locator('#account-select')).toHaveValue('all');
    await expect(page.locator('#account-info')).toContainText('Todas as contas');
  });

  test('ajusta o saldo e exclui uma importação sem apagar a conta', async ({ page }) => {
    await importDemo(page);
    await page.getByRole('tab', { name: 'Contas' }).click();

    await page.getByRole('button', { name: 'Ajustar saldo' }).click();
    await expect(page.locator('#account-dialog')).toBeVisible();
    await page.locator('#account-balance').fill('2500');
    await page.locator('#account-save').click();
    await expect(page.locator('.account-card').first()).toContainText('2.500,00');

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toHaveCount(1);
    await page.locator('.import-log').getByRole('button', { name: 'Excluir importação' }).click();
    await expect(page.locator('#ledger-confirm-dialog')).toBeVisible();
    await page.locator('#ledger-confirm-accept').click();

    await expect(page.locator('.import-log')).toHaveCount(1);
    await expect(page.locator('.import-log')).toContainText('removida do ledger');
    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card')).toHaveCount(1);
    await expect(page.locator('.account-card').first()).toContainText('2.500,00');
  });

  test('pergunta se o usuário quer cadastrar a conta ao importar', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();

    await expect(page.locator('#review-account-decision')).toBeVisible();
    await expect(page.locator('#review-register-title')).toHaveText('Cadastrar esta conta?');
    await expect(page.locator('#review-register-yes')).toBeChecked();
    await expect(page.locator('#review-new-account')).toBeVisible();
    await expect(page.locator('#review-confirm')).toContainText('Cadastrar conta');

    await page.locator('#review-register-no').check();
    await expect(page.locator('#review-new-account')).toBeHidden();
    await expect(page.locator('#review-opening-fields')).toBeHidden();
    await expect(page.locator('#review-remember-row')).toBeHidden();
    await expect(page.locator('#review-save-raw-row')).toBeHidden();
    await expect(page.locator('#review-persistence-note')).toContainText('Nada será salvo');
    await expect(page.locator('#review-confirm')).toContainText('sem salvar');

    await page.locator('#review-register-yes').check();
    await expect(page.locator('#review-new-account')).toBeVisible();
    await expect(page.locator('#review-save-raw-row')).toBeVisible();
    await expect(page.locator('#review-confirm')).toContainText('Cadastrar conta');
  });

  test('permite revisar sem cadastrar a conta e sem salvar no histórico', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-register-no').check();
    await page.locator('#review-confirm').click();

    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#account-select')).toBeDisabled();
    await expect(page.locator('#account-select')).toContainText('temporária');
    await expect(page.locator('#snackbar-message')).toContainText('nada foi salvo');

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toHaveCount(1);
    await expect(page.locator('.import-log')).toContainText('Temporária');

    await page.reload();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
  });

  test('ignora automaticamente os dois lados de uma transferência entre contas', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia-destino.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await expect(page.locator('#review-nickname')).toHaveValue('Poupança');
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await expect(page.locator('#account-select')).toHaveValue('acct-001-655-35462431-8');
    await expect(page.locator('#total-income')).toContainText('0,00');
    await expect(page.locator('#total-expenses')).toContainText('0,00');

    await page.getByRole('tab', { name: 'Transações' }).click();
    const creditRow = page.locator('#transactions-body tr[data-key]', {
      hasText: 'Transferência recebida',
    });
    await expect(creditRow).toContainText('Transferências');
    await expect(creditRow).toContainText('Fora do resumo');
    await expect(creditRow).toContainText('Conta relacionada: Conta corrente');
    await expect(page.locator('#transactions-total')).toContainText('Total no resumo R$ 0,00');

    await creditRow.locator('.cell-description button').click();
    await expect(page.locator('#transaction-dialog')).toBeVisible();
    await expect(page.locator('#transaction-transfer-kind')).toHaveText(
      'Conta relacionada detectada',
    );
    await expect(page.locator('#transaction-transfer-target')).toContainText('Ag. 1234');
    await expect(page.locator('#transaction-transfer-status')).toContainText(
      'Conta cadastrada: Conta corrente',
    );
    await expect(page.locator('#transaction-classification')).toContainText(
      'Transferência entre contas cadastradas',
    );
    await page.locator('#transaction-close').click();

    await page.locator('#account-select').selectOption('acct-001-1234-12345-6');
    const debitRow = page.locator('#transactions-body tr[data-key]', { hasText: 'TED' });
    await expect(debitRow).toContainText('Transferências');
    await expect(debitRow).toContainText('Fora do resumo');
    await expect(debitRow).toContainText('Conta destino: Poupança');
    await expect(page.locator('#transactions-total')).toContainText('1.000,00');
    await expect(page.locator('#total-expenses')).toContainText('0,00');
  });

  test('ignora transferência quando a conta destino é cadastrada depois', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await expect(page.locator('#total-expenses')).toContainText('500,00');

    await page.getByRole('tab', { name: 'Contas' }).click();
    await page.locator('#new-account').click();
    await page.locator('#account-nickname').fill('Poupança');
    await page.locator('#account-bank').fill('001');
    await page.locator('#account-branch').fill('655');
    await page.locator('#account-number').fill('35462431-8');
    await page.locator('#account-save').click();
    await expect(page.locator('.account-card')).toHaveCount(2);

    const sourceCard = page.locator('.account-card', { hasText: 'Ag. 1234' });
    await sourceCard.getByRole('button', { name: 'Ver transações' }).click();

    await expect(page.locator('#total-expenses')).toContainText('0,00');
    const transferRow = page.locator('#transactions-body tr[data-key]', { hasText: 'TED' });
    await expect(transferRow).toContainText('Transferências');
    await expect(transferRow).toContainText('Fora do resumo');
    await expect(transferRow).toContainText('Conta destino: Poupança');

    await transferRow.click();
    await expect(page.locator('#transaction-transfer-info')).toBeVisible();
    await expect(page.locator('#transaction-transfer-target')).toContainText('Ag. 655');
    await expect(page.locator('#transaction-transfer-status')).toContainText(
      'Conta cadastrada: Poupança',
    );
    await expect(page.locator('#transaction-classification')).toContainText(
      'ignorada automaticamente',
    );
    await expect(page.locator('#transaction-excluded')).toBeChecked();
  });

  test('permite ignorar manualmente uma transferência sem conta cadastrada', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/transferencia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#total-expenses')).toContainText('500,00');

    await page.getByRole('tab', { name: 'Transações' }).click();
    const transferRow = page.locator('#transactions-body tr[data-key]', { hasText: 'TED' });
    await transferRow.click();

    await expect(page.locator('#transaction-transfer-info')).toBeVisible();
    await expect(page.locator('#transaction-transfer-status')).toContainText(
      'Conta não cadastrada',
    );
    await expect(page.locator('#transaction-excluded')).not.toBeChecked();

    await page.locator('#transaction-excluded').check();
    await page.locator('#transaction-save').click();
    await expect(page.locator('#total-expenses')).toContainText('0,00');
    await expect(page.locator('#transactions-body')).toContainText('Fora do resumo');
  });

  test('registra falha de importação na aba de logs', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.locator('#ofx-file').setInputFiles({
      name: 'invalido.ofx',
      mimeType: 'text/plain',
      buffer: Buffer.from('arquivo sem estrutura OFX'),
    });
    await expect(page.locator('#alert')).toBeVisible();

    await page.getByRole('tab', { name: 'Importações' }).click();
    const failedLog = page.locator('.import-log', { hasText: 'invalido.ofx' });
    await expect(failedLog).toContainText('Falha');
    await expect(failedLog).toContainText('estrutura OFX');

    await page.locator('#imports-log-status').selectOption('failed');
    await expect(page.locator('.import-log')).toHaveCount(1);
    await page.locator('#imports-log-clear').click();
    await expect(page.locator('.import-log')).toHaveCount(2);
  });

  test('destaca gastos fora do padrão histórico', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/gastos-anomalia.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.getByRole('tab', { name: 'Insights' }).click();
    const card = page.locator('#insights-list .insight-card', { hasText: 'Gastos fora do padrão' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Supermercado Extra');
    await expect(card).toContainText('600,00');
    await expect(card.getByRole('button', { name: 'Ver transações' })).toBeVisible();

    await page.getByRole('tab', { name: 'Transações' }).click();
    await expect(page.locator('#transactions-body')).toContainText('Supermercado Extra');
  });

  test('corrige charset declarado incorretamente no cabeçalho', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ofx-file').setInputFiles('tests/fixtures/extrato-utf8-header-1252.ofx');
    await expect(page.locator('#import-review')).toBeVisible();
    await expect(page.locator('#review-charset')).toContainText('UTF-8');
    await expect(page.locator('#review-charset')).toContainText('corrigido');
    await expect(page.locator('#review-charset')).toContainText('1252');

    await page.locator('#review-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.getByRole('tab', { name: 'Transações' }).click();
    await expect(page.locator('#transactions-body')).toContainText('Ação & Coração');
    await expect(page.locator('#transactions-body')).not.toContainText('Ã');

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toContainText('Codificação: UTF-8');
  });

  test('importa um lote agrupado por conta e reporta o resumo', async ({ page }) => {
    await page.goto('/');
    await page
      .locator('#ofx-file')
      .setInputFiles([
        'tests/fixtures/extrato.ofx',
        'tests/fixtures/extrato-fevereiro.ofx',
        'tests/fixtures/extrato-poupanca.ofx',
      ]);

    await expect(page.locator('#import-batch')).toBeVisible();
    await expect(page.locator('#import-batch-summary')).toContainText('3 arquivos prontos');
    await expect(page.locator('.batch-file')).toHaveCount(3);
    await expect(page.locator('.batch-group')).toHaveCount(2);

    const checkingGroup = page.locator('.batch-group', { hasText: 'Conta 12345-6' });
    await expect(checkingGroup).toContainText('2 arquivo(s) serão importados');
    await expect(checkingGroup.locator('#batch-nickname-0')).toHaveValue('Conta corrente');
    await expect(page.locator('.batch-group', { hasText: 'Conta 99999-9' })).toContainText(
      '1 arquivo(s) serão importados',
    );
    await expect(
      page
        .locator('.batch-group', { hasText: 'Conta 99999-9' })
        .locator('input[data-batch-nickname]'),
    ).toHaveValue('Poupança');

    await page.locator('#batch-confirm').click();

    await expect(page.locator('#import-batch')).toBeHidden();
    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('#snackbar-message')).toContainText('3 extrato(s) importado(s)');

    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card')).toHaveCount(2);
    await expect(page.locator('.account-card', { hasText: 'Conta 12345-6' })).toContainText(
      '3.180,00',
    );

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toHaveCount(3);
    await expect(page.locator('.import-log', { hasText: 'extrato-fevereiro.ofx' })).toContainText(
      'Concluída',
    );
  });

  test('cancelar um lote iniciado no demo mantém o workspace real', async ({ page }) => {
    await importDemo(page);
    await expect(page.locator('#demo-banner')).toBeVisible();

    await page
      .locator('#ofx-file')
      .setInputFiles(['tests/fixtures/extrato.ofx', 'tests/fixtures/extrato-fevereiro.ofx']);
    await expect(page.locator('#import-batch')).toBeVisible();

    await page.locator('#batch-cancel').click();

    await expect(page.locator('#import-batch')).toBeHidden();
    await expect(page.locator('#demo-banner')).toBeHidden();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
  });

  test('remove um arquivo do lote antes de importar', async ({ page }) => {
    await page.goto('/');
    await page
      .locator('#ofx-file')
      .setInputFiles([
        'tests/fixtures/extrato.ofx',
        'tests/fixtures/extrato-fevereiro.ofx',
        'tests/fixtures/extrato-poupanca.ofx',
      ]);

    await expect(page.locator('#import-batch')).toBeVisible();
    await page
      .locator('.batch-file', { hasText: 'extrato-fevereiro.ofx' })
      .getByRole('button', { name: /Remover/ })
      .click();

    await expect(page.locator('#import-batch-summary')).toContainText('2 arquivos prontos');
    await expect(page.locator('.batch-file')).toHaveCount(2);
    await expect(page.locator('.batch-group', { hasText: 'Conta 12345-6' })).toContainText(
      '1 arquivo(s) serão importados',
    );
    await expect(page.locator('#batch-confirm')).toContainText('Importar 2 extratos');

    await page.locator('#batch-confirm').click();
    await expect(page.locator('#results')).toBeVisible();

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toHaveCount(2);
    await expect(page.locator('.import-log', { hasText: 'extrato-fevereiro.ofx' })).toHaveCount(0);
  });

  test('importa os arquivos válidos e reporta duplicados e falhas do lote', async ({ page }) => {
    await page.goto('/');
    const extrato = readFileSync('tests/fixtures/extrato.ofx');
    await page.locator('#ofx-file').setInputFiles([
      { name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: extrato },
      { name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: extrato },
      {
        name: 'invalido.ofx',
        mimeType: 'text/plain',
        buffer: Buffer.from('arquivo sem estrutura OFX'),
      },
    ]);

    await expect(page.locator('#import-batch')).toBeVisible();
    await expect(page.locator('#import-batch-summary')).toContainText('1 arquivo pronto');
    await expect(page.locator('#import-batch-summary')).toContainText('1 duplicado');
    await expect(page.locator('#import-batch-summary')).toContainText('1 com erro');
    await expect(page.locator('.batch-file', { hasText: 'invalido.ofx' })).toContainText('Erro');
    await expect(
      page.locator('.batch-file', { hasText: 'extrato.ofx' }).filter({ hasText: 'Duplicado' }),
    ).toHaveCount(1);

    await page.locator('#batch-confirm').click();
    await expect(page.locator('#import-batch')).toBeHidden();
    await expect(page.locator('#snackbar-message')).toContainText('1 extrato(s) importado(s)');

    await page.getByRole('tab', { name: 'Importações' }).click();
    await expect(page.locator('.import-log')).toHaveCount(3);
    await expect(page.locator('.import-log', { hasText: 'Duplicada' })).toHaveCount(1);
    await expect(page.locator('.import-log', { hasText: 'Falha' })).toHaveCount(1);
  });

  test('abre o lote em sessão temporária sem gravar no histórico', async ({ page }) => {
    await page.goto('/');
    await page
      .locator('#ofx-file')
      .setInputFiles(['tests/fixtures/extrato.ofx', 'tests/fixtures/extrato-fevereiro.ofx']);

    await expect(page.locator('#import-batch')).toBeVisible();
    await page.locator('#batch-remember').uncheck();
    await expect(page.locator('#batch-note')).toContainText('sessão temporária');
    await page.locator('#batch-confirm').click();

    await expect(page.locator('#import-batch')).toBeHidden();
    await expect(page.locator('#demo-banner-title')).toHaveText('Sessão temporária');
    await expect(page.locator('#demo-chip')).toHaveText('Temporária');
    await expect(page.locator('#clear-data')).toBeHidden();

    await page.getByRole('tab', { name: 'Contas' }).click();
    await expect(page.locator('.account-card')).toHaveCount(1);

    await page.reload();
    await expect(page.locator('#results')).toBeHidden();
    await expect(page.locator('#tip')).toBeVisible();
    await expect(page.locator('#demo-banner')).toBeHidden();
    await expect(page.locator('#clear-data')).toBeVisible();
  });

  test('revisão de lote não cria overflow horizontal no mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page
      .locator('#ofx-file')
      .setInputFiles([
        'tests/fixtures/extrato.ofx',
        'tests/fixtures/extrato-fevereiro.ofx',
        'tests/fixtures/extrato-poupanca.ofx',
      ]);

    await expect(page.locator('#import-batch')).toBeVisible();
    await expect(page.locator('.batch-group')).toHaveCount(2);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );

    expect(hasOverflow).toBe(false);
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

    await page.locator('.transaction-item').first().locator('[data-select-key]').check();
    await expect(page.locator('#bulk-total')).toBeVisible();

    const overflowWithSelection = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );

    expect(overflowWithSelection).toBe(false);
  });
});
