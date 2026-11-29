import { AppError } from '../../core/errors.js';
import { normalizeText } from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger, formatPercent } from '../../core/utils/number.js';
import { Chart } from '../components/chart.js';
import { FileInput } from '../components/file-input.js';
import { ImportReviewDialog } from '../components/import-review-dialog.js';
import { InsightsPanel } from '../components/insights-panel.js';
import { BudgetPanel } from '../components/budget-panel.js';
import { PeriodSelector } from '../components/period-selector.js';
import { Snackbar } from '../components/snackbar.js';
import { Tabs } from '../components/tabs.js';
import { TransactionDetailDialog } from '../components/transaction-detail-dialog.js';
import { TransactionsPanel } from '../components/transactions-panel.js';
import { readChartTheme } from '../theme.js';
import { downloadTransactionsCsv } from '../utils/csv.js';

/**
 * View principal: orquestra importação, período, painéis, categorias,
 * orçamento, persistência local e acessibilidade.
 */
export class MainView {
  #root;
  #loader;
  #parseOfxFile;
  #classifyTransactions;
  #buildDashboard;
  #preferencesRepository;
  #sessionRepository;
  #chartBuilder;
  #demoFile;
  #elements;
  #fileInput;
  #periodSelector;
  #tabs;
  #charts;
  #transactionsPanel;
  #overviewInsights;
  #insightsPanel;
  #budgetPanel;
  #transactionDialog;
  #importReview;
  #snackbar;
  #processing = false;
  #account = null;
  #rawTransactions = [];
  #classifiedTransactions = [];
  #dashboard = null;
  #distributionMode = 'expenses';
  #activeFileName = '';
  #pendingFileName = '';

