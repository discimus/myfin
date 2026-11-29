import { AppError } from '../../core/errors.js';
import { Account, accountFingerprint, suggestedAccountName } from '../../core/domain/account.js';
import { PurgeDemoData } from '../../application/usecases/purge-demo-data.js';
import {
  BalanceSnapshot,
  calculateBalanceAt,
  reconcileLedgerBalance,
} from '../../core/domain/balance-snapshot.js';
import { buildBalanceSeries, combineBalanceSeries } from '../../core/domain/balance-series.js';
import { normalizeText } from '../../core/domain/category.js';
import { recordMerchantCategory } from '../../core/domain/merchant-memory.js';
import { Transaction } from '../../core/domain/transaction.js';
import { formatDate, toIsoDate } from '../../core/utils/date.js';
import { endOfMonth } from '../../core/utils/period.js';
import { formatInteger } from '../../core/utils/number.js';
import { AccountDialog } from '../components/account-dialog.js';
import { AccountsPanel } from '../components/accounts-panel.js';
import { ComparisonPanel } from '../components/comparison-panel.js';
import { ConfirmDialog } from '../components/confirm-dialog.js';
import { createOption } from '../dom.js';
import { FileInput } from '../components/file-input.js';
import { ImportBatchDialog } from '../components/import-batch-dialog.js';
import { ImportReviewDialog } from '../components/import-review-dialog.js';
import { ImportsPanel } from '../components/imports-panel.js';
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

const SELECTED_ACCOUNT_KEY = 'myfin:selected-account';
const BATCH_PROGRESS_DELAY_MS = 20;

/**
 * View principal: orquestra importação, período, painéis, categorias,
 * orçamento, persistência local e acessibilidade.
 */
export class MainView {
  #root;
  #loader;
  #parseOfxFile;
  #classifyTransactions;
  #detectInternalTransfers;
  #buildDashboard;
  #preferencesRepository;
  #realPreferencesRepository;
  #demoPreferencesRepository;
  #sessionRepository;
  #ledgerRepository;
  #realLedgerRepository;
  #demoLedgerRepository;
  #temporaryLedgerRepository;
  #temporaryPreferencesRepository;
  #prepareImportBatch;
  #purgeDemoData;
  #mode = 'real';
  #chartBuilder;
  #demoFile;
  #elements;
  #fileInput;
  #periodSelector;
  #tabs;
  #dashboardPresenter;
  #transactionsPanel;
  #comparisonPanel;
  #importsPanel;
  #accountsPanel;
  #accountDialog;
  #confirmDialog;
  #overviewInsights;
  #insightsPanel;
  #budgetPanel;
  #transactionDialog;
  #importReview;
  #importBatch;
  #snackbar;
  #processing = false;
  #account = null;
  #accounts = [];
  #imports = [];
  #importLogs = [];
  #importTransactions = [];
  #snapshots = [];
  #selectedAccountId = 'all';
  #preferredAccountId = null;
  #ledgerAvailable = true;
  #rawTransactions = [];
  #classifiedTransactions = [];
  #dashboard = null;
  #activeFileName = '';
  #pendingFileName = '';
  #pendingResult = null;
  #pendingDuplicateImport = null;
  #parseDurationMs = null;
  #processStartedAt = 0;

