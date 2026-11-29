import { AppError } from '../../core/errors.js';
import { normalizeText } from '../../core/domain/category.js';
import { recordMerchantCategory } from '../../core/domain/merchant-memory.js';
import { formatDate } from '../../core/utils/date.js';
import { formatInteger } from '../../core/utils/number.js';
import { FileInput } from '../components/file-input.js';
import { ImportReviewDialog } from '../components/import-review-dialog.js';
import { InsightsPanel } from '../components/insights-panel.js';
import { BudgetPanel } from '../components/budget-panel.js';
import { PeriodSelector } from '../components/period-selector.js';
import { Snackbar } from '../components/snackbar.js';
import { Tabs } from '../components/tabs.js';
import { TransactionDetailDialog } from '../components/transaction-detail-dialog.js';
import { TransactionsPanel } from '../components/transactions-panel.js';
import { DashboardPresenter } from '../presenters/dashboard-presenter.js';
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
  #dashboardPresenter;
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
      onCategoryChange: (transaction, categoryId) =>
        this.#handleInlineCategoryChange(transaction, categoryId),
      onToggleExcluded: (transaction) => this.#handleToggleExcluded(transaction),
      onBulkCategory: (transactions, categoryId) =>
        this.#handleBulkCategory(transactions, categoryId),
      onBulkExclude: (transactions) => this.#handleBulkExclude(transactions),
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
      discardDialog: this.#elements.discardChangesDialog,
      discardElements: this.#elements.discardChangesElements,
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

    this.#dashboardPresenter = new DashboardPresenter({
      elements: this.#elements,
      chartBuilder: this.#chartBuilder,
      snackbar: this.#snackbar,
      onAnnounce: (message) => this.#announce(message),
    });

    this.#elements.demoButton.addEventListener('click', this.#handleDemo);
    this.#elements.overviewSeeInsights.addEventListener('click', this.#handleOverviewSeeInsights);
    this.#elements.clearData.addEventListener('click', this.#openClearDialog);
    this.#elements.clearDataCancel.addEventListener('click', this.#closeClearDialog);
    this.#elements.clearDataConfirm.addEventListener('click', this.#handleClearConfirm);
    this.#elements.clearDataDialog.addEventListener('click', this.#handleClearDialogBackdrop);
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
      void this.#dashboardPresenter.refreshCharts();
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
      totalInvested: this.#get('#total-invested'),
      investmentCount: this.#get('#investment-count'),
      investmentDelta: this.#get('#investment-delta'),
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
      monthlyCanvas: this.#get('#monthly-chart'),
      monthlyDescription: this.#get('#monthly-description'),
      monthlyEmpty: this.#get('#monthly-empty'),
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
        count: this.#get('#transactions-count'),
        total: this.#get('#transactions-total'),
        exportButton: this.#get('#export-csv'),
        list: this.#get('#transactions-list'),
        tableHint: this.#get('.table-hint'),
        paginationTop: this.#get('#transactions-pagination-top'),
        paginationBottom: this.#get('#transactions-pagination-bottom'),
        bulkBar: this.#get('#transactions-bulk'),
        bulkCount: this.#get('#bulk-count'),
        bulkCategory: this.#get('#bulk-category'),
        bulkExclude: this.#get('#bulk-exclude'),
        bulkExport: this.#get('#bulk-export'),
        bulkSelectAll: this.#get('#bulk-select-all'),
        bulkClear: this.#get('#bulk-clear'),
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
        close: this.#get('#review-close'),
      },
      transactionDialog: this.#get('#transaction-dialog'),
      transactionDialogElements: {
        description: this.#get('#detail-description'),
        merchant: this.#get('#detail-merchant'),
        amount: this.#get('#detail-amount'),
        date: this.#get('#detail-date'),
        type: this.#get('#detail-type'),
        category: this.#get('#transaction-category'),
        classificationHint: this.#get('#transaction-classification'),
        excluded: this.#get('#transaction-excluded'),
        applySimilar: this.#get('#transaction-apply-similar'),
        close: this.#get('#transaction-close'),
        save: this.#get('#transaction-save'),
        cancel: this.#get('#transaction-cancel'),
      },
      discardChangesDialog: this.#get('#discard-changes-dialog'),
      discardChangesElements: {
        keep: this.#get('#discard-changes-keep'),
        confirm: this.#get('#discard-changes-confirm'),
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
    void this.#processFile(this.#demoFile, { skipReview: true });
  };

  /**
   * @param {{ name: string, text: () => Promise<string> }} file
   * @param {{ skipReview?: boolean }} [options]
   */
  async #processFile(file, { skipReview = false } = {}) {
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

      if (skipReview) {
        const activated = await this.#handleImportConfirm({ result, remember: false });

        if (activated && result.warnings.length > 0) {
          this.#snackbar.show(
            `${formatInteger(result.warnings.length)} ${
              result.warnings.length === 1 ? 'aviso' : 'avisos'
            } na importação do exemplo.`,
            { duration: 7000 },
          );
        }

        return;
      }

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

      return true;
    } catch (error) {
      console.error(error);
      this.#showAlert('Não foi possível abrir o painel com este extrato.');

      return false;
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
      merchantMemory: this.#preferencesRepository.getMerchantMemory(),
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
    void this.#dashboardPresenter.render(dashboard);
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

  #handleInlineCategoryChange = (transaction, categoryId) => {
    const excluded =
      categoryId === 'transfer' ? true : transaction.isTransfer ? false : transaction.excluded;

    this.#applyOverrideBatch({
      transactions: [transaction],
      patchFor: () => ({
        categoryId,
        isTransfer: categoryId === 'transfer',
        isRefund: categoryId === 'refund',
        excluded,
      }),
      message: categoryId ? 'Categoria atualizada.' : 'Categoria removida.',
    });
  };

  #handleToggleExcluded = (transaction) => {
    this.#applyOverrideBatch({
      transactions: [transaction],
      patchFor: () => ({ excluded: !transaction.excluded }),
      message: transaction.excluded
        ? 'Transação incluída no resumo.'
        : 'Transação removida do resumo.',
      recordMemory: false,
    });
  };

  #handleBulkCategory = (transactions, categoryId) => {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return;
    }

    this.#applyOverrideBatch({
      transactions,
      patchFor: (transaction, current) => ({
        categoryId,
        isTransfer: categoryId === 'transfer',
        isRefund: categoryId === 'refund',
        excluded:
          categoryId === 'transfer'
            ? true
            : transaction.isTransfer
              ? false
              : (current.excluded ?? transaction.excluded),
      }),
      message: `${transactions.length} ${
        transactions.length === 1 ? 'transação categorizada' : 'transações categorizadas'
      }.`,
    });
  };

  #handleBulkExclude = (transactions) => {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return;
    }

    this.#applyOverrideBatch({
      transactions,
      patchFor: () => ({ excluded: true }),
      message: `${transactions.length} ${
        transactions.length === 1 ? 'transação fora do resumo' : 'transações fora do resumo'
      }.`,
      recordMemory: false,
    });
  };

  /**
   * Aplica overrides em lote, alimenta a memória de comerciante e oferece
   * um único desfazer que restaura o estado anterior.
   */
  #applyOverrideBatch({ transactions, patchFor, message, recordMemory = true }) {
    const previousOverrides = this.#preferencesRepository.getOverrides();
    const previousMemory = this.#preferencesRepository.getMerchantMemory();
    const nextOverrides = { ...previousOverrides };
    let nextMemory = previousMemory;

    for (const transaction of transactions) {
      const current = nextOverrides[transaction.key] ?? {};
      const patch = patchFor(transaction, current);
      nextOverrides[transaction.key] = { ...current, ...patch };

      if (recordMemory && patch.categoryId) {
        nextMemory = recordMerchantCategory(
          nextMemory,
          transaction.merchant || transaction.description,
          patch.categoryId,
        );
      }
    }

    this.#preferencesRepository.setOverrides(nextOverrides);
    this.#preferencesRepository.setMerchantMemory(nextMemory);
    this.#reclassify();
    this.#rebuild(this.#periodSelector.getPeriod(), { resetFilters: false });
    this.#announce(message);
    this.#snackbar.show(message, {
      actionLabel: 'Desfazer',
      onAction: () => {
        this.#preferencesRepository.setOverrides(previousOverrides);
        this.#preferencesRepository.setMerchantMemory(previousMemory);
        this.#reclassify();
        this.#rebuild(this.#periodSelector.getPeriod(), { resetFilters: false });
        this.#snackbar.show('Alteração desfeita.');
      },
      duration: 6000,
    });
  }

  #handleTransactionSave = ({
    transaction,
    categoryId,
    excluded,
    isTransfer,
    isRefund,
    applyToSimilar,
  }) => {
    const previousOverride = this.#preferencesRepository.getOverrides()[transaction.key] ?? null;
    const previousMemory = this.#preferencesRepository.getMerchantMemory();
    this.#preferencesRepository.saveOverride(transaction.key, {
      categoryId,
      excluded,
      isTransfer,
      isRefund,
    });

    if (categoryId) {
      this.#preferencesRepository.recordMerchantCategory(
        transaction.merchant || transaction.description,
        categoryId,
      );
    }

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

    this.#snackbar.show(
      categoryId
        ? 'Categoria atualizada e aprendida para este comerciante.'
        : 'Categoria atualizada.',
      {
        actionLabel: 'Desfazer',
        onAction: () => {
          if (previousOverride) {
            this.#preferencesRepository.saveOverride(transaction.key, previousOverride);
          } else {
            this.#preferencesRepository.deleteOverride(transaction.key);
          }

          this.#preferencesRepository.setMerchantMemory(previousMemory);
          this.#reclassify();
          this.#rebuild(this.#periodSelector.getPeriod(), { resetFilters: false });
          this.#snackbar.show('Alteração desfeita.');
        },
        duration: 6000,
      },
    );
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

  #handleClearDialogBackdrop = (event) => {
    if (event.target === this.#elements.clearDataDialog) {
      this.#closeClearDialog();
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
    this.#activeFileName = '';
    this.#pendingFileName = '';
    this.#fileInput.reset();
    this.#periodSelector.clear();
    this.#clearAlert();
    this.#dashboardPresenter.reset();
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
    this.#elements.clearDataDialog.removeEventListener('click', this.#handleClearDialogBackdrop);
    this.#dashboardPresenter.destroy();
    this.#chartBuilder.destroyAll();
  }
}