  /**
   * @param {{
   *   root: HTMLElement,
   *   loader: import('../components/loader.js').Loader,
   *   parseOfxFile: import('../../application/usecases/parse-ofx-file.js').ParseOfxFile,
   *   classifyTransactions: import('../../application/usecases/classify-transactions.js').ClassifyTransactions,
   *   buildDashboard: import('../../application/usecases/build-dashboard.js').BuildDashboard,
   *   preferencesRepository: import('../../core/ports/preferences-repository.js').PreferencesRepository,
   *   sessionRepository: import('../../core/ports/session-repository.js').SessionRepository,
   *   chartBuilder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder,
   *   demoFile: { name: string, text: () => Promise<string> }
   * }} options
   */
  constructor({
    root,
    loader,
    parseOfxFile,
    classifyTransactions,
    buildDashboard,
    preferencesRepository,
    sessionRepository,
    chartBuilder,
    demoFile,
  }) {
    if (!(root instanceof HTMLElement)) {
      throw new Error('O elemento raiz da aplicação é obrigatório.');
    }

    this.#root = root;
    this.#loader = loader;
    this.#parseOfxFile = parseOfxFile;
    this.#classifyTransactions = classifyTransactions;
    this.#buildDashboard = buildDashboard;
    this.#preferencesRepository = preferencesRepository;
    this.#sessionRepository = sessionRepository;
    this.#chartBuilder = chartBuilder;
    this.#demoFile = demoFile;
    this.#chartBuilder.setTheme(readChartTheme());

    this.#elements = this.#mapElements();
    this.#fileInput = new FileInput({
      input: this.#elements.input,
      dropzone: this.#elements.dropzone,
      fileNameElement: this.#elements.fileName,
      onSelect: (file) => this.#processFile(file),
    });

    this.#charts = {
      flow: new Chart({
        builder: this.#chartBuilder,
        canvas: this.#elements.flowCanvas,
        descriptionElement: this.#elements.flowDescription,
        emptyElement: this.#elements.flowEmpty,
        kind: 'flow',
      }),
      distribution: new Chart({
        builder: this.#chartBuilder,
        canvas: this.#elements.distributionCanvas,
        descriptionElement: this.#elements.distributionDescription,
        emptyElement: this.#elements.distributionEmpty,
        kind: 'doughnut',
      }),
      sankey: new Chart({
        builder: this.#chartBuilder,
        canvas: this.#elements.sankeyCanvas,
        descriptionElement: this.#elements.sankeyDescription,
        emptyElement: this.#elements.sankeyEmpty,
        kind: 'sankey',
      }),
    };

    this.#periodSelector = new PeriodSelector({
      select: this.#elements.periodSelect,
      customPanel: this.#elements.periodCustom,
      fromInput: this.#elements.periodFrom,
      toInput: this.#elements.periodTo,
      applyButton: this.#elements.periodApply,
      onChange: (period) => this.#handlePeriodChange(period),
    });
    this.#tabs = new Tabs({
      nav: this.#elements.tabsNav,
      panels: this.#elements.panels,
      initial: 'overview',
      onChange: () => this.#handleTabChange(),
    });
    this.#transactionsPanel = new TransactionsPanel({
      elements: this.#elements.transactions,
      onSelect: (transaction) =>
        this.#transactionDialog.open(transaction, this.#account?.currency ?? 'BRL'),
      onExport: (transactions) => this.#handleExport(transactions),
    });
    this.#overviewInsights = new InsightsPanel({
      list: this.#elements.overviewInsightsList,
      empty: this.#elements.overviewInsightsEmpty,
      onAction: (action) => this.#handleInsightAction(action),
      limit: 3,
    });
    this.#insightsPanel = new InsightsPanel({
      list: this.#elements.insightsList,
      recurringList: this.#elements.recurringList,
      empty: this.#elements.insightsEmpty,
      onAction: (action) => this.#handleInsightAction(action),
    });
    this.#budgetPanel = new BudgetPanel({
      list: this.#elements.budgetList,
      summary: this.#elements.budgetSummary,
      note: this.#elements.budgetNote,
      onBudgetChange: (categoryId, value) => this.#handleBudgetChange(categoryId, value),
    });
    this.#transactionDialog = new TransactionDetailDialog({
      dialog: this.#elements.transactionDialog,
      elements: this.#elements.transactionDialogElements,
      onSave: (input) => this.#handleTransactionSave(input),
    });
    this.#importReview = new ImportReviewDialog({
      dialog: this.#elements.importReviewDialog,
      elements: this.#elements.importReviewElements,
      onConfirm: (input) => this.#handleImportConfirm(input),
      onCancel: () => this.#handleImportCancel(),
    });
    this.#snackbar = new Snackbar({
      element: this.#elements.snackbar,
      message: this.#elements.snackbarMessage,
      action: this.#elements.snackbarAction,
      close: this.#elements.snackbarClose,
    });

    this.#elements.demoButton.addEventListener('click', this.#handleDemo);
    this.#elements.overviewSeeInsights.addEventListener('click', this.#handleOverviewSeeInsights);
    this.#elements.clearData.addEventListener('click', this.#openClearDialog);
    this.#elements.clearDataCancel.addEventListener('click', this.#closeClearDialog);
    this.#elements.clearDataConfirm.addEventListener('click', this.#handleClearConfirm);

    for (const button of this.#elements.distributionButtons) {
      button.addEventListener('click', this.#handleDistributionClick);
    }

    this.#syncDistributionButtons();
  }

  /**
   * Carrega a última sessão salva, sem abrir o diálogo de revisão.
   * @returns {Promise<boolean>}
   */
  async restoreSession() {
    try {
      const session = await this.#sessionRepository.load();

      if (!session) {
        return false;
      }

      this.#activateTransactions({
        account: session.account,
        transactions: session.transactions,
        resetFilters: true,
      });
      this.#activeFileName = `Sessão de ${formatDate(session.savedAt)}`;
      this.#fileInput.setFileName(this.#activeFileName);

      return true;
    } catch (error) {
      console.warn('Não foi possível restaurar a sessão local.', error);
      return false;
    }
  }

  /**
   * @param {{ restored?: boolean }} [options]
   */
  init({ restored = false } = {}) {
    this.#chartBuilder.setTheme(readChartTheme());
    this.#loader.hide();
    this.#announce('MyFin pronto. Selecione um arquivo OFX para começar.');

    if (restored) {
      this.#snackbar.show('Sessão restaurada do armazenamento local.', {
        actionLabel: 'Apagar dados',
        onAction: this.#openClearDialog,
        duration: 8000,
      });
      window.requestAnimationFrame(() => {
        this.#elements.results.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    }
  }

  /**
   * Reaplica as cores dos tokens após a troca de tema.
   */
  onThemeChange() {
    this.#chartBuilder.setTheme(readChartTheme());

    if (this.#dashboard) {
      void this.#renderCharts(this.#dashboard);
    }
  }

  #mapElements() {
    return {
      input: this.#get('#ofx-file'),
      dropzone: this.#get('#file-drop'),
      fileName: this.#get('#file-name'),
      alert: this.#get('#alert'),
      alertTitle: this.#get('#alert-title'),
      alertMessage: this.#get('#alert-message'),
      uploadProgress: this.#get('#upload-progress'),
      demoButton: this.#get('#demo-button'),
      results: this.#get('#results'),
      tip: this.#get('#tip'),
      status: this.#get('#status-message'),
      periodSelect: this.#get('#period-select'),
      periodCustom: this.#get('#period-custom'),
      periodFrom: this.#get('#period-from'),
      periodTo: this.#get('#period-to'),
      periodApply: this.#get('#period-apply'),
      periodCaption: this.#get('#period-caption'),
      tabsNav: this.#get('#results-tabs'),
      panels: {
        overview: this.#get('#panel-overview'),
        transactions: this.#get('#panel-transactions'),
        insights: this.#get('#panel-insights'),
        budget: this.#get('#panel-budget'),
      },
      accountInfo: this.#get('#account-info'),
      totalIncome: this.#get('#total-income'),
      totalExpenses: this.#get('#total-expenses'),
      balance: this.#get('#balance'),
      balanceCard: this.#get('#balance-card'),
      incomeCount: this.#get('#income-count'),
      expenseCount: this.#get('#expense-count'),
      balanceCount: this.#get('#balance-count'),
      incomeDelta: this.#get('#income-delta'),
      expenseDelta: this.#get('#expense-delta'),
      balanceDelta: this.#get('#balance-delta'),
      flowCanvas: this.#get('#flow-chart'),
      flowDescription: this.#get('#flow-description'),
      flowEmpty: this.#get('#flow-empty'),
      distributionCanvas: this.#get('#distribution-chart'),
      distributionDescription: this.#get('#distribution-description'),
      distributionEmpty: this.#get('#distribution-empty'),
      distributionButtons: Array.from(this.#root.querySelectorAll('[data-distribution]')),
      sankeyCanvas: this.#get('#sankey-chart'),
      sankeyDescription: this.#get('#sankey-description'),
      sankeyEmpty: this.#get('#sankey-empty'),
      overviewInsightsList: this.#get('#overview-insights'),
      overviewInsightsEmpty: this.#get('#overview-insights-empty'),
      overviewSeeInsights: this.#get('#overview-see-insights'),
      transactions: {
        search: this.#get('#transaction-search'),
        category: this.#get('#filter-category'),
        type: this.#get('#filter-type'),
        sort: this.#get('#filter-sort'),
        clear: this.#get('#clear-filters'),
        chips: this.#get('#active-filters'),
        body: this.#get('#transactions-body'),
        count: this.#get('#transactions-count'),
        tableScroll: this.#get('.table-scroll'),
        tableHint: this.#get('.table-hint'),
        exportButton: this.#get('#export-csv'),
        pagination: this.#get('#table-pagination'),
        pagePrev: this.#get('#page-prev'),
        pageNext: this.#get('#page-next'),
        pageInfo: this.#get('#page-info'),
      },
      insightsList: this.#get('#insights-list'),
      insightsEmpty: this.#get('#insights-empty'),
      recurringList: this.#get('#recurring-list'),
      budgetSummary: this.#get('#budget-summary'),
      budgetList: this.#get('#budget-list'),
      budgetNote: this.#get('#budget-note'),
      importReviewDialog: this.#get('#import-review'),
      importReviewElements: {
        account: this.#get('#review-account'),
        period: this.#get('#review-period'),
        count: this.#get('#review-count'),
        duplicates: this.#get('#review-duplicates'),
        warnings: this.#get('#review-warnings'),
        remember: this.#get('#review-remember'),
        confirm: this.#get('#review-confirm'),
        cancel: this.#get('#review-cancel'),
      },
      transactionDialog: this.#get('#transaction-dialog'),
      transactionDialogElements: {
        description: this.#get('#detail-description'),
        merchant: this.#get('#detail-merchant'),
        amount: this.#get('#detail-amount'),
        date: this.#get('#detail-date'),
        type: this.#get('#detail-type'),
        category: this.#get('#transaction-category'),
        excluded: this.#get('#transaction-excluded'),
        applySimilar: this.#get('#transaction-apply-similar'),
        save: this.#get('#transaction-save'),
        cancel: this.#get('#transaction-cancel'),
      },
      clearData: this.#get('#clear-data'),
      clearDataDialog: this.#get('#clear-data-dialog'),
      clearDataCancel: this.#get('#clear-data-cancel'),
      clearDataConfirm: this.#get('#clear-data-confirm'),
      snackbar: this.#get('#snackbar'),
      snackbarMessage: this.#get('#snackbar-message'),
      snackbarAction: this.#get('#snackbar-action'),
      snackbarClose: this.#get('#snackbar-close'),
    };
  }

  #handleDemo = () => {
    this.#processFile(this.#demoFile);
  };

  /**
   * @param {{ name: string, text: () => Promise<string> }} file
   */
  async #processFile(file) {
    if (this.#processing) {
      return;
    }

    this.#processing = true;
    this.#pendingFileName = file.name;
    this.#fileInput.setFileName(file.name);
    this.#clearAlert();
    this.#setBusy(true);

    try {
      const result = await this.#parseOfxFile.execute(file);
      this.#importReview.open(result);
    } catch (error) {
      if (!(error instanceof AppError)) {
        console.error(error);
      }

      const message = this.#messageFor(error);
      this.#showAlert(message);
      this.#announce(message);

      if (!this.#dashboard) {
        this.#elements.tip.hidden = false;
      } else {
        this.#fileInput.setFileName(this.#activeFileName);
      }

      this.#pendingFileName = '';
    } finally {
      this.#processing = false;
      this.#setBusy(false);
    }
  }

  #handleImportConfirm = async ({ result, remember }) => {
    try {
      this.#activateTransactions({
        account: result.account,
        transactions: result.transactions,
        resetFilters: true,
      });
      this.#activeFileName = this.#pendingFileName;
      this.#fileInput.setFileName(this.#activeFileName);
      this.#pendingFileName = '';
      await this.#persistSession(remember, result);
      this.#elements.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      console.error(error);
      this.#showAlert('Não foi possível abrir o painel com este extrato.');
    }
  };

  #handleImportCancel = () => {
    this.#announce('Importação cancelada.');
    this.#pendingFileName = '';

    if (!this.#dashboard) {
      this.#fileInput.reset();
      this.#elements.tip.hidden = false;
    } else {
      this.#fileInput.setFileName(this.#activeFileName);
    }
  };

  /**
   * @param {{
   *   account: import('../../core/domain/bank-account.js').BankAccount,
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   resetFilters: boolean
   * }} input
   */
  #activateTransactions({ account, transactions, resetFilters }) {
    this.#account = account;
    this.#rawTransactions = transactions;
    this.#reclassify();

    const period = this.#periodSelector.setTransactions(this.#rawTransactions);

    if (!period) {
      throw new Error('O extrato não possui transações para exibir.');
    }

    this.#elements.results.hidden = false;
    this.#elements.tip.hidden = true;
    this.#clearAlert();
    this.#tabs.setActive('overview', { emit: false });
    this.#rebuild(period, { resetFilters });
    this.#announce(
      `${formatInteger(transactions.length)} transações importadas de ${account.displayLabel}.`,
    );
  }

  #reclassify() {
    this.#classifiedTransactions = this.#classifyTransactions.execute({
      transactions: this.#rawTransactions,
      overrides: this.#preferencesRepository.getOverrides(),
      rules: this.#preferencesRepository.getRules(),
    });
  }

  #handlePeriodChange = (period) => {
    if (!this.#dashboard) {
      return;
    }

    this.#rebuild(period, { resetFilters: false });
    this.#announce(`Período atualizado para ${period.label}.`);
  };

  /**
   * @param {{ from: string, to: string, label: string, compare: boolean }} period
   * @param {{ resetFilters: boolean }} options
   */
  #rebuild(period, { resetFilters }) {
    if (!this.#account) {
      return;
    }

    try {
      this.#dashboard = this.#buildDashboard.execute({
        transactions: this.#classifiedTransactions,
        period,
        currency: this.#account.currency,
      });
    } catch (error) {
      console.error(error);
      this.#showAlert('Não foi possível calcular o painel para este período.');
      return;
    }

    const dashboard = this.#dashboard;
    this.#elements.accountInfo.textContent = this.#account.displayLabel;
    this.#elements.periodCaption.textContent = this.#buildPeriodCaption(dashboard);
    this.#renderSummary(dashboard);
    this.#transactionsPanel.setData({
      transactions: dashboard.transactions,
      currency: dashboard.currency,
      preserveFilters: !resetFilters,
    });
    this.#overviewInsights.setData({
      insights: dashboard.insights,
      recurring: [],
      currency: dashboard.currency,
    });
    this.#insightsPanel.setData({
      insights: dashboard.insights,
      recurring: dashboard.recurring,
      currency: dashboard.currency,
    });
    this.#budgetPanel.setData({
      transactions: dashboard.transactions,
      budgets: this.#preferencesRepository.getBudgets(),
      currency: dashboard.currency,
      period: dashboard.period,
    });
    void this.#renderCharts(dashboard);
  }

  #buildPeriodCaption(dashboard) {
    const range =
      dashboard.period.from === dashboard.period.to
        ? formatDate(dashboard.period.from)
        : `${formatDate(dashboard.period.from)} a ${formatDate(dashboard.period.to)}`;

    return dashboard.previousSummary && dashboard.previousSummary.transactionCount > 0
      ? `${range} · comparado ao período anterior`
      : range;
  }

  /**
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   */
  #renderSummary(dashboard) {
    const { summary, currency } = dashboard;

    this.#elements.totalIncome.textContent = formatCurrency(summary.totalIncome, currency);
    this.#elements.totalExpenses.textContent = formatCurrency(summary.netExpenses, currency);
    this.#elements.balance.textContent = formatCurrency(summary.balance, currency);
    this.#elements.incomeCount.textContent = `${formatInteger(summary.incomeCount)} ${
      summary.incomeCount === 1 ? 'entrada' : 'entradas'
    }`;
    this.#elements.expenseCount.textContent = `${formatInteger(summary.expenseCount)} ${
      summary.expenseCount === 1 ? 'saída' : 'saídas'
    }${
      summary.totalRefunds > 0
        ? ` · ${formatCurrency(summary.totalRefunds, currency)} estornados`
        : ''
    }`;
    this.#elements.balanceCount.textContent = `${formatInteger(summary.transactionCount)} ${
      summary.transactionCount === 1 ? 'transação' : 'transações'
    }`;

    const balanceState =
      summary.balance > 0 ? 'is-positive' : summary.balance < 0 ? 'is-negative' : 'is-neutral';
    this.#elements.balanceCard.classList.remove('is-positive', 'is-negative', 'is-neutral');
    this.#elements.balanceCard.classList.add(balanceState);

    this.#renderDelta(this.#elements.incomeDelta, summary.totalIncome, dashboard, {
      currency,
      invert: false,
    });
    this.#renderDelta(this.#elements.expenseDelta, summary.netExpenses, dashboard, {
      currency,
      invert: true,
    });
    this.#renderDelta(this.#elements.balanceDelta, summary.balance, dashboard, {
      currency,
      invert: false,
      absolute: true,
    });
  }

  /**
   * @param {HTMLElement} element
   * @param {number} current
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   * @param {{ currency: string, invert: boolean, absolute?: boolean }} options
   */
  #renderDelta(element, current, dashboard, { currency, invert, absolute = false }) {
    element.classList.remove('is-positive', 'is-negative', 'is-neutral');

    if (!dashboard.previousSummary) {
      element.textContent = 'Sem comparação';
      element.classList.add('is-neutral');
      element.removeAttribute('title');
      return;
    }

    const previous =
      element === this.#elements.balanceDelta
        ? dashboard.previousSummary.balance
        : element === this.#elements.incomeDelta
          ? dashboard.previousSummary.totalIncome
          : dashboard.previousSummary.netExpenses;

    if (previous === 0) {
      element.textContent = current === 0 ? 'Sem movimento' : 'Sem base anterior';
      element.classList.add('is-neutral');
      element.title = `Período anterior: ${formatCurrency(previous, currency)}`;
      return;
    }

    const difference = current - previous;
    const tone =
      difference === 0
        ? 'is-neutral'
        : difference > 0
          ? invert
            ? 'is-negative'
            : 'is-positive'
          : invert
            ? 'is-positive'
            : 'is-negative';
    element.classList.add(tone);
    element.title = `Período anterior: ${formatCurrency(previous, currency)}`;

    if (absolute) {
      element.textContent = `${
        difference > 0 ? '+' : ''
      }${formatCurrency(difference, currency)} vs anterior`;
      return;
    }

    const percentage = Math.abs(difference / previous);
    element.textContent = `${difference > 0 ? '↑' : difference < 0 ? '↓' : '→'} ${formatPercent(
      percentage,
    )} vs anterior`;
  }

  /**
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   */
  async #renderCharts(dashboard) {
    this.#charts.flow.setCurrency(dashboard.currency);
    this.#charts.distribution.setCurrency(dashboard.currency);
    this.#charts.sankey.setCurrency(dashboard.currency);
    this.#syncDistributionButtons();

    const outcomes = await Promise.allSettled([
      this.#renderFlowChart(dashboard),
      this.#renderDistributionChart(dashboard),
      this.#renderSankeyChart(dashboard),
    ]);

    if (outcomes.some((outcome) => outcome.status === 'rejected')) {
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') {
          console.error('Falha ao renderizar gráfico.', outcome.reason);
        }
      }

      this.#snackbar.show('Alguns gráficos não puderam ser exibidos.', {
        duration: 6000,
      });
    }
  }

  #renderFlowChart(dashboard) {
    const flow = dashboard.reports.charts.flowByDay;

    return this.#charts.flow.render({
      labels: flow.labels,
      datasets: [
        { label: 'Receitas', values: flow.incomes, counts: flow.incomeCounts },
        { label: 'Despesas', values: flow.expenses, counts: flow.expenseCounts },
      ],
    });
  }

  #renderDistributionChart(dashboard) {
    const isIncome = this.#distributionMode === 'income';
    const series = isIncome
      ? dashboard.reports.charts.incomeByCategory
      : dashboard.reports.charts.expensesByCategory;

    this.#charts.distribution.setEmptyMessage(
      isIncome
        ? 'Nenhuma receita encontrada no período.'
        : 'Nenhuma despesa encontrada no período.',
    );

    return this.#charts.distribution.render({
      ...series,
      label: isIncome ? 'Receitas' : 'Despesas',
    });
  }

  #renderSankeyChart(dashboard) {
    const sankey = dashboard.reports.charts.sankey;

    this.#charts.sankey.setEmptyMessage('Nenhuma entrada ou despesa encontrada no período.');

    return this.#charts.sankey.render(sankey);
  }

  #handleDistributionClick = async (event) => {
    const mode = event.currentTarget.dataset.distribution;

    if ((mode !== 'income' && mode !== 'expenses') || mode === this.#distributionMode) {
      return;
    }

    this.#distributionMode = mode;
    this.#syncDistributionButtons();

    if (!this.#dashboard) {
      return;
    }

    try {
      await this.#renderDistributionChart(this.#dashboard);
      this.#announce(`Distribuição de ${mode === 'income' ? 'receitas' : 'despesas'} exibida.`);
    } catch (error) {
      console.error(error);
      this.#snackbar.show('Não foi possível atualizar o gráfico de distribuição.');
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

  #handleInsightAction = (action) => {
    if (action?.type !== 'filter') {
      return;
    }

    this.#tabs.setActive('transactions');
    this.#transactionsPanel.setCategoryFilter(action.categoryId ?? 'all');
  };

  #handleOverviewSeeInsights = () => {
    this.#tabs.setActive('insights');
  };

  #handleTabChange = () => {
    if (this.#elements.results.hidden) {
      return;
    }

    this.#elements.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  #handleTransactionSave = ({
    transaction,
    categoryId,
    excluded,
    isTransfer,
    isRefund,
    applyToSimilar,
  }) => {
    const previousOverride = this.#preferencesRepository.getOverrides()[transaction.key] ?? null;
    this.#preferencesRepository.saveOverride(transaction.key, {
      categoryId,
      excluded,
      isTransfer,
      isRefund,
    });

    const keyword = normalizeText(transaction.merchant || transaction.description);
    const appliedRule = Boolean(applyToSimilar && categoryId && keyword);

    if (appliedRule) {
      this.#preferencesRepository.addRule({ keyword, categoryId });
    }

    this.#reclassify();
    this.#rebuild(this.#periodSelector.getPeriod(), { resetFilters: false });

    if (appliedRule) {
      this.#snackbar.show('Categoria e regra para transações semelhantes atualizadas.', {
        duration: 6000,
      });
      return;
    }

    this.#snackbar.show('Categoria atualizada.', {
      actionLabel: 'Desfazer',
      onAction: () => {
        if (previousOverride) {
          this.#preferencesRepository.saveOverride(transaction.key, previousOverride);
        } else {
          this.#preferencesRepository.deleteOverride(transaction.key);
        }

        this.#reclassify();
        this.#rebuild(this.#periodSelector.getPeriod(), { resetFilters: false });
        this.#snackbar.show('Alteração desfeita.');
      },
      duration: 6000,
    });
  };

  #handleBudgetChange = (categoryId, value) => {
    this.#preferencesRepository.setBudget(categoryId, value);

    if (this.#dashboard) {
      this.#budgetPanel.setData({
        transactions: this.#dashboard.transactions,
        budgets: this.#preferencesRepository.getBudgets(),
        currency: this.#dashboard.currency,
        period: this.#dashboard.period,
      });
    }

    this.#snackbar.show('Orçamento atualizado.');
  };

  #handleExport = (transactions) => {
    if (transactions.length === 0) {
      return;
    }

    downloadTransactionsCsv(transactions);
    this.#snackbar.show('CSV exportado.');
  };

  #openClearDialog = () => {
    if (!this.#elements.clearDataDialog.open) {
      this.#elements.clearDataDialog.showModal();
    }
  };

  #closeClearDialog = () => {
    if (this.#elements.clearDataDialog.open) {
      this.#elements.clearDataDialog.close();
    }
  };

  #handleClearConfirm = async () => {
    const outcomes = await Promise.allSettled([
      this.#sessionRepository.clear(),
      Promise.resolve(this.#preferencesRepository.clear()),
    ]);

    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') {
        console.error('Falha ao apagar dados locais.', outcome.reason);
      }
    }

    this.#account = null;
    this.#rawTransactions = [];
    this.#classifiedTransactions = [];
    this.#dashboard = null;
    this.#distributionMode = 'expenses';
    this.#activeFileName = '';
    this.#pendingFileName = '';
    this.#fileInput.reset();
    this.#periodSelector.clear();
    this.#clearAlert();
    this.#syncDistributionButtons();
    this.#charts.flow.destroy();
    this.#charts.distribution.destroy();
    this.#charts.sankey.destroy();
    this.#elements.results.hidden = true;
    this.#elements.tip.hidden = false;
    this.#tabs.setActive('overview');
    this.#closeClearDialog();
    this.#announce('Dados locais apagados.');
    this.#snackbar.show('Dados locais apagados.');
  };

  /**
   * @param {boolean} remember
   * @param {Object} result
   */
  async #persistSession(remember, result) {
    if (!remember) {
      try {
        await this.#sessionRepository.clear();
      } catch {
        // Sem IndexedDB disponível: a sessão continua apenas em memória.
      }

      return;
    }

    try {
      await this.#sessionRepository.save({
        account: result.account,
        transactions: result.transactions,
      });
      this.#snackbar.show('Extrato salvo neste navegador.', {
        actionLabel: 'Apagar dados',
        onAction: this.#openClearDialog,
        duration: 7000,
      });
    } catch (error) {
      console.warn('Não foi possível salvar a sessão local.', error);
      this.#snackbar.show('Não foi possível salvar o extrato neste navegador.', {
        duration: 7000,
      });
    }
  }

  #setBusy(busy) {
    this.#fileInput.setBusy(busy);
    this.#elements.demoButton.disabled = busy;
    this.#root.setAttribute('aria-busy', String(busy));
    this.#elements.uploadProgress.hidden = !busy;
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
    const element = this.#root.querySelector(selector) ?? document.querySelector(selector);

    if (!element) {
      throw new Error(`Elemento obrigatório não encontrado: ${selector}`);
    }

    return element;
  }

  destroy() {
    this.#fileInput.destroy();
    this.#periodSelector.destroy();
    this.#tabs.destroy();
    this.#transactionsPanel.destroy();
    this.#budgetPanel.destroy();
    this.#transactionDialog.destroy();
    this.#importReview.destroy();
    this.#snackbar.destroy();
    this.#elements.demoButton.removeEventListener('click', this.#handleDemo);
    this.#elements.overviewSeeInsights.removeEventListener(
      'click',
      this.#handleOverviewSeeInsights,
    );
    this.#elements.clearData.removeEventListener('click', this.#openClearDialog);
    this.#elements.clearDataCancel.removeEventListener('click', this.#closeClearDialog);
    this.#elements.clearDataConfirm.removeEventListener('click', this.#handleClearConfirm);

    for (const button of this.#elements.distributionButtons) {
      button.removeEventListener('click', this.#handleDistributionClick);
    }

    for (const chart of Object.values(this.#charts)) {
      chart.destroy();
    }

    this.#chartBuilder.destroyAll();
  }
}