  /**
   * @param {{
   *   root: HTMLElement,
   *   loader: import('../components/loader.js').Loader,
   *   parseOfxFile: import('../../application/usecases/parse-ofx-file.js').ParseOfxFile,
   *   classifyTransactions: import('../../application/usecases/classify-transactions.js').ClassifyTransactions,
   *   detectInternalTransfers: import('../../application/usecases/detect-internal-transfers.js').DetectInternalTransfers,
   *   buildDashboard: import('../../application/usecases/build-dashboard.js').BuildDashboard,
   *   preferencesRepository: import('../../core/ports/preferences-repository.js').PreferencesRepository,
   *   demoPreferencesRepository: import('../../core/ports/preferences-repository.js').PreferencesRepository,
   *   sessionRepository: import('../../core/ports/session-repository.js').SessionRepository,
   *   ledgerRepository: import('../../core/ports/ledger-repository.js').LedgerRepository,
   *   demoLedgerRepository: import('../../core/ports/ledger-repository.js').LedgerRepository,
   *   temporaryLedgerRepository: import('../../core/ports/ledger-repository.js').LedgerRepository,
   *   temporaryPreferencesRepository: import('../../core/ports/preferences-repository.js').PreferencesRepository,
   *   prepareImportBatch: import('../../application/usecases/prepare-import-batch.js').PrepareImportBatch,
   *   chartBuilder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder,
   *   demoFile: { name: string, text: () => Promise<string> }
   * }} options
   */
  constructor({
    root,
    loader,
    parseOfxFile,
    classifyTransactions,
    detectInternalTransfers,
    buildDashboard,
    preferencesRepository,
    demoPreferencesRepository,
    sessionRepository,
    ledgerRepository,
    demoLedgerRepository,
    temporaryLedgerRepository,
    temporaryPreferencesRepository,
    prepareImportBatch,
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
    this.#detectInternalTransfers = detectInternalTransfers;
    this.#buildDashboard = buildDashboard;
    this.#preferencesRepository = preferencesRepository;
    this.#realPreferencesRepository = preferencesRepository;
    this.#demoPreferencesRepository = demoPreferencesRepository;
    this.#sessionRepository = sessionRepository;
    this.#ledgerRepository = ledgerRepository;
    this.#realLedgerRepository = ledgerRepository;
    this.#demoLedgerRepository = demoLedgerRepository;
    this.#temporaryLedgerRepository = temporaryLedgerRepository;
    this.#temporaryPreferencesRepository = temporaryPreferencesRepository;
    this.#prepareImportBatch = prepareImportBatch;
    this.#purgeDemoData = new PurgeDemoData({ repository: ledgerRepository });
    this.#chartBuilder = chartBuilder;
    this.#demoFile = demoFile;
    this.#chartBuilder.setTheme(readChartTheme());

    this.#elements = this.#mapElements();
    this.#fileInput = new FileInput({
      input: this.#elements.input,
      dropzone: this.#elements.dropzone,
      fileNameElement: this.#elements.fileName,
      onSelect: (files) => this.#processFiles(files),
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
      onBulkToggleExcluded: (transactions, options) =>
        this.#handleBulkToggleExcluded(transactions, options),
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
    this.#comparisonPanel = new ComparisonPanel({
      section: this.#elements.comparisonSection,
      summary: this.#elements.comparisonSummary,
      list: this.#elements.comparisonList,
      onAction: (categoryId) => this.#handleComparisonAction(categoryId),
    });
    this.#importsPanel = new ImportsPanel({
      elements: this.#elements.importLogs,
      onAction: (action, entry) => this.#handleImportLogAction(action, entry),
    });
    this.#accountsPanel = new AccountsPanel({
      elements: this.#elements.accounts,
      onAction: (action, accountId) => this.#handleAccountAction(action, accountId),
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
      onOpenImports: (duplicateImport) => this.#handleDuplicateOpen(duplicateImport),
    });
    this.#importBatch = new ImportBatchDialog({
      dialog: this.#elements.importBatchDialog,
      elements: this.#elements.importBatchElements,
      onConfirm: (input) => this.#handleBatchConfirm(input),
      onCancel: () => this.#handleBatchCancel(),
    });
    this.#accountDialog = new AccountDialog({
      dialog: this.#elements.accountDialog,
      elements: this.#elements.accountDialogElements,
      onSave: (input) => this.#handleAccountSave(input),
    });
    this.#confirmDialog = new ConfirmDialog({
      dialog: this.#elements.ledgerConfirmDialog,
      elements: this.#elements.ledgerConfirmElements,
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
      onChartAction: (action) => this.#handleChartAction(action),
    });

    this.#elements.demoButton.addEventListener('click', this.#handleDemo);
    this.#elements.demoImport.addEventListener('click', this.#handleDemoImport);
    this.#elements.demoExit.addEventListener('click', this.#handleDemoExit);
    this.#elements.overviewSeeInsights.addEventListener('click', this.#handleOverviewSeeInsights);
    this.#elements.accountSelect.addEventListener('change', this.#handleAccountSelect);
    this.#elements.manageAccounts.addEventListener('click', this.#handleManageAccounts);
    this.#elements.clearData.addEventListener('click', this.#openClearDialog);
    this.#elements.clearDataCancel.addEventListener('click', this.#closeClearDialog);
    this.#elements.clearDataConfirm.addEventListener('click', this.#handleClearConfirm);
    this.#elements.clearDataDialog.addEventListener('click', this.#handleClearDialogBackdrop);
  }

  /**
   * Carrega o ledger local e, se necessário, migra a sessão única antiga.
   * @returns {Promise<boolean>}
   */
  async restoreSession() {
    try {
      this.#useRealContext();
      await this.#purgeLegacyDemoData();
      await this.#loadLedger();

      if (this.#accounts.length === 0) {
        await this.#migrateLegacySession();
      }

      if (this.#accounts.length === 0) {
        return false;
      }

      const stored = readSelectedAccount();
      const validSelection =
        stored === 'all' && this.#canAggregateAccounts()
          ? 'all'
          : this.#accounts.some((account) => account.id === stored)
            ? stored
            : this.#defaultAccountSelection();
      this.#selectedAccountId = validSelection;
      this.#activeFileName = 'Histórico local';
      this.#fileInput.setFileName(this.#activeFileName);
      this.#activateLedger({ resetFilters: true });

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
    this.#updateModeUI();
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
      demoBanner: this.#get('#demo-banner'),
      demoBannerTitle: this.#get('#demo-banner-title'),
      demoBannerMessage: this.#get('#demo-banner-message'),
      demoChip: this.#get('#demo-chip'),
      demoImport: this.#get('#demo-import'),
      demoExit: this.#get('#demo-exit'),
      results: this.#get('#results'),
      tip: this.#get('#tip'),
      status: this.#get('#status-message'),
      periodSelect: this.#get('#period-select'),
      periodCustom: this.#get('#period-custom'),
      periodFrom: this.#get('#period-from'),
      periodTo: this.#get('#period-to'),
      periodApply: this.#get('#period-apply'),
      periodCaption: this.#get('#period-caption'),
      accountSelect: this.#get('#account-select'),
      manageAccounts: this.#get('#manage-accounts'),
      tabsNav: this.#get('#results-tabs'),
      panels: {
        overview: this.#get('#panel-overview'),
        transactions: this.#get('#panel-transactions'),
        insights: this.#get('#panel-insights'),
        accounts: this.#get('#panel-accounts'),
        imports: this.#get('#panel-imports'),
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
      balanceEvolutionTitle: this.#get('#balance-evolution-title'),
      balanceEvolutionCanvas: this.#get('#balance-evolution-chart'),
      balanceEvolutionDescription: this.#get('#balance-evolution-description'),
      balanceEvolutionEmpty: this.#get('#balance-evolution-empty'),
      comparisonSection: this.#get('#comparison-section'),
      comparisonSummary: this.#get('#comparison-summary'),
      comparisonList: this.#get('#comparison-list'),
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
        bulkTotal: this.#get('#bulk-total'),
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
      accounts: {
        summary: this.#get('#accounts-summary'),
        list: this.#get('#accounts-list'),
        empty: this.#get('#accounts-empty'),
        newAccount: this.#get('#new-account'),
      },
      importLogs: {
        summary: this.#get('#imports-log-summary'),
        list: this.#get('#imports-log-list'),
        empty: this.#get('#imports-log-empty'),
        search: this.#get('#imports-log-search'),
        status: this.#get('#imports-log-status'),
        account: this.#get('#imports-log-account'),
        clear: this.#get('#imports-log-clear'),
      },
      importReviewDialog: this.#get('#import-review'),
      importReviewElements: {
        account: this.#get('#review-account'),
        period: this.#get('#review-period'),
        count: this.#get('#review-count'),
        duplicates: this.#get('#review-duplicates'),
        historyDuplicates: this.#get('#review-history-duplicates'),
        ledger: this.#get('#review-ledger'),
        charset: this.#get('#review-charset'),
        duplicate: this.#get('#review-duplicate'),
        duplicateMessage: this.#get('#review-duplicate-message'),
        openImports: this.#get('#review-open-imports'),
        form: this.#get('#review-form'),
        warningsSection: this.#get('#review-warnings-section'),
        saveOptions: this.#get('#review-save-options'),
        warnings: this.#get('#review-warnings'),
        accountSelect: this.#get('#review-account-select'),
        accountNote: this.#get('#review-account-note'),
        accountDecision: this.#get('#review-account-decision'),
        registerYes: this.#get('#review-register-yes'),
        registerNo: this.#get('#review-register-no'),
        newAccount: this.#get('#review-new-account'),
        nickname: this.#get('#review-nickname'),
        bank: this.#get('#review-bank'),
        branch: this.#get('#review-branch'),
        accountNumber: this.#get('#review-account-number'),
        currency: this.#get('#review-currency'),
        openingFields: this.#get('#review-opening-fields'),
        openingBalance: this.#get('#review-opening-balance'),
        openingDate: this.#get('#review-opening-date'),
        balanceHint: this.#get('#review-balance-hint'),
        remember: this.#get('#review-remember'),
        rememberRow: this.#get('#review-remember-row'),
        saveRaw: this.#get('#review-save-raw'),
        saveRawRow: this.#get('#review-save-raw-row'),
        persistenceNote: this.#get('#review-persistence-note'),
        confirm: this.#get('#review-confirm'),
        cancel: this.#get('#review-cancel'),
        close: this.#get('#review-close'),
      },
      importBatchDialog: this.#get('#import-batch'),
      importBatchElements: {
        summary: this.#get('#import-batch-summary'),
        files: this.#get('#batch-files'),
        groups: this.#get('#batch-groups'),
        progress: this.#get('#batch-progress'),
        progressBar: this.#get('#batch-progress-bar'),
        progressText: this.#get('#batch-progress-text'),
        remember: this.#get('#batch-remember'),
        saveRaw: this.#get('#batch-save-raw'),
        note: this.#get('#batch-note'),
        confirm: this.#get('#batch-confirm'),
        cancel: this.#get('#batch-cancel'),
        close: this.#get('#batch-close'),
      },
      transactionDialog: this.#get('#transaction-dialog'),
      transactionDialogElements: {
        description: this.#get('#detail-description'),
        merchant: this.#get('#detail-merchant'),
        amount: this.#get('#detail-amount'),
        date: this.#get('#detail-date'),
        type: this.#get('#detail-type'),
        account: this.#get('#detail-account'),
        transferInfo: this.#get('#transaction-transfer-info'),
        transferKind: this.#get('#transaction-transfer-kind'),
        transferTarget: this.#get('#transaction-transfer-target'),
        transferStatus: this.#get('#transaction-transfer-status'),
        category: this.#get('#transaction-category'),
        classificationHint: this.#get('#transaction-classification'),
        excluded: this.#get('#transaction-excluded'),
        excludedLabel: this.#get('#transaction-excluded-label'),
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
      accountDialog: this.#get('#account-dialog'),
      accountDialogElements: {
        title: this.#get('#account-dialog-title'),
        description: this.#get('#account-dialog-description'),
        nickname: this.#get('#account-nickname'),
        currency: this.#get('#account-currency'),
        bank: this.#get('#account-bank'),
        branch: this.#get('#account-branch'),
        accountNumber: this.#get('#account-number'),
        balanceSection: this.#get('#account-balance-section'),
        balanceLabel: this.#get('#account-balance-label'),
        balance: this.#get('#account-balance'),
        balanceDate: this.#get('#account-balance-date'),
        balanceHint: this.#get('#account-balance-hint'),
        save: this.#get('#account-save'),
        cancel: this.#get('#account-cancel'),
        close: this.#get('#account-dialog-close'),
      },
      ledgerConfirmDialog: this.#get('#ledger-confirm-dialog'),
      ledgerConfirmElements: {
        title: this.#get('#ledger-confirm-title'),
        message: this.#get('#ledger-confirm-message'),
        cancel: this.#get('#ledger-confirm-cancel'),
        accept: this.#get('#ledger-confirm-accept'),
      },
      snackbar: this.#get('#snackbar'),
      snackbarMessage: this.#get('#snackbar-message'),
      snackbarAction: this.#get('#snackbar-action'),
      snackbarClose: this.#get('#snackbar-close'),
    };
  }

  #handleDemo = () => {
    void this.#enterDemoMode().then(async () => {
      await this.#processFile(this.#demoFile, {
        skipReview: true,
        source: 'demo',
        silent: true,
      });

      if (this.#mode === 'demo') {
        this.#snackbar.show('Modo demonstração ativado. Nada será salvo.', {
          duration: 6000,
        });
      }
    });
  };

  #handleDemoImport = () => {
    this.#elements.input.click();
  };

  #handleDemoExit = () => {
    void this.#exitTransientMode();
  };

  #useRealContext() {
    this.#mode = 'real';
    this.#ledgerRepository = this.#realLedgerRepository;
    this.#preferencesRepository = this.#realPreferencesRepository;
    this.#updateModeUI();
  }

  #useDemoContext() {
    this.#mode = 'demo';
    this.#ledgerRepository = this.#demoLedgerRepository;
    this.#preferencesRepository = this.#demoPreferencesRepository;
    this.#updateModeUI();
  }

  #useTemporaryContext() {
    this.#mode = 'temporary';
    this.#ledgerRepository = this.#temporaryLedgerRepository;
    this.#preferencesRepository = this.#temporaryPreferencesRepository;
    this.#updateModeUI();
  }

  async #enterDemoMode() {
    if (!this.#demoLedgerRepository || !this.#demoPreferencesRepository) {
      return;
    }

    this.#useDemoContext();
    await this.#demoLedgerRepository.clear();
    this.#demoPreferencesRepository.clear();
    this.#selectedAccountId = 'all';
    this.#resetViewState();
    this.#updateModeUI();
    this.#announce('Modo demonstração ativado. Nada será salvo.');
  }

  async #enterTemporaryMode() {
    if (!this.#temporaryLedgerRepository || !this.#temporaryPreferencesRepository) {
      return;
    }

    this.#useTemporaryContext();
    await this.#temporaryLedgerRepository.clear();
    this.#temporaryPreferencesRepository.clear();
    this.#selectedAccountId = 'all';
    this.#resetViewState();
    this.#updateModeUI();
    this.#announce('Sessão temporária iniciada. O lote não será salvo.');
  }

  async #exitTransientMode() {
    if (this.#mode === 'real') {
      return;
    }

    const previousMode = this.#mode;

    this.#useRealContext();

    if (previousMode === 'demo') {
      await this.#demoLedgerRepository.clear();
      this.#demoPreferencesRepository.clear();
    } else {
      await this.#temporaryLedgerRepository.clear();
      this.#temporaryPreferencesRepository.clear();
    }

    this.#selectedAccountId = 'all';
    this.#resetViewState();
    await this.#loadLedger();

    if (this.#accounts.length > 0) {
      const stored = readSelectedAccount();
      this.#selectedAccountId =
        stored === 'all' && this.#canAggregateAccounts()
          ? 'all'
          : this.#accounts.some((account) => account.id === stored)
            ? stored
            : this.#defaultAccountSelection();
      this.#activateLedger({ resetFilters: true });
    } else {
      this.#syncAccountSelector();
      this.#renderAccounts();
      this.#renderImports();
      this.#elements.results.hidden = true;
      this.#elements.tip.hidden = false;
    }

    this.#updateModeUI();
    this.#snackbar.show(
      previousMode === 'demo' ? 'Você saiu do modo demonstração.' : 'Sessão temporária encerrada.',
      { duration: 5000 },
    );
  }

  async #purgeLegacyDemoData() {
    try {
      const result = await this.#purgeDemoData.execute();

      if (result.removedAccountIds.length > 0) {
        this.#removeDemoOverrides(result.removedAccountIds);
      }
    } catch (error) {
      console.warn('Não foi possível limpar dados de demonstração antigos.', error);
    }
  }

  #removeDemoOverrides(accountIds) {
    const overrides = this.#realPreferencesRepository.getOverrides();
    const prefixes = accountIds.map((accountId) => `acct:${accountId}|`);
    const next = Object.fromEntries(
      Object.entries(overrides).filter(
        ([key]) =>
          !prefixes.some((prefix) => key.startsWith(prefix)) &&
          !key.startsWith('id:demo-') &&
          !key.includes('|id:demo-'),
      ),
    );

    this.#realPreferencesRepository.setOverrides(next);
  }

  #resetViewState() {
    this.#account = null;
    this.#accounts = [];
    this.#imports = [];
    this.#importLogs = [];
    this.#importTransactions = [];
    this.#snapshots = [];
    this.#rawTransactions = [];
    this.#classifiedTransactions = [];
    this.#dashboard = null;
    this.#activeFileName = '';
    this.#pendingFileName = '';
    this.#pendingResult = null;
    this.#pendingDuplicateImport = null;
    this.#parseDurationMs = null;
    this.#preferredAccountId = null;
    this.#fileInput.reset();
    this.#periodSelector.clear();
    this.#clearAlert();
    this.#dashboardPresenter.reset();
    this.#snackbar.hide();
    this.#transactionsPanel.setData({ transactions: [] });
    this.#comparisonPanel.setData({
      comparison: {
        hasPrevious: false,
        currency: 'BRL',
        totals: {
          currentExpenses: 0,
          previousExpenses: 0,
          expenseDelta: 0,
        },
        changes: [],
      },
    });
    this.#accountsPanel.setData({ accounts: [], selectedAccountId: 'all' });
    this.#importsPanel.setData({ entries: [], accounts: [] });
    this.#elements.results.hidden = true;
    this.#elements.tip.hidden = false;
    this.#tabs.setActive('overview', { emit: false });
    this.#syncAccountSelector();
  }

  #updateModeUI() {
    const demo = this.#mode === 'demo';
    const temporary = this.#mode === 'temporary';
    const transient = demo || temporary;

    this.#elements.demoBanner.hidden = !transient;
    this.#elements.demoChip.hidden = !transient;
    this.#elements.clearData.hidden = transient;
    this.#root.dataset.mode = this.#mode;

    if (demo) {
      this.#elements.demoBannerTitle.textContent = 'Modo demonstração';
      this.#elements.demoBannerMessage.textContent =
        'Você está explorando dados fictícios. Nada será salvo no seu histórico real e a demonstração reinicia ao recarregar a página.';
      this.#elements.demoImport.hidden = false;
      this.#elements.demoExit.textContent = 'Sair da demonstração';
      this.#elements.demoChip.textContent = 'Demonstração';
    } else if (temporary) {
      this.#elements.demoBannerTitle.textContent = 'Sessão temporária';
      this.#elements.demoBannerMessage.textContent =
        'Este lote não será salvo no histórico. A sessão fica apenas em memória e desaparece ao recarregar a página.';
      this.#elements.demoImport.hidden = true;
      this.#elements.demoExit.textContent = 'Sair da sessão';
      this.#elements.demoChip.textContent = 'Temporária';
    } else {
      this.#elements.demoBannerTitle.textContent = '';
      this.#elements.demoBannerMessage.textContent = '';
      this.#elements.demoImport.hidden = false;
      this.#elements.demoExit.textContent = 'Sair da demonstração';
      this.#elements.demoChip.textContent = 'Demonstração';
    }
  }

  #persistSelectedAccount(accountId) {
    if (this.#mode === 'real') {
      writeSelectedAccount(accountId);
    }
  }

  /**
   * @param {File[]} files
   */
  async #processFiles(files) {
    if (!Array.isArray(files) || files.length === 0 || this.#processing) {
      return;
    }

    if (files.length === 1) {
      await this.#processFile(files[0]);
      return;
    }

    const validation = this.#prepareImportBatch.validate(files);

    if (!validation.valid) {
      this.#showAlert(validation.message);
      this.#announce(validation.message);
      this.#fileInput.reset();
      return;
    }

    if (this.#mode !== 'real') {
      await this.#exitTransientMode();
    }

    this.#processing = true;
    this.#fileInput.setFileName(`${files.length} arquivos selecionados`);
    this.#clearAlert();
    this.#setBusy(true);

    try {
      await this.#loadLedger();
      const { items, groups } = await this.#prepareImportBatch.execute(files, {
        accounts: this.#accounts.map((account) => account.toJSON()),
        imports: this.#imports,
        importTransactions: this.#importTransactions,
      });
      await this.#logBatchPreparation(items);
      this.#importBatch.open({ items, groups });
    } catch (error) {
      console.error(error);
      const message = this.#messageFor(error);
      this.#showAlert(message);
      this.#announce(message);
      this.#fileInput.reset();
    } finally {
      this.#processing = false;
      this.#setBusy(false);
    }
  }

  /**
   * Registra no histórico o resultado da preparação: falhas de leitura e
   * arquivos já importados. Itens prontos são registrados apenas ao salvar.
   *
   * @param {Array<Object>} items
   */
  async #logBatchPreparation(items) {
    for (const item of items) {
      this.#parseDurationMs = item.durationMs;

      if (item.status === 'error') {
        item.message = this.#messageFor(item.error);
        await this.#recordImportLog(
          this.#createImportLog({
            status: 'failed',
            file: { name: item.fileName, size: item.size },
            message: item.message,
            code: item.error?.name ?? 'parse-error',
            source: 'ofx',
          }),
        );
        continue;
      }

      if (item.reason === 'duplicate-history') {
        item.message = `Já importado em ${formatDate(item.duplicateImport.importedAt)} nesta conta.`;
        await this.#recordImportLog(
          this.#createImportLog({
            status: 'duplicate',
            result: item.result,
            account: this.#findAccountForBank(item.result.account),
            importId: item.duplicateImport.id,
            historyDuplicateCount: item.historyDuplicates,
            message: item.message,
            source: 'ofx',
          }),
        );
        continue;
      }

      if (item.reason === 'duplicate-batch') {
        item.message = 'O mesmo arquivo já aparece neste lote.';
        await this.#recordImportLog(
          this.#createImportLog({
            status: 'duplicate',
            result: item.result,
            account: this.#findAccountForBank(item.result.account),
            message: item.message,
            source: 'ofx',
          }),
        );
      }
    }
  }

  #handleBatchCancel = () => {
    this.#announce('Importação em lote cancelada.');
    this.#fileInput.setFileName(this.#activeFileName);

    if (!this.#activeFileName && !this.#dashboard) {
      this.#fileInput.reset();
    }
  };

  /**
   * @param {{
   *   items: Array<Object>,
   *   groups: Array<Object>,
   *   remember: boolean,
   *   saveRawFile: boolean
   * }} input
   */
  #handleBatchConfirm = async ({ items, groups, remember, saveRawFile }) => {
    if (this.#processing) {
      return;
    }

    this.#processing = true;

    const total = items.length;
    let completed = 0;
    let imported = 0;
    let failed = 0;
    let lastAccountId = null;

    try {
      if (remember) {
        if (this.#mode !== 'real') {
          await this.#exitTransientMode();
        }
      } else {
        await this.#enterTemporaryMode();
      }

      for (const group of groups) {
        let openingPending = group.openingBalance !== null;

        for (const item of group.items) {
          if (item.status !== 'ready') {
            completed += 1;
            continue;
          }

          this.#importBatch.setProgress(completed + 1, total);
          this.#parseDurationMs = item.durationMs;
          const newAccount =
            group.existing && this.#mode === 'real'
              ? null
              : {
                  ...group.accountData,
                  nickname: group.nickname || group.accountData.nickname || '',
                };
          const saved = await this.#handleImportConfirm({
            result: item.result,
            remember: true,
            source: 'ofx',
            silent: true,
            deferRender: true,
            accountId: group.accountId,
            newAccount,
            openingBalance: openingPending ? group.openingBalance : null,
            openingDate: openingPending ? group.openingDate : null,
            saveRawFile,
          });

          if (saved) {
            imported += 1;
            lastAccountId = group.accountId;
            openingPending = false;
          } else {
            failed += 1;
          }

          completed += 1;
          await delay(BATCH_PROGRESS_DELAY_MS);
        }
      }

      this.#importBatch.setProgress(total, total);
      await this.#loadLedger();

      if (lastAccountId && this.#accountById(lastAccountId)) {
        this.#selectedAccountId = lastAccountId;
      } else {
        this.#selectedAccountId = this.#defaultAccountSelection();
      }

      this.#persistSelectedAccount(this.#selectedAccountId);
      this.#activateLedger({ resetFilters: true });
      this.#importBatch.close();
      this.#fileInput.setFileName(
        imported > 0
          ? remember
            ? `${imported} arquivo(s) importado(s)`
            : `${imported} arquivo(s) em sessão temporária`
          : this.#activeFileName,
      );

      const failureNote = failed > 0 ? ` ? ${formatInteger(failed)} com falha` : '';
      const message = remember
        ? `${formatInteger(imported)} extrato(s) importado(s)${failureNote}.`
        : `${formatInteger(imported)} extrato(s) aberto(s) na sessão temporária${failureNote}.`;

      this.#snackbar.show(message, {
        actionLabel: remember ? 'Ver importações' : 'Ver transações',
        onAction: () => this.#tabs.setActive(remember ? 'imports' : 'transactions'),
        duration: 7000,
      });
      this.#announce(message);
    } catch (error) {
      console.error(error);
      this.#importBatch.close();
      this.#showAlert('Não foi possível concluir a importação em lote.');
    } finally {
      this.#processing = false;
    }
  };

  /**
   * @param {{ name: string, text: () => Promise<string> }} file
   * @param {{ skipReview?: boolean, source?: 'ofx'|'demo', silent?: boolean }} [options]
   */
  async #processFile(file, { skipReview = false, source = 'ofx', silent = false } = {}) {
    if (this.#processing) {
      return;
    }

    if (source !== 'demo' && this.#mode !== 'real') {
      await this.#exitTransientMode();
    }

    this.#processing = true;
    this.#processStartedAt = performance.now();
    this.#parseDurationMs = null;
    this.#pendingResult = null;
    this.#pendingDuplicateImport = null;
    this.#pendingFileName = file.name;
    this.#fileInput.setFileName(file.name);
    this.#clearAlert();
    this.#setBusy(true);

    let parsedResult = null;
    let matchedAccount = null;

    try {
      const result = await this.#parseOfxFile.execute(file);
      parsedResult = result;
      await this.#loadLedger();
      this.#parseDurationMs = Math.round(performance.now() - this.#processStartedAt);
      const preferred = this.#preferredAccountId
        ? this.#accountById(this.#preferredAccountId)
        : null;
      matchedAccount = preferred ?? this.#findAccountForBank(result.account);
      this.#pendingResult = result;

      if (skipReview) {
        const activated = await this.#handleImportConfirm({
          result,
          remember: true,
          source,
          silent,
          accountId: matchedAccount?.id ?? null,
          newAccount: {
            nickname: matchedAccount?.nickname ?? result.account.name,
            bankCode: result.account.bankCode,
            branch: result.account.branch,
            accountNumber: result.account.accountNumber,
            currency: result.account.currency,
            accountType: result.account.accountType,
          },
          openingBalance: null,
          openingDate: null,
          saveRawFile: false,
        });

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

      const historyDuplicates = this.#countHistoryDuplicates(
        matchedAccount?.id ?? null,
        result.transactions,
      );
      const historyDuplicatesByAccount = Object.fromEntries(
        this.#accounts.map((account) => [
          account.id,
          this.#countHistoryDuplicates(account.id, result.transactions),
        ]),
      );
      const duplicateImport =
        matchedAccount && result.fileHash
          ? this.#imports.find(
              (record) =>
                record.accountId === matchedAccount.id && record.fileHash === result.fileHash,
            )
          : null;
      const duplicateInOtherAccount =
        result.fileHash &&
        this.#imports.find(
          (record) =>
            record.fileHash === result.fileHash &&
            (!matchedAccount || record.accountId !== matchedAccount.id),
        );

      if (duplicateInOtherAccount) {
        result.warnings.push(
          `Este arquivo já foi importado na conta "${
            this.#accountById(duplicateInOtherAccount.accountId)?.nickname ?? 'outra conta'
          }". A importação continua permitida nesta conta.`,
        );
      }

      if (duplicateImport) {
        this.#pendingDuplicateImport = duplicateImport;
        await this.#recordImportLog(
          this.#createImportLog({
            status: 'duplicate',
            result,
            account: matchedAccount,
            importId: duplicateImport.id,
            historyDuplicateCount: historyDuplicates,
            message: `Arquivo idêntico já importado em ${formatDate(
              duplicateImport.importedAt,
            )} na mesma conta.`,
            source,
          }),
        );
      }

      this.#importReview.open({
        result,
        accounts: this.#accountSummaries(),
        matchedAccount,
        historyDuplicates,
        historyDuplicatesByAccount,
        duplicateImport,
      });
    } catch (error) {
      if (!(error instanceof AppError)) {
        console.error(error);
      }

      const message = this.#messageFor(error);
      this.#parseDurationMs =
        this.#parseDurationMs ?? Math.round(performance.now() - this.#processStartedAt);
      await this.#recordImportLog(
        this.#createImportLog({
          status: 'failed',
          result: parsedResult,
          file,
          account: matchedAccount,
          message,
          code: error?.name ?? 'import-error',
          source,
        }),
      );
      this.#showAlert(message);
      this.#announce(message);

      if (!this.#dashboard) {
        this.#elements.tip.hidden = false;
      } else {
        this.#fileInput.setFileName(this.#activeFileName);
      }

      this.#pendingFileName = '';
    } finally {
      this.#preferredAccountId = null;
      this.#processing = false;
      this.#setBusy(false);
    }
  }

  #handleImportConfirm = async ({
    result,
    remember,
    source = 'ofx',
    silent = false,
    accountId = null,
    newAccount = null,
    openingBalance = null,
    openingDate = null,
    saveRawFile = false,
    deferRender = false,
  }) => {
    let resolvedAccount = null;

    try {
      if (!remember || !this.#ledgerAvailable) {
        const account = accountId
          ? this.#accountById(accountId)
          : Account.fromBankAccount(result.account, { nickname: newAccount?.nickname });
        this.#activateTransactions({
          account,
          transactions: result.transactions,
          resetFilters: true,
        });
        this.#elements.accountSelect.replaceChildren(
          createOption('all', `${account.nickname || account.displayLabel} · temporária`),
        );
        this.#elements.accountSelect.disabled = true;
        this.#activeFileName = result.fileName ?? this.#pendingFileName;
        this.#fileInput.setFileName(this.#activeFileName);
        this.#pendingFileName = '';
        this.#pendingResult = null;

        if (!this.#ledgerAvailable) {
          this.#snackbar.show(
            'Importação aberta apenas nesta sessão: o armazenamento local não está disponível.',
            { duration: 8000 },
          );
        } else {
          await this.#recordImportLog(
            this.#createImportLog({
              status: 'temporary',
              result,
              account,
              message: 'Importação aberta sem salvar no histórico.',
              source,
            }),
          );
          this.#snackbar.show('Importação aberta apenas nesta sessão; nada foi salvo.', {
            duration: 7000,
          });
        }

        this.#announce('Importação aberta sem salvar no histórico.');
        this.#elements.results.scrollIntoView({ behavior: 'smooth', block: 'start' });

        return true;
      }

      await this.#loadLedger();
      const account = this.#resolveImportAccount({
        result,
        accountId,
        newAccount,
      });
      resolvedAccount = account;
      const importId = `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const existingSnapshots = this.#snapshots.filter(
        (snapshot) => snapshot.accountId === account.id,
      );
      const existingTransactions = this.#buildTimeline(account.id);
      const snapshots = [];

      if (openingBalance !== null && openingDate) {
        snapshots.push(
          new BalanceSnapshot({
            accountId: account.id,
            date: openingDate,
            amount: openingBalance,
            source: 'manual',
          }),
        );
      }

      if (Number.isFinite(result.ledgerBalance) && result.ledgerDate) {
        snapshots.push(
          new BalanceSnapshot({
            accountId: account.id,
            date: result.ledgerDate,
            amount: result.ledgerBalance,
            source: 'ofx-ledger',
            importId,
          }),
        );
      }

      const knownFitids = new Set(
        existingTransactions.map((transaction) => transaction.id).filter(Boolean),
      );
      const incomingTransactions = result.transactions
        .filter((transaction) => !transaction.id || !knownFitids.has(transaction.id))
        .map(
          (transaction) =>
            new Transaction({
              ...transaction.toJSON(),
              accountId: account.id,
              accountLabel: account.nickname || account.displayLabel,
            }),
        );
      const reconciliation =
        Number.isFinite(result.ledgerBalance) && result.ledgerDate
          ? reconcileLedgerBalance({
              snapshots: [
                ...existingSnapshots,
                ...snapshots.filter((snapshot) => snapshot.source === 'manual'),
              ],
              transactions: [...existingTransactions, ...incomingTransactions],
              ledgerBalance: result.ledgerBalance,
              ledgerDate: result.ledgerDate,
            })
          : null;

      const dates = result.transactions.map((transaction) => transaction.isoDate).sort();
      const historyDuplicateCount = this.#countHistoryDuplicates(account.id, result.transactions);
      const importRecord = {
        id: importId,
        accountId: account.id,
        fileName: result.fileName ?? this.#pendingFileName,
        fileHash: result.fileHash ?? null,
        fileSize: result.fileSize ?? null,
        importedAt: new Date().toISOString(),
        periodFrom: dates[0] ?? null,
        periodTo: dates[dates.length - 1] ?? null,
        transactionCount: result.transactions.length,
        duplicateCount: result.duplicates ?? 0,
        historyDuplicateCount,
        ledgerBalance: result.ledgerBalance ?? null,
        ledgerDate: result.ledgerDate ? toIsoDate(result.ledgerDate) : null,
        reconciliationDelta: reconciliation?.delta ?? null,
        currency: account.currency,
        rawFileStored: Boolean(saveRawFile && result.rawContent),
        rawFileBlob: saveRawFile ? toStorableContent(result.rawContent) : null,
        rawFileSize: saveRawFile ? (result.fileSize ?? null) : null,
        charset: result.metadata?.charset ?? null,
        declaredCharset: result.metadata?.declaredCharset ?? null,
        source,
      };
      const records = result.transactions.map((transaction, index) => ({
        id: `${importId}:${index}`,
        importId,
        accountId: account.id,
        fitid: transaction.id,
        postedAt: transaction.postedAt.toISOString(),
        amount: transaction.amount,
        description: transaction.description,
        type: transaction.type,
        sequence: index,
      }));

      const successLog = this.#createImportLog({
        status: 'success',
        result,
        account,
        importId,
        historyDuplicateCount,
        transactionCount: result.transactions.length,
      });
      successLog.id = `log-${importId}`;
      successLog.createdAt = importRecord.importedAt;
      successLog.fileName = importRecord.fileName;
      successLog.fileHash = importRecord.fileHash;
      successLog.fileSize = importRecord.fileSize;
      successLog.duplicateCount = importRecord.duplicateCount;
      successLog.historyDuplicateCount = importRecord.historyDuplicateCount;
      successLog.periodFrom = importRecord.periodFrom;
      successLog.periodTo = importRecord.periodTo;
      successLog.rawFileStored = importRecord.rawFileStored;
      successLog.source = source;

      const outcome = await this.#ledgerRepository.saveImport({
        account: account.toJSON(),
        importRecord,
        transactions: records,
        snapshots: snapshots.map((snapshot) => snapshot.toJSON()),
        logRecord: successLog,
      });

      if (!outcome.created) {
        await this.#recordImportLog(
          this.#createImportLog({
            status: 'duplicate',
            result,
            account,
            importId: outcome.import.id,
            historyDuplicateCount,
            message: 'Arquivo detectado como duplicado no momento da gravação.',
            source,
          }),
        );
        this.#pendingResult = null;
        this.#pendingDuplicateImport = null;
        this.#pendingFileName = '';
        this.#snackbar.show('Este arquivo já estava importado nesta conta.', {
          actionLabel: 'Ver importações',
          onAction: () => this.#tabs.setActive('imports'),
          duration: 7000,
        });

        if (!deferRender) {
          this.#fileInput.setFileName(this.#activeFileName);
        }

        return false;
      }

      await this.#loadLedger();

      if (!deferRender) {
        this.#selectedAccountId = account.id;
        this.#persistSelectedAccount(this.#selectedAccountId);
        this.#activeFileName = importRecord.fileName;
        this.#fileInput.setFileName(this.#activeFileName);
        this.#pendingFileName = '';
        this.#pendingResult = null;
        this.#pendingDuplicateImport = null;
        this.#activateLedger({ resetFilters: true });
      }

      if (!silent && !deferRender) {
        this.#snackbar.show('Importação salva no histórico.', {
          actionLabel: 'Ver importações',
          onAction: () => this.#tabs.setActive('imports'),
          duration: 7000,
        });
        this.#elements.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      return true;
    } catch (error) {
      console.error(error);
      await this.#recordImportLog(
        this.#createImportLog({
          status: 'failed',
          result,
          account: resolvedAccount,
          message:
            error instanceof AppError
              ? error.message
              : 'Não foi possível abrir o painel com este extrato.',
          code: error?.name ?? 'save-error',
          source,
        }),
      );
      this.#pendingResult = null;
      this.#pendingDuplicateImport = null;
      this.#showAlert('Não foi possível abrir o painel com este extrato.');

      return false;
    }
  };

  #handleImportCancel = async () => {
    const pending = this.#pendingResult;
    const duplicate = this.#pendingDuplicateImport;

    if (pending && !duplicate) {
      await this.#recordImportLog(
        this.#createImportLog({
          status: 'cancelled',
          result: pending,
          message: 'Revisão da importação cancelada.',
        }),
      );
    }

    this.#announce('Importação cancelada.');
    this.#pendingFileName = '';
    this.#pendingResult = null;
    this.#pendingDuplicateImport = null;
    this.#preferredAccountId = null;

    if (!this.#dashboard) {
      this.#fileInput.reset();
      this.#elements.tip.hidden = false;
    } else {
      this.#fileInput.setFileName(this.#activeFileName);
    }
  };

  #handleDuplicateOpen = (duplicateImport) => {
    this.#tabs.setActive('imports');

    if (duplicateImport?.accountId) {
      this.#importsPanel.setAccountFilter(duplicateImport.accountId);
    }

    this.#pendingResult = null;
    this.#pendingDuplicateImport = null;
    this.#pendingFileName = '';
    this.#fileInput.setFileName(this.#activeFileName);
  };

  /**
   * Ativa a linha do tempo da conta selecionada (ou de todas as contas).
   *
   * @param {{ resetFilters?: boolean, preserveTab?: boolean }} [options]
   * @returns {boolean}
   */
  #activateLedger({ resetFilters = true, preserveTab = false } = {}) {
    const timeline = this.#buildTimeline();
    this.#syncAccountSelector();
    this.#renderAccounts();

    if (timeline.length === 0) {
      this.#account = this.#displayAccount();
      this.#rawTransactions = [];
      this.#classifiedTransactions = [];
      this.#dashboard = null;
      this.#periodSelector.clear();
      this.#dashboardPresenter.reset();
      this.#elements.results.hidden = false;
      this.#elements.tip.hidden = true;
      this.#clearAlert();
      this.#elements.accountInfo.textContent = this.#account.displayLabel;
      this.#transactionsPanel.setData({ transactions: [] });
      this.#tabs.setActive('accounts', { emit: false });
      this.#announce('Nenhuma transação no histórico para esta conta.');

      return false;
    }

    this.#account = this.#displayAccount();
    this.#rawTransactions = timeline;
    this.#reclassify();
    const period = this.#periodSelector.setTransactions(this.#rawTransactions);

    if (!period) {
      return false;
    }

    this.#elements.results.hidden = false;
    this.#elements.tip.hidden = true;
    this.#clearAlert();

    if (!preserveTab) {
      this.#tabs.setActive('overview', { emit: false });
    }

    this.#rebuild(period, { resetFilters });
    this.#announce(`${formatInteger(timeline.length)} transações · ${this.#account.displayLabel}.`);

    return true;
  }

  /**
   * Mantém o modo transitório (importação não salva) sem tocar no ledger.
   *
   * @param {{
   *   account: import('../../core/domain/bank-account.js').BankAccount|Object,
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
    const accounts = this.#accounts.map((account) => account.toJSON());

    if (
      this.#account?.id &&
      this.#account.id !== 'all' &&
      !accounts.some((account) => account.id === this.#account.id)
    ) {
      accounts.push(this.#account.toJSON ? this.#account.toJSON() : this.#account);
    }

    const transferMatches = this.#detectInternalTransfers.execute({
      transactions: this.#transferContextTransactions(),
      accounts,
    });

    this.#classifiedTransactions = this.#classifyTransactions.execute({
      transactions: this.#rawTransactions,
      overrides: this.#preferencesRepository.getOverrides(),
      rules: this.#preferencesRepository.getRules(),
      merchantMemory: this.#preferencesRepository.getMerchantMemory(),
      accounts,
      transferMatches,
    });
  }

  /**
   * Reúne todas as transações conhecidas para detectar os dois lados de uma
   * transferência, mesmo quando apenas uma conta está selecionada ou quando a
   * importação ainda está em memória.
   *
   * @returns {import('../../core/domain/transaction.js').Transaction[]}
   */
  #transferContextTransactions() {
    const byKey = new Map(
      this.#buildTimeline('all').map((transaction) => [transaction.scopedKey, transaction]),
    );

    for (const transaction of this.#rawTransactions) {
      if (!byKey.has(transaction.scopedKey)) {
        byKey.set(transaction.scopedKey, transaction);
      }
    }

    return [...byKey.values()];
  }

  async #recordImportLog(log) {
    if (!this.#ledgerAvailable) {
      return;
    }

    try {
      await this.#ledgerRepository.saveImportLog(log);
      this.#importLogs.unshift(log);
      this.#renderImports();
    } catch (error) {
      console.warn('Não foi possível registrar o log de importação.', error);
    }
  }

  /**
   * @param {{
   *   status: 'success'|'temporary'|'cancelled'|'failed'|'duplicate',
   *   result?: Object|null,
   *   file?: { name?: string, size?: number }|null,
   *   account?: Object|null,
   *   importId?: string|null,
   *   message?: string|null,
   *   code?: string|null,
   *   historyDuplicateCount?: number,
   *   transactionCount?: number|null
   * }} input
   * @returns {Object}
   */
  #createImportLog({
    status,
    result = null,
    file = null,
    account = null,
    importId = null,
    message = null,
    code = null,
    historyDuplicateCount = 0,
    transactionCount = null,
    source = null,
  }) {
    const dates = (result?.transactions ?? []).map((transaction) => transaction.isoDate).sort();
    const accountLabel =
      account?.nickname || account?.displayLabel || result?.account?.displayLabel || null;

    return {
      id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      status,
      fileName: result?.fileName ?? file?.name ?? this.#pendingFileName ?? null,
      fileSize: result?.fileSize ?? file?.size ?? null,
      fileHash: result?.fileHash ?? null,
      accountId: account?.id ?? null,
      accountLabel,
      importId,
      transactionCount: transactionCount ?? (result?.transactions ? result.transactions.length : 0),
      duplicateCount: result?.duplicates ?? 0,
      historyDuplicateCount,
      warningCount: result?.warnings?.length ?? 0,
      periodFrom: dates[0] ?? null,
      periodTo: dates[dates.length - 1] ?? null,
      durationMs: this.#parseDurationMs,
      charset: result?.metadata?.charset ?? null,
      declaredCharset: result?.metadata?.declaredCharset ?? null,
      charsetFallback: result?.metadata?.charsetFallback ?? false,
      source: source ?? (result ? 'ofx' : 'file'),
      message,
      code,
    };
  }

  async #loadLedger() {
    try {
      const data = await this.#ledgerRepository.load();
      this.#accounts = data.accounts.map((record) => new Account(record));
      this.#imports = data.imports;
      this.#importLogs = data.importLogs ?? [];
      this.#importTransactions = data.importTransactions;
      this.#snapshots = data.snapshots.map((record) => new BalanceSnapshot(record));
      this.#ledgerAvailable = true;
    } catch (error) {
      this.#ledgerAvailable = false;
      this.#accounts = [];
      this.#imports = [];
      this.#importLogs = [];
      this.#importTransactions = [];
      this.#snapshots = [];
      console.warn('Armazenamento local indisponível; usando memória.', error);
    }

    if (
      this.#selectedAccountId !== 'all' &&
      !this.#accounts.some((account) => account.id === this.#selectedAccountId)
    ) {
      this.#selectedAccountId = this.#defaultAccountSelection();
    }

    if (this.#selectedAccountId === 'all' && !this.#canAggregateAccounts()) {
      this.#selectedAccountId = this.#defaultAccountSelection();
    }
  }

  async #migrateLegacySession() {
    let legacy;

    try {
      legacy = await this.#sessionRepository.load();
    } catch {
      return;
    }

    if (!legacy || legacy.transactions.length === 0) {
      return;
    }

    const account = Account.fromBankAccount(legacy.account, {
      nickname: legacy.account.name || 'Conta importada',
    });
    const importId = `legacy-${legacy.savedAt}`;
    const dates = legacy.transactions.map((transaction) => transaction.isoDate).sort();
    const records = legacy.transactions.map((transaction, index) => ({
      id: `${importId}:${index}`,
      importId,
      accountId: account.id,
      fitid: transaction.id,
      postedAt: transaction.postedAt.toISOString(),
      amount: transaction.amount,
      description: transaction.description,
      type: transaction.type,
      sequence: index,
    }));

    await this.#ledgerRepository.saveImport({
      account: account.toJSON(),
      importRecord: {
        id: importId,
        accountId: account.id,
        fileName: 'Sessão anterior',
        fileHash: null,
        fileSize: null,
        importedAt: legacy.savedAt,
        periodFrom: dates[0] ?? null,
        periodTo: dates[dates.length - 1] ?? null,
        transactionCount: legacy.transactions.length,
        duplicateCount: 0,
        historyDuplicateCount: 0,
        ledgerBalance: null,
        ledgerDate: null,
        reconciliationDelta: null,
        currency: account.currency,
        rawFileStored: false,
        rawFileBlob: null,
        source: 'legacy',
      },
      transactions: records,
      snapshots: [],
    });

    try {
      await this.#sessionRepository.clear();
    } catch {
      // Mantém a cópia antiga se o armazenamento não permitir limpar.
    }

    await this.#loadLedger();
    this.#selectedAccountId = account.id;
    this.#persistSelectedAccount(account.id);
  }

  /**
   * @param {{
   *   result: Object,
   *   accountId: string|null,
   *   newAccount: Object|null
   * }} input
   * @returns {Account}
   */
  #resolveImportAccount({ result, accountId, newAccount }) {
    if (accountId) {
      const existing = this.#accountById(accountId);

      if (existing) {
        return existing;
      }
    }

    const values = newAccount ?? {};
    const candidate = new Account({
      nickname: values.nickname || result.account.name || suggestedAccountName(result.account),
      currency: values.currency || result.account.currency,
      bankCode: values.bankCode ?? result.account.bankCode,
      branch: values.branch ?? result.account.branch,
      accountNumber: values.accountNumber ?? result.account.accountNumber,
      accountType: values.accountType ?? result.account.accountType,
    });
    const existing = this.#accounts.find(
      (account) =>
        account.fingerprint === candidate.fingerprint && account.currency === candidate.currency,
    );

    return existing ?? candidate;
  }

  #buildTimeline(accountId = this.#selectedAccountId) {
    const accountMap = new Map(this.#accounts.map((account) => [account.id, account]));
    const importMap = new Map(this.#imports.map((record) => [record.id, record]));
    const records = this.#importTransactions
      .filter((record) => accountId === 'all' || record.accountId === accountId)
      .sort((first, second) => {
        const firstImport = importMap.get(first.importId)?.importedAt ?? '';
        const secondImport = importMap.get(second.importId)?.importedAt ?? '';

        return firstImport.localeCompare(secondImport);
      });
    const byFingerprint = new Map();

    for (const record of records) {
      // FITID só é único dentro da conta. Sem FITID, cada linha da
      // importação é mantida, pois duas compras iguais podem ser legítimas.
      const key = record.fitid
        ? `${record.accountId}|${record.fitid}`
        : `${record.importId}|${record.id}`;
      byFingerprint.set(key, record);
    }

    return [...byFingerprint.values()]
      .map((record) => {
        const account = accountMap.get(record.accountId);

        return new Transaction({
          amount: record.amount,
          description: record.description,
          postedAt: record.postedAt,
          type: record.type,
          id: record.fitid,
          accountId: record.accountId,
          accountLabel: account?.nickname || account?.displayLabel || null,
        });
      })
      .sort((first, second) => {
        const byDate = first.isoDate.localeCompare(second.isoDate);
        return byDate || first.description.localeCompare(second.description);
      });
  }

  #displayAccount() {
    if (this.#selectedAccountId !== 'all') {
      return (
        this.#accountById(this.#selectedAccountId) ?? {
          displayLabel: 'Todas as contas',
          currency: this.#accounts[0]?.currency ?? 'BRL',
        }
      );
    }

    return {
      id: 'all',
      displayLabel: 'Todas as contas',
      currency: this.#accounts[0]?.currency ?? 'BRL',
    };
  }

  #accountById(accountId) {
    return this.#accounts.find((account) => account.id === accountId) ?? null;
  }

  #findAccountForBank(bankAccount) {
    const fingerprint = accountFingerprint(bankAccount);

    return (
      this.#accounts.find(
        (account) =>
          accountFingerprint(account) === fingerprint && account.currency === bankAccount.currency,
      ) ?? null
    );
  }

  #countHistoryDuplicates(accountId, transactions) {
    if (!accountId) {
      return 0;
    }

    const known = new Set(
      this.#importTransactions
        .filter((record) => record.accountId === accountId && record.fitid)
        .map((record) => record.fitid),
    );

    return transactions.filter((transaction) => transaction.id && known.has(transaction.id)).length;
  }

  #accountSummaries() {
    return this.#accounts.map((account) => ({
      id: account.id,
      displayLabel: account.displayLabel,
      nickname: account.nickname,
      archived: account.archived,
      hasSnapshots: this.#snapshots.some((snapshot) => snapshot.accountId === account.id),
    }));
  }

  #canAggregateAccounts() {
    const currencies = new Set(this.#accounts.map((account) => account.currency));
    return currencies.size <= 1;
  }

  #defaultAccountSelection() {
    if (this.#canAggregateAccounts() && this.#accounts.length > 1) {
      return 'all';
    }

    return this.#accounts[0]?.id ?? 'all';
  }

  #syncAccountSelector() {
    const options = [];

    this.#elements.accountSelect.disabled = false;

    if (this.#canAggregateAccounts()) {
      options.push(createOption('all', 'Todas as contas'));
    }

    for (const account of this.#accounts) {
      options.push(
        createOption(
          account.id,
          `${account.nickname || account.displayLabel} (${account.currency})`,
        ),
      );
    }

    if (options.length === 0) {
      options.push(createOption('all', 'Todas as contas'));
    }

    this.#elements.accountSelect.replaceChildren(...options);
    const hasSelection = [...this.#elements.accountSelect.options].some(
      (option) => option.value === this.#selectedAccountId,
    );
    this.#elements.accountSelect.value = hasSelection
      ? this.#selectedAccountId
      : this.#defaultAccountSelection();
    this.#selectedAccountId = this.#elements.accountSelect.value;
  }

  #handleAccountSelect = (event) => {
    const value = event.currentTarget.value;

    if (value === 'all' && !this.#canAggregateAccounts()) {
      this.#syncAccountSelector();
      return;
    }

    this.#selectedAccountId = value;
    this.#persistSelectedAccount(value);
    this.#activateLedger({ resetFilters: false, preserveTab: true });
  };

  #handleManageAccounts = () => {
    if (!this.#elements.results.hidden) {
      this.#tabs.setActive('accounts');
    }
  };

  #runningBalances(timeline) {
    if (this.#selectedAccountId === 'all') {
      return new Map();
    }

    const snapshots = this.#snapshots.filter(
      (snapshot) => snapshot.accountId === this.#selectedAccountId,
    );
    const byDate = new Map();

    for (const transaction of timeline) {
      const group = byDate.get(transaction.isoDate) ?? [];
      group.push(transaction);
      byDate.set(transaction.isoDate, group);
    }

    const balances = new Map();

    for (const [date, transactions] of byDate) {
      const balance = calculateBalanceAt({
        snapshots,
        transactions: timeline,
        date,
      }).amount;

      for (const transaction of transactions) {
        balances.set(transaction.scopedKey, balance);
      }
    }

    return balances;
  }

  #renderAccounts() {
    const accounts = this.#accounts.map((account) => {
      const timeline = this.#buildTimeline(account.id);
      const snapshots = this.#snapshots
        .filter((snapshot) => snapshot.accountId === account.id)
        .sort((first, second) => second.date.localeCompare(first.date));
      const balance = calculateBalanceAt({ snapshots, transactions: timeline });
      const records = this.#imports.filter((record) => record.accountId === account.id);
      const lastImport = records[0] ?? null;
      const lastLedgerImport = records.find((record) => Number.isFinite(record.ledgerBalance));
      const reconciliationDelta = lastLedgerImport?.reconciliationDelta ?? null;
      const balanceStatus = !balance.snapshot
        ? 'missing'
        : reconciliationDelta !== null && Math.abs(reconciliationDelta) >= 0.01
          ? 'divergent'
          : lastLedgerImport
            ? 'reconciled'
            : 'snapshot';

      return {
        ...account.toJSON(),
        displayLabel: account.displayLabel,
        balance: balance.amount,
        balanceDate: balance.date,
        balanceStatus,
        reconciled: balanceStatus === 'reconciled',
        snapshot: snapshots[0] ?? null,
        importCount: records.length,
        lastImportAt: lastImport?.importedAt ?? null,
        reconciliationDelta,
      };
    });
    this.#accountsPanel.setData({
      accounts,
      selectedAccountId: this.#selectedAccountId,
    });
    this.#renderImports();
  }

  #renderImports() {
    this.#importsPanel.setData({
      entries: this.#buildImportLogEntries(),
      accounts: this.#accounts,
    });
  }

  #buildImportLogEntries() {
    const accountMap = new Map(this.#accounts.map((account) => [account.id, account]));
    const importMap = new Map(this.#imports.map((record) => [record.id, record]));
    const loggedImportIds = new Set();

    const entries = this.#importLogs.map((log) => {
      if (log.status === 'success' && log.importId) {
        loggedImportIds.add(log.importId);
      }

      const importRecord = log.importId ? importMap.get(log.importId) : null;
      const accountId = log.accountId ?? importRecord?.accountId ?? null;
      const account = accountId ? accountMap.get(accountId) : null;

      return {
        ...importRecord,
        ...log,
        accountId,
        accountLabel:
          log.accountLabel ??
          account?.nickname ??
          account?.displayLabel ??
          importRecord?.accountLabel ??
          (accountId ? 'Conta removida' : 'Conta não identificada'),
        accountExists: Boolean(account),
        importAvailable: Boolean(importRecord),
      };
    });

    for (const importRecord of this.#imports) {
      if (loggedImportIds.has(importRecord.id)) {
        continue;
      }

      const account = accountMap.get(importRecord.accountId);
      entries.push({
        ...importRecord,
        id: `import-${importRecord.id}`,
        status: 'success',
        createdAt: importRecord.importedAt,
        accountLabel:
          account?.nickname ??
          account?.displayLabel ??
          importRecord.accountLabel ??
          'Conta removida',
        accountExists: Boolean(account),
        importAvailable: true,
        warningCount: 0,
      });
    }

    return entries.sort((first, second) =>
      String(second.createdAt).localeCompare(String(first.createdAt)),
    );
  }

  #handleAccountAction = async (action, accountId) => {
    const account = this.#accountById(accountId);

    if (action === 'new') {
      this.#accountDialog.open();
      return;
    }

    if (action === 'select') {
      this.#selectedAccountId = accountId;
      this.#persistSelectedAccount(accountId);
      this.#activateLedger({ resetFilters: true });
      this.#tabs.setActive('transactions');
      return;
    }

    if (action === 'import') {
      this.#preferredAccountId = accountId;
      this.#elements.input.click();
      return;
    }

    if (action === 'imports') {
      this.#tabs.setActive('imports');
      this.#importsPanel.setAccountFilter(accountId);
      return;
    }

    if (!account) {
      return;
    }

    if (action === 'edit') {
      const snapshots = this.#snapshots
        .filter((snapshot) => snapshot.accountId === accountId)
        .sort((first, second) => second.date.localeCompare(first.date));
      this.#accountDialog.open({ account, latestSnapshot: snapshots[0] ?? null });
      return;
    }

    if (action === 'snapshot') {
      const snapshots = this.#snapshots
        .filter((snapshot) => snapshot.accountId === accountId)
        .sort((first, second) => second.date.localeCompare(first.date));
      this.#accountDialog.open({
        account,
        latestSnapshot: snapshots[0] ?? null,
        mode: 'snapshot',
      });
      return;
    }

    if (action === 'delete') {
      const importCount = this.#imports.filter((record) => record.accountId === accountId).length;
      this.#confirmDialog.open({
        title: 'Excluir conta?',
        message: `A conta "${account.nickname || account.displayLabel}" e ${formatInteger(
          importCount,
        )} importação(ões) serão removidas, junto com seus saldos. Esta ação não pode ser desfeita.`,
        confirmLabel: 'Excluir conta',
        onConfirm: async () => {
          await this.#ledgerRepository.deleteAccount(accountId);
          await this.#loadLedger();
          this.#selectedAccountId = this.#defaultAccountSelection();
          this.#persistSelectedAccount(this.#selectedAccountId);
          this.#renderAccounts();
          this.#syncAccountSelector();
          this.#activateLedger({ resetFilters: true });
          this.#snackbar.show('Conta excluída.');
        },
      });
    }
  };

  #handleAccountSave = async ({ accountId, values, balance, balanceDate }) => {
    try {
      let account = accountId ? this.#accountById(accountId) : null;

      if (account) {
        account = account.withChanges(values);
        await this.#ledgerRepository.saveAccount(account.toJSON());
      } else {
        account = new Account(values);
        await this.#ledgerRepository.saveAccount(account.toJSON());
      }

      if (balance !== null && balanceDate) {
        await this.#ledgerRepository.saveSnapshot(
          new BalanceSnapshot({
            accountId: account.id,
            date: balanceDate,
            amount: balance,
            source: 'manual',
          }).toJSON(),
        );
      }

      await this.#loadLedger();
      this.#selectedAccountId = account.id;
      this.#persistSelectedAccount(account.id);
      this.#renderAccounts();
      this.#syncAccountSelector();
      this.#activateLedger({ resetFilters: false, preserveTab: true });
      this.#snackbar.show('Conta atualizada.');
    } catch (error) {
      console.error(error);
      this.#showAlert('Não foi possível salvar a conta.');
    }
  };

  #handleImportLogAction = (action, entry) => {
    const importId = entry.importId ?? entry.id?.replace(/^import-/, '') ?? null;
    const record = importId ? this.#imports.find((candidate) => candidate.id === importId) : null;

    if (action === 'download' && record) {
      downloadStoredImport(record);
      return;
    }

    if (action === 'delete' && importId) {
      this.#handleImportAction('delete', importId);
      return;
    }

    if (
      (action === 'transactions' || action === 'account') &&
      entry.accountId &&
      this.#accountById(entry.accountId)
    ) {
      this.#selectedAccountId = entry.accountId;
      this.#persistSelectedAccount(entry.accountId);
      this.#activateLedger({ resetFilters: false, preserveTab: true });
      this.#tabs.setActive(action === 'transactions' ? 'transactions' : 'accounts');
    }
  };

  #handleImportAction = (action, importId) => {
    const record = this.#imports.find((candidate) => candidate.id === importId);

    if (!record) {
      return;
    }

    if (action === 'download') {
      downloadStoredImport(record);
      return;
    }

    if (action === 'delete') {
      this.#confirmDialog.open({
        title: 'Excluir importação?',
        message: `"${record.fileName}" será removida do histórico junto com ${
          record.transactionCount
        } transação(ões) exclusivas dela. Transações compartilhadas com outra importação permanecem.`,
        confirmLabel: 'Excluir importação',
        onConfirm: async () => {
          await this.#ledgerRepository.deleteImport(importId);
          await this.#loadLedger();
          this.#selectedAccountId = this.#defaultAccountSelection();
          this.#persistSelectedAccount(this.#selectedAccountId);
          this.#renderAccounts();
          this.#syncAccountSelector();
          this.#activateLedger({ resetFilters: true, preserveTab: true });
          this.#snackbar.show('Importação excluída.');
        },
      });
    }
  };

  #handlePeriodChange = (period) => {
    if (!this.#dashboard) {
      return;
    }

    this.#rebuild(period, { resetFilters: false });
    this.#announce(`Período atualizado para ${period.label}.`);
  };

  /**
   * @param {{ from: string, to: string, label: string, compare: boolean }} period
   * @param {{ resetFilters: boolean, preserveSelection?: boolean }} options
   */
  #rebuild(period, { resetFilters, preserveSelection = false }) {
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
    dashboard.balanceEvolution = this.#buildBalanceEvolution(period);
    this.#elements.accountInfo.textContent = this.#account.displayLabel;
    const showBalance = this.#selectedAccountId !== 'all';
    this.#transactionsPanel.setData({
      transactions: dashboard.transactions,
      currency: dashboard.currency,
      preserveFilters: !resetFilters,
      preserveSelection,
      balances: this.#runningBalances(this.#rawTransactions),
      showBalance,
      showAccount: this.#selectedAccountId === 'all' && this.#accounts.length > 1,
    });
    this.#comparisonPanel.setData({ comparison: dashboard.comparison });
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

  /**
   * @param {{ from: string, to: string }} period
   * @returns {{ labels: string[], balances: number[], granularity: 'day'|'month' }}
   */
  #buildBalanceEvolution(period) {
    if (this.#selectedAccountId !== 'all') {
      return buildBalanceSeries({
        snapshots: this.#snapshots.filter(
          (snapshot) => snapshot.accountId === this.#selectedAccountId,
        ),
        transactions: this.#rawTransactions,
        period,
      });
    }

    if (this.#accounts.length === 0) {
      return buildBalanceSeries({
        snapshots: [],
        transactions: this.#rawTransactions,
        period,
      });
    }

    return combineBalanceSeries(
      this.#accounts.map((account) =>
        buildBalanceSeries({
          snapshots: this.#snapshots.filter((snapshot) => snapshot.accountId === account.id),
          transactions: this.#buildTimeline(account.id),
          period,
        }),
      ),
    );
  }

  #handleComparisonAction = (categoryId) => {
    if (!categoryId) {
      return;
    }

    this.#tabs.setActive('transactions');
    this.#transactionsPanel.setCategoryFilter(categoryId);
  };

  #handleChartAction = (action) => {
    if (!action) {
      return;
    }

    if (action.type === 'category' && action.categoryId && action.categoryId !== 'other') {
      this.#handleComparisonAction(action.categoryId);
      return;
    }

    if (action.type === 'month' && /^\d{4}-\d{2}$/.test(action.month ?? '')) {
      const from = `${action.month}-01`;
      const to = endOfMonth(from);
      this.#periodSelector.setRange({ from, to });
    }
  };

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

  #handleBulkToggleExcluded = (transactions, { include }) => {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return;
    }

    const count = transactions.length;
    const message = include
      ? `${count} ${count === 1 ? 'transação incluída' : 'transações incluídas'} no resumo.`
      : `${count} ${count === 1 ? 'transação fora do resumo' : 'transações fora do resumo'}.`;

    this.#applyOverrideBatch({
      transactions,
      patchFor: () => ({ excluded: !include }),
      message,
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
      const current = nextOverrides[transaction.scopedKey] ?? {};
      const patch = patchFor(transaction, current);
      nextOverrides[transaction.scopedKey] = { ...current, ...patch };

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
    this.#rebuild(this.#periodSelector.getPeriod(), {
      resetFilters: false,
      preserveSelection: true,
    });
    this.#announce(message);
    this.#snackbar.show(message, {
      actionLabel: 'Desfazer',
      onAction: () => {
        this.#preferencesRepository.setOverrides(previousOverrides);
        this.#preferencesRepository.setMerchantMemory(previousMemory);
        this.#reclassify();
        this.#rebuild(this.#periodSelector.getPeriod(), {
          resetFilters: false,
          preserveSelection: true,
        });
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
    const previousOverride =
      this.#preferencesRepository.getOverrides()[transaction.scopedKey] ?? null;
    const previousMemory = this.#preferencesRepository.getMerchantMemory();
    this.#preferencesRepository.saveOverride(transaction.scopedKey, {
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
            this.#preferencesRepository.saveOverride(transaction.scopedKey, previousOverride);
          } else {
            this.#preferencesRepository.deleteOverride(transaction.scopedKey);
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
    if (this.#mode === 'demo') {
      return;
    }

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
      this.#ledgerRepository.clear(),
      Promise.resolve(this.#preferencesRepository.clear()),
    ]);

    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') {
        console.error('Falha ao apagar dados locais.', outcome.reason);
      }
    }

    this.#account = null;
    this.#accounts = [];
    this.#imports = [];
    this.#importLogs = [];
    this.#importTransactions = [];
    this.#snapshots = [];
    this.#selectedAccountId = 'all';
    this.#rawTransactions = [];
    this.#classifiedTransactions = [];
    this.#dashboard = null;
    this.#activeFileName = '';
    this.#pendingFileName = '';
    this.#pendingResult = null;
    this.#pendingDuplicateImport = null;
    this.#persistSelectedAccount('all');
    this.#fileInput.reset();
    this.#periodSelector.clear();
    this.#clearAlert();
    this.#dashboardPresenter.reset();
    this.#accountsPanel.setData({ accounts: [], selectedAccountId: 'all' });
    this.#importsPanel.setData({ entries: [], accounts: [] });
    this.#syncAccountSelector();
    this.#elements.results.hidden = true;
    this.#elements.tip.hidden = false;
    this.#tabs.setActive('overview');
    this.#closeClearDialog();
    this.#announce('Dados locais apagados.');
    this.#snackbar.show('Dados locais apagados.');
  };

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
    this.#comparisonPanel.destroy();
    this.#importsPanel.destroy();
    this.#accountsPanel.destroy();
    this.#transactionDialog.destroy();
    this.#importReview.destroy();
    this.#importBatch.destroy();
    this.#accountDialog.destroy();
    this.#confirmDialog.destroy();
    this.#snackbar.destroy();
    this.#elements.demoButton.removeEventListener('click', this.#handleDemo);
    this.#elements.demoImport.removeEventListener('click', this.#handleDemoImport);
    this.#elements.demoExit.removeEventListener('click', this.#handleDemoExit);
    this.#elements.overviewSeeInsights.removeEventListener(
      'click',
      this.#handleOverviewSeeInsights,
    );
    this.#elements.accountSelect.removeEventListener('change', this.#handleAccountSelect);
    this.#elements.manageAccounts.removeEventListener('click', this.#handleManageAccounts);
    this.#elements.clearData.removeEventListener('click', this.#openClearDialog);
    this.#elements.clearDataCancel.removeEventListener('click', this.#closeClearDialog);
    this.#elements.clearDataConfirm.removeEventListener('click', this.#handleClearConfirm);
    this.#elements.clearDataDialog.removeEventListener('click', this.#handleClearDialogBackdrop);
    this.#dashboardPresenter.destroy();
    this.#chartBuilder.destroyAll();
  }
}

