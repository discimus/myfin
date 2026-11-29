import { AppError } from '../../core/errors.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger } from '../../core/utils/number.js';
import { Chart } from '../components/chart.js';
import { FileInput } from '../components/file-input.js';
import { readChartTheme } from '../theme.js';

/**
 * View principal: conecta o upload, os casos de uso e a renderização do
 * resumo, dos gráficos e da tabela. Nenhum detalhe de OFX ou Chart.js vive aqui.
 */
export class MainView {
  #root;
  #loader;
  #parseOfxFile;
  #generateReports;
  #chartBuilder;
  #elements;
  #fileInput;
  #charts;
  #processing = false;
  #lastReport = null;
  #distributionMode = 'expenses';

  /**
   * @param {{
   *   root: HTMLElement,
   *   loader: import('../components/loader.js').Loader,
   *   parseOfxFile: import('../../application/usecases/parse-ofx-file.js').ParseOfxFile,
   *   generateReports: import('../../application/usecases/generate-reports.js').GenerateReports,
   *   chartBuilder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder
   * }} options
   */
  constructor({ root, loader, parseOfxFile, generateReports, chartBuilder }) {
    if (!(root instanceof HTMLElement)) {
      throw new Error('O elemento raiz da aplicação é obrigatório.');
    }

    this.#root = root;
    this.#loader = loader;
    this.#parseOfxFile = parseOfxFile;
    this.#generateReports = generateReports;
    this.#chartBuilder = chartBuilder;

    this.#elements = {
      input: this.#get('#ofx-file'),
      dropzone: this.#get('#file-drop'),
      fileName: this.#get('#file-name'),
      alert: this.#get('#alert'),
      alertTitle: this.#get('#alert-title'),
      alertMessage: this.#get('#alert-message'),
      uploadProgress: this.#get('#upload-progress'),
      results: this.#get('#results'),
      tip: this.#get('#tip'),
      status: this.#get('#status-message'),
      accountInfo: this.#get('#account-info'),
      totalIncome: this.#get('#total-income'),
      totalExpenses: this.#get('#total-expenses'),
      balance: this.#get('#balance'),
      balanceCard: this.#get('#balance-card'),
      incomeCount: this.#get('#income-count'),
      expenseCount: this.#get('#expense-count'),
      balanceCount: this.#get('#balance-count'),
      transactionsBody: this.#get('#transactions-body'),
      transactionsCount: this.#get('#transactions-count'),
      tableScroll: this.#get('.table-scroll'),
      tableHint: this.#get('.table-hint'),
      distributionButtons: Array.from(this.#root.querySelectorAll('[data-distribution]')),
    };

    this.#fileInput = new FileInput({
      input: this.#elements.input,
      dropzone: this.#elements.dropzone,
      fileNameElement: this.#elements.fileName,
      onSelect: (file) => this.#handleFile(file),
    });

    this.#charts = {
      flow: new Chart({
        builder: this.#chartBuilder,
        canvas: this.#get('#flow-chart'),
        descriptionElement: this.#get('#flow-description'),
        emptyElement: this.#get('#flow-empty'),
        kind: 'flow',
      }),
      distribution: new Chart({
        builder: this.#chartBuilder,
        canvas: this.#get('#distribution-chart'),
        descriptionElement: this.#get('#distribution-description'),
        emptyElement: this.#get('#distribution-empty'),
        kind: 'doughnut',
      }),
    };

    for (const button of this.#elements.distributionButtons) {
      button.addEventListener('click', this.#handleDistributionClick);
    }

    this.#syncDistributionButtons();
  }

  init() {
    this.#chartBuilder.setTheme(readChartTheme());
    this.#loader.hide();
    window.addEventListener('resize', this.#updateTableHint);
    document.fonts?.ready.then(this.#updateTableHint);
    this.#announce('MyFin pronto. Selecione um arquivo OFX para começar.');
  }

  /**
   * Reaplica as cores dos tokens após a troca de tema.
   */
  async onThemeChange() {
    this.#chartBuilder.setTheme(readChartTheme());

    if (!this.#lastReport) {
      return;
    }

    this.#syncChartCurrency(this.#lastReport.currency);

    const outcomes = await Promise.allSettled([
      this.#renderFlowChart(this.#lastReport),
      this.#renderDistributionChart(this.#lastReport),
    ]);

    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') {
        console.error('Falha ao atualizar um gráfico após a troca de tema.', outcome.reason);
      }
    }
  }

  /**
   * @param {File} file
   */
  async #handleFile(file) {
    if (this.#processing) {
      return;
    }

    this.#processing = true;
    this.#clearAlert();
    this.#setBusy(true);

    try {
      const result = await this.#parseOfxFile.execute(file);

      this.#renderAccount(result.account);
      this.#renderSummary(result.summary, result.account.currency);
      this.#renderTransactions(result.transactions, result.account.currency);
      this.#syncChartCurrency(result.account.currency);

      this.#elements.results.hidden = false;
      this.#elements.tip.hidden = true;

      this.#announce(
        `${formatInteger(result.transactions.length)} transações carregadas de ${file.name}.`,
      );

      const chartErrors = await this.#renderCharts(result);
      const notice = this.#buildNotice(result.warnings, chartErrors);

      if (notice) {
        this.#showAlert(notice, 'warning');
      }
    } catch (error) {
      if (!(error instanceof AppError)) {
        console.error(error);
      }

      const message = this.#messageFor(error);
      this.#showAlert(message);
      this.#announce(message);

      if (this.#elements.results.hidden) {
        this.#elements.tip.hidden = false;
      }
    } finally {
      this.#processing = false;
      this.#setBusy(false);
    }
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   account: import('../../core/domain/bank-account.js').BankAccount,
   *   summary: import('../../core/domain/financial-summary.js').FinancialSummary
   * }} result
   * @returns {Promise<string[]>}
   */
  async #renderCharts(result) {
    const report = this.#generateReports.execute({
      transactions: result.transactions,
      account: result.account,
      summary: result.summary,
    });

    this.#lastReport = report;
    this.#syncChartCurrency(report.currency);

    const outcomes = await Promise.allSettled([
      this.#renderFlowChart(report),
      this.#renderDistributionChart(report),
    ]);

    return outcomes
      .map((outcome, index) => {
        if (outcome.status === 'fulfilled') {
          return null;
        }

        console.error(`Falha ao renderizar o gráfico ${index + 1}.`, outcome.reason);
        return index === 0 ? 'fluxo' : 'distribuição';
      })
      .filter(Boolean);
  }

  /**
   * @param {{
   *   charts: {
   *     flowByDay: {
   *       labels: string[],
   *       incomes: number[],
   *       expenses: number[],
   *       incomeCounts: number[],
   *       expenseCounts: number[]
   *     }
   *   }
   * }} report
   * @returns {Promise<void>}
   */
  async #renderFlowChart(report) {
    const flow = report.charts.flowByDay;

    await this.#charts.flow.render({
      labels: flow.labels,
      datasets: [
        { label: 'Receitas', values: flow.incomes, counts: flow.incomeCounts },
        { label: 'Despesas', values: flow.expenses, counts: flow.expenseCounts },
      ],
    });
  }

  /**
   * @param {{
   *   charts: {
   *     incomeByCategory: {
   *       labels: string[],
   *       values: number[],
   *       counts: number[]
   *     },
   *     expensesByCategory: {
   *       labels: string[],
   *       values: number[],
   *       counts: number[]
   *     }
   *   }
   * }} report
   * @returns {Promise<void>}
   */
  async #renderDistributionChart(report) {
    const isIncome = this.#distributionMode === 'income';
    const series = isIncome ? report.charts.incomeByCategory : report.charts.expensesByCategory;

    this.#charts.distribution.setEmptyMessage(
      isIncome
        ? 'Nenhuma receita encontrada no extrato.'
        : 'Nenhuma despesa encontrada no extrato.',
    );

    await this.#charts.distribution.render({
      ...series,
      label: isIncome ? 'Receitas' : 'Despesas',
    });
  }

  #handleDistributionClick = async (event) => {
    const mode = event.currentTarget.dataset.distribution;

    if ((mode !== 'income' && mode !== 'expenses') || mode === this.#distributionMode) {
      return;
    }

    this.#distributionMode = mode;
    this.#syncDistributionButtons();

    if (!this.#lastReport) {
      return;
    }

    try {
      await this.#renderDistributionChart(this.#lastReport);
      this.#announce(`Distribuição de ${mode === 'income' ? 'receitas' : 'despesas'} exibida.`);
    } catch (error) {
      console.error(error);
      this.#showAlert('Não foi possível atualizar o gráfico de distribuição.', 'warning');
    }
  };

  #syncDistributionButtons() {
    for (const button of this.#elements.distributionButtons) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.distribution === this.#distributionMode),
      );
    }
  }

  /**
   * @param {import('../../core/domain/bank-account.js').BankAccount} account
   */
  #renderAccount(account) {
    this.#elements.accountInfo.textContent = account.displayLabel;
  }

  /**
   * @param {import('../../core/domain/financial-summary.js').FinancialSummary} summary
   * @param {string} currency
   */
  #renderSummary(summary, currency) {
    this.#elements.totalIncome.textContent = formatCurrency(summary.totalIncome, currency);
    this.#elements.totalExpenses.textContent = formatCurrency(summary.totalExpenses, currency);
    this.#elements.balance.textContent = formatCurrency(summary.balance, currency);

    this.#elements.incomeCount.textContent = `${formatInteger(summary.incomeCount)} ${
      summary.incomeCount === 1 ? 'entrada' : 'entradas'
    }`;
    this.#elements.expenseCount.textContent = `${formatInteger(summary.expenseCount)} ${
      summary.expenseCount === 1 ? 'saída' : 'saídas'
    }`;
    this.#elements.balanceCount.textContent = `${formatInteger(summary.transactionCount)} ${
      summary.transactionCount === 1 ? 'transação' : 'transações'
    }`;

    const balanceState =
      summary.balance > 0 ? 'is-positive' : summary.balance < 0 ? 'is-negative' : 'is-neutral';

    this.#elements.balanceCard.classList.remove('is-positive', 'is-negative', 'is-neutral');
    this.#elements.balanceCard.classList.add(balanceState);
  }

  /**
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @param {string} currency
   */
  #renderTransactions(transactions, currency) {
    const fragment = document.createDocumentFragment();

    for (const transaction of transactions) {
      const row = document.createElement('tr');
      const directionClass =
        transaction.amount > 0
          ? 'amount--income'
          : transaction.amount < 0
            ? 'amount--expense'
            : 'amount--neutral';

      const descriptionCell = this.#cell(transaction.description, 'cell-description');
      descriptionCell.dataset.type = formatTransactionType(transaction.type);

      row.append(
        this.#cell(formatDate(transaction.postedAt), 'cell-date'),
        this.#cell(formatCurrency(transaction.amount, currency), `cell-amount ${directionClass}`),
        descriptionCell,
      );

      const typeCell = document.createElement('td');
      typeCell.className = 'cell-type';
      typeCell.title = transaction.type;

      const badge = document.createElement('span');
      badge.className = 'type-badge';
      badge.textContent = formatTransactionType(transaction.type);
      typeCell.append(badge);
      row.append(typeCell);

      fragment.append(row);
    }

    this.#elements.transactionsBody.replaceChildren(fragment);
    this.#elements.transactionsCount.textContent = `${formatInteger(transactions.length)} ${
      transactions.length === 1 ? 'transação' : 'transações'
    }`;
    window.requestAnimationFrame(this.#updateTableHint);
  }

  #updateTableHint = () => {
    const { tableScroll, tableHint } = this.#elements;
    tableHint.hidden = tableScroll.scrollWidth <= tableScroll.clientWidth + 1;
  };

  /**
   * @param {string} text
   * @param {string} [className]
   * @returns {HTMLTableCellElement}
   */
  #cell(text, className = '') {
    const cell = document.createElement('td');
    cell.className = className;
    cell.textContent = text;

    return cell;
  }

  /**
   * @param {string} currency
   */
  #syncChartCurrency(currency) {
    for (const chart of Object.values(this.#charts)) {
      chart.setCurrency(currency);
    }
  }

  /**
   * @param {unknown} error
   * @returns {string}
   */
  #messageFor(error) {
    if (error instanceof AppError) {
      return error.message;
    }

    return 'Não foi possível processar o arquivo. Verifique se ele é um extrato OFX válido.';
  }

  /**
   * @param {string[]} warnings
   * @param {string[]} chartErrors
   * @returns {string}
   */
  #buildNotice(warnings, chartErrors) {
    const parts = [];

    if (warnings.length > 0) {
      parts.push(
        `${formatInteger(warnings.length)} ${
          warnings.length === 1 ? 'transação foi ignorada' : 'transações foram ignoradas'
        }: ${warnings[0]}`,
      );
    }

    if (chartErrors.length > 0) {
      parts.push('Alguns gráficos não puderam ser exibidos, mas seus dados estão na tabela.');
    }

    return parts.join(' ');
  }

  /**
   * @param {string} message
   * @param {'error'|'warning'} [variant]
   */
  #showAlert(message, variant = 'error') {
    this.#elements.alertTitle.textContent =
      variant === 'warning' ? 'Atenção' : 'Não foi possível importar';
    this.#elements.alertMessage.textContent = message;
    this.#elements.alert.dataset.variant = variant;
    this.#elements.alert.hidden = false;
  }

  #clearAlert() {
    this.#elements.alertTitle.textContent = '';
    this.#elements.alertMessage.textContent = '';
    this.#elements.alert.hidden = true;
    delete this.#elements.alert.dataset.variant;
  }

  /**
   * @param {boolean} busy
   */
  #setBusy(busy) {
    this.#fileInput.setBusy(busy);
    this.#root.setAttribute('aria-busy', String(busy));
    this.#elements.uploadProgress.hidden = !busy;
  }

  /**
   * @param {string} message
   */
  #announce(message) {
    this.#elements.status.textContent = message;
  }

  /**
   * @param {string} selector
   * @returns {HTMLElement}
   */
  #get(selector) {
    const element = this.#root.querySelector(selector);

    if (!element) {
      throw new Error(`Elemento obrigatório não encontrado: ${selector}`);
    }

    return element;
  }

  destroy() {
    this.#fileInput.destroy();
    window.removeEventListener('resize', this.#updateTableHint);

    for (const button of this.#elements.distributionButtons) {
      button.removeEventListener('click', this.#handleDistributionClick);
    }

    for (const chart of Object.values(this.#charts)) {
      chart.destroy();
    }

    this.#chartBuilder.destroyAll();
  }
}

/**
 * @param {string} type
 * @returns {string}
 */
function formatTransactionType(type) {
  const labels = {
    CREDIT: 'Crédito',
    DEBIT: 'Débito',
    PAYMENT: 'Pagamento',
    TRANSFER: 'Transferência',
    FEE: 'Tarifa',
    ATM: 'Saque',
    CHECK: 'Cheque',
    DEP: 'Depósito',
    OTHER: 'Outro',
  };

  return labels[type] ?? type;
}