/**
 * @returns {string}
 */
function readSelectedAccount() {
  try {
    return localStorage.getItem(SELECTED_ACCOUNT_KEY) || 'all';
  } catch {
    return 'all';
  }
}

/**
 * @param {string} accountId
 */
function writeSelectedAccount(accountId) {
  try {
    localStorage.setItem(SELECTED_ACCOUNT_KEY, accountId);
  } catch {
    // Preferencia local indisponivel; mantem apenas em memoria.
  }
}

/**
 * @param {string|ArrayBuffer|Blob|null} content
 * @returns {Blob|null}
 */
function toStorableContent(content) {
  if (!content) {
    return null;
  }

  if (typeof Blob !== 'undefined' && content instanceof Blob) {
    return content;
  }

  if (typeof Blob !== 'undefined') {
    return new Blob([content], { type: 'application/x-ofx' });
  }

  return null;
}

/**
 * @param {Object} record
 */
function downloadStoredImport(record) {
  if (!record.rawFileBlob || typeof URL?.createObjectURL !== 'function') {
    return;
  }

  const blob =
    record.rawFileBlob instanceof Blob
      ? record.rawFileBlob
      : new Blob([record.rawFileBlob], { type: 'application/x-ofx' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = record.fileName || 'extrato.ofx';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * @param {number} milliseconds
 * @returns {Promise<void>}
 */
function delay(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
