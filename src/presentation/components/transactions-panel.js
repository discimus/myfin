import {
  CATEGORIES,
  CATEGORY_KIND,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getCategoryLabel,
  isCategoryCompatible,
} from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency } from '../../core/utils/number.js';
import { createOption } from '../dom.js';
import { filterTransactions, buildSearchIndex } from '../utils/transaction-filter.js';
import { openMenu } from './menu.js';

const TYPE_LABELS = {
  all: 'Todos',
  income: 'Receitas',
  expense: 'Despesas',
  investment: 'Investimentos',
  transfer: 'Transferências',
  refund: 'Estornos',
};

const PAGE_SIZE_KEY = 'myfin:transactions-page-size';
const PAGE_SIZES = [10, 20, 50];
const DEFAULT_PAGE_SIZE = 20;
const LIST_MEDIA_QUERY = '(max-width: 900px)';

const INVESTMENT_CATEGORIES = CATEGORIES.filter(
  (category) => category.kind === CATEGORY_KIND.investment,
);
const OTHER_CATEGORIES = ['refund', 'transfer']
  .map((categoryId) => CATEGORIES.find((category) => category.id === categoryId))
  .filter(Boolean);

const ICONS = {
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  chevronLeft: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  chevronRight: 'M8.59 16.59 10 18l6-6-6-6-1.41 1.41L13.17 12z',
  searchOff:
    'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V8h2V6h1v2h2v2z',
  income: 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
  expense: 'M16 18l2.29-2.29-4.88-4.88-4 4L2 7.41 3.41 6l6 6 4-4 6.3 6.29L22 12v6z',
  investment:
    'M19.83 7.5l-2.27-2.27c-.38-.38-.9-.59-1.41-.59H7.85c-.51 0-1.03.21-1.41.59L4.17 7.5C3.44 8.23 3 9.21 3 10.25V18c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-7.75c0-1.04-.44-2.02-1.17-2.75zM12 18c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  transfer: 'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
  refund:
    'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
};

/**
 * Listagem responsiva: tabela no desktop, lista agrupada no mobile.
 * Estado de filtros, ordenação, paginação, seleção e menus fica aqui;
 * as alterações de domínio continuam na view principal.
 */
export class TransactionsPanel {
  #elements;
  #transactions = [];
  #filtered = [];
  #visible = [];
  #byKey = new Map();
  #searchIndex = new WeakMap();
  #searchTimer = null;
  #currency = 'BRL';
  #filters = {
    query: '',
    category: 'all',
    type: 'all',
    sort: 'date-desc',
  };
  #onSelect;
  #onExport;
  #onCategoryChange;
  #onToggleExcluded;
  #onBulkCategory;
  #onBulkToggleExcluded;
  #page = 1;
  #pageSize = readPageSize();
  #selected = new Set();
  #layout = 'table';
  #mediaQuery = null;
  #balances = new Map();
  #showBalance = false;
  #showAccount = false;
  #selectionPersistent = false;

  /**
   * @param {{
   *   elements: {
   *     search: HTMLInputElement,
   *     category: HTMLSelectElement,
   *     type: HTMLSelectElement,
   *     sort: HTMLSelectElement,
   *     clear: HTMLButtonElement,
   *     chips: HTMLElement,
   *     count: HTMLElement,
   *     total: HTMLElement,
   *     exportButton: HTMLButtonElement,
   *     list: HTMLElement,
   *     tableHint: HTMLElement,
   *     paginationTop: HTMLElement,
   *     paginationBottom: HTMLElement,
   *     bulkBar: HTMLElement,
   *     bulkCount: HTMLElement,
   *     bulkTotal: HTMLElement,
   *     bulkCategory: HTMLButtonElement,
   *     bulkExclude: HTMLButtonElement,
   *     bulkExport: HTMLButtonElement,
   *     bulkSelectAll: HTMLButtonElement,
   *     bulkClear: HTMLButtonElement
   *   },
   *   onSelect: (transaction: import('../../core/domain/transaction.js').Transaction) => void,
   *   onExport: (transactions: import('../../core/domain/transaction.js').Transaction[]) => void,
   *   onCategoryChange?: (
   *     transaction: import('../../core/domain/transaction.js').Transaction,
   *     categoryId: string|null
   *   ) => void,
   *   onToggleExcluded?: (
   *     transaction: import('../../core/domain/transaction.js').Transaction
   *   ) => void,
   *   onBulkCategory?: (
   *     transactions: import('../../core/domain/transaction.js').Transaction[],
   *     categoryId: string|null
   *   ) => void,
   *   onBulkToggleExcluded?: (
   *     transactions: import('../../core/domain/transaction.js').Transaction[],
   *     options: { include: boolean }
   *   ) => void
   * }} options
   */
  constructor({
    elements,
    onSelect,
    onExport,
    onCategoryChange,
    onToggleExcluded,
    onBulkCategory,
    onBulkToggleExcluded,
  }) {
    this.#elements = elements;
    this.#onSelect = onSelect;
    this.#onExport = onExport;
    this.#onCategoryChange = onCategoryChange;
    this.#onToggleExcluded = onToggleExcluded;
    this.#onBulkCategory = onBulkCategory;
    this.#onBulkToggleExcluded = onBulkToggleExcluded;

    if (typeof window.matchMedia === 'function') {
      this.#mediaQuery = window.matchMedia(LIST_MEDIA_QUERY);
      this.#layout = this.#mediaQuery.matches ? 'list' : 'table';
      this.#mediaQuery.addEventListener('change', this.#handleLayoutChange);
    }

    this.#elements.search.addEventListener('input', this.#handleSearch);
    this.#elements.category.addEventListener('change', this.#handleCategoryChange);
    this.#elements.type.addEventListener('change', this.#handleTypeChange);
    this.#elements.sort.addEventListener('change', this.#handleSortChange);
    this.#elements.clear.addEventListener('click', this.resetFilters);
    this.#elements.exportButton.addEventListener('click', this.#handleExport);
    this.#elements.chips.addEventListener('click', this.#handleChipClick);
    this.#elements.list.addEventListener('click', this.#handleListClick);
    this.#elements.list.addEventListener('change', this.#handleListChange);
    this.#elements.paginationTop.addEventListener('click', this.#handlePaginationClick);
    this.#elements.paginationBottom.addEventListener('click', this.#handlePaginationClick);
    this.#elements.paginationTop.addEventListener('change', this.#handlePaginationChange);
    this.#elements.paginationBottom.addEventListener('change', this.#handlePaginationChange);
    this.#elements.bulkCategory.addEventListener('click', this.#handleBulkCategory);
    this.#elements.bulkExclude.addEventListener('click', this.#handleBulkToggleExcluded);
    this.#elements.bulkExport.addEventListener('click', this.#handleBulkExport);
    this.#elements.bulkSelectAll.addEventListener('click', this.#handleBulkSelectAll);
    this.#elements.bulkClear.addEventListener('click', this.#handleBulkClear);
    window.addEventListener('resize', this.#updateTableHint);
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   currency?: string,
   *   preserveFilters?: boolean,
   *   preserveSelection?: boolean,
   *   balances?: Map<string, number>,
   *   showBalance?: boolean,
   *   showAccount?: boolean
   * }} input
   */
  setData({
    transactions,
    currency = 'BRL',
    preserveFilters = false,
    preserveSelection = false,
    balances = new Map(),
    showBalance = false,
    showAccount = false,
  }) {
    this.#clearSearchTimer();
    this.#selectionPersistent = Boolean(preserveSelection);
    this.#transactions = Array.isArray(transactions) ? transactions : [];
    this.#byKey = new Map(
      this.#transactions.map((transaction) => [transaction.scopedKey, transaction]),
    );
    this.#searchIndex = buildSearchIndex(this.#transactions);
    this.#currency = currency;
    this.#balances = balances instanceof Map ? balances : new Map(Object.entries(balances ?? {}));
    this.#showBalance = Boolean(showBalance);
    this.#showAccount = Boolean(showAccount);

    if (!preserveFilters) {
      this.resetFilters({ render: false });
    }

    if (!preserveSelection) {
      const filteredKeys = new Set(
        this.getFilteredTransactions().map((transaction) => transaction.scopedKey),
      );
      this.#selected = new Set([...this.#selected].filter((key) => filteredKeys.has(key)));
    }

    this.#renderCategoryOptions();
    this.render();
  }

  render() {
    const filtered = this.getFilteredTransactions();
    const totalPages = Math.max(1, Math.ceil(filtered.length / this.#pageSize));
    this.#page = Math.min(Math.max(this.#page, 1), totalPages);
    const start = (this.#page - 1) * this.#pageSize;
    const visible = filtered.slice(start, start + this.#pageSize);

    this.#filtered = filtered;
    this.#visible = visible;

    this.#elements.count.textContent = this.#buildCountLabel(filtered.length);
    this.#elements.total.textContent = this.#buildTotalLabel(filtered);
    this.#elements.total.title = 'Soma das transações consideradas no resumo';
    this.#elements.exportButton.disabled = filtered.length === 0;

    this.#renderPagination(this.#elements.paginationTop, {
      total: filtered.length,
      totalPages,
      start,
      end: start + visible.length,
      live: true,
    });
    this.#renderPagination(this.#elements.paginationBottom, {
      total: filtered.length,
      totalPages,
      start,
      end: start + visible.length,
      live: false,
    });

    this.#renderChips();
    this.#renderList(visible);
    this.#updateSelectionUI();
    window.requestAnimationFrame(this.#updateTableHint);
  }

  getFilteredTransactions() {
    return filterTransactions(this.#transactions, this.#filters, this.#searchIndex);
  }

  /**
   * @param {string|null} categoryId
   */
  setCategoryFilter(categoryId) {
    this.#filters.category = categoryId ?? 'all';
    this.#elements.category.value = this.#filters.category;

    if (!this.#elements.category.value) {
      this.#filters.category = 'all';
      this.#elements.category.value = 'all';
    }

    this.#clearSelection();
    this.#page = 1;
    this.render();
  }

  resetFilters = ({ render = true } = {}) => {
    this.#clearSearchTimer();
    this.#filters = {
      query: '',
      category: 'all',
      type: 'all',
      sort: 'date-desc',
    };
    this.#page = 1;
    this.#elements.search.value = '';
    this.#elements.category.value = 'all';
    this.#elements.type.value = 'all';
    this.#elements.sort.value = 'date-desc';
    this.#clearSelection();

    if (render) {
      this.render();
    }
  };

  #handleSearch = (event) => {
    this.#filters.query = event.currentTarget.value;
    this.#page = 1;
    this.#clearSelection();

    this.#clearSearchTimer();
    this.#searchTimer = setTimeout(() => {
      this.#searchTimer = null;
      this.render();
    }, 120);
  };

  #clearSearchTimer() {
    if (this.#searchTimer) {
      clearTimeout(this.#searchTimer);
      this.#searchTimer = null;
    }
  }

  #handleCategoryChange = (event) => {
    this.#clearSearchTimer();
    this.#filters.category = event.currentTarget.value;
    this.#page = 1;
    this.#clearSelection();
    this.render();
  };

  #handleTypeChange = (event) => {
    this.#clearSearchTimer();
    this.#filters.type = event.currentTarget.value;
    this.#page = 1;
    this.#clearSelection();
    this.render();
  };

  #handleSortChange = (event) => {
    this.#clearSearchTimer();
    this.#setSort(event.currentTarget.value);
  };

  #handleSortHeaderClick = (event) => {
    const button = event.target.closest('[data-sort-field]');

    if (!button) {
      return;
    }

    const field = button.dataset.sortField;
    const [currentField, currentDirection] = this.#filters.sort.split('-');
    const nextDirection =
      currentField === field
        ? currentDirection === 'asc'
          ? 'desc'
          : 'asc'
        : field === 'date' || field === 'amount'
          ? 'desc'
          : 'asc';

    this.#setSort(`${field}-${nextDirection}`);

    window.requestAnimationFrame(() => {
      this.#elements.list
        .querySelector(`[data-sort-field="${field}"]`)
        ?.focus({ preventScroll: true });
    });
  };

  #setSort(sort) {
    this.#filters.sort = sort;
    this.#elements.sort.value = sort;
    this.#page = 1;
    this.render();
  }

  #handleLayoutChange = (event) => {
    this.#layout = event.matches ? 'list' : 'table';
    this.render();
  };

  #handlePaginationClick = (event) => {
    const button = event.target.closest('[data-page-action]');

    if (!button || button.disabled) {
      return;
    }

    if (button.dataset.pageAction === 'prev') {
      this.#handlePreviousPage();
    } else {
      this.#handleNextPage();
    }
  };

  #handlePaginationChange = (event) => {
    const select = event.target.closest('[data-page-size]');

    if (!select) {
      return;
    }

    const size = Number(select.value);

    if (!PAGE_SIZES.includes(size)) {
      return;
    }

    this.#pageSize = size;
    writePageSize(size);
    this.#page = 1;
    this.render();
    this.#afterPageChange();
  };

  #handlePreviousPage = () => {
    if (this.#page > 1) {
      this.#page -= 1;
      this.render();
      this.#afterPageChange();
    }
  };

  #handleNextPage = () => {
    const totalPages = Math.max(
      1,
      Math.ceil(this.getFilteredTransactions().length / this.#pageSize),
    );

    if (this.#page < totalPages) {
      this.#page += 1;
      this.render();
      this.#afterPageChange();
    }
  };

  /**
   * Sem rolagem interna, a página inteira rola. Ao trocar de página, posiciona
   * o topo da listagem (range, controles e primeira linha) abaixo das barras
   * sticky, sem depender de scrollIntoView/smooth scroll.
   */
  #afterPageChange() {
    window.requestAnimationFrame(() => {
      const target = this.#elements.paginationTop.hidden
        ? this.#elements.list
        : this.#elements.paginationTop;
      const styles = getComputedStyle(document.documentElement);
      const appBarHeight = Number.parseFloat(styles.getPropertyValue('--md-app-bar-height')) || 0;
      const tabs = document.querySelector('#results-tabs');
      const tabsHeight = tabs ? tabs.getBoundingClientRect().height : 48;
      const bulkHeight = this.#elements.bulkBar.hidden
        ? 0
        : this.#elements.bulkBar.getBoundingClientRect().height;
      const offset = appBarHeight + tabsHeight + bulkHeight + 8;
      const top = target.getBoundingClientRect().top + window.scrollY - offset;

      window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      this.#elements.list.focus({ preventScroll: true });
    });
  }

  #renderPagination(container, { total, totalPages, start, end, live }) {
    container.hidden = total === 0;

    if (total === 0) {
      container.replaceChildren();
      return;
    }

    const range = document.createElement('span');
    range.className = 'table-pagination__range';
    range.textContent = `${start + 1}–${end} de ${total}`;

    const controls = document.createElement('div');
    controls.className = 'table-pagination__controls';

    const previous = this.#createPaginationButton(
      'prev',
      'Página anterior',
      this.#page <= 1,
      ICONS.chevronLeft,
    );
    const info = document.createElement('span');
    info.className = 'table-pagination__info';
    info.dataset.pageInfo = '';
    info.textContent = `Página ${this.#page} de ${totalPages}`;

    if (live) {
      info.setAttribute('aria-live', 'polite');
    }

    const next = this.#createPaginationButton(
      'next',
      'Próxima página',
      this.#page >= totalPages,
      ICONS.chevronRight,
    );
    controls.append(previous, info, next);

    const sizeLabel = document.createElement('label');
    sizeLabel.className = 'table-pagination__size';
    const sizeText = document.createElement('span');
    sizeText.textContent = 'Itens por página';
    const sizeSelect = document.createElement('select');
    sizeSelect.className = 'md-select table-pagination__select';
    sizeSelect.dataset.pageSize = '';

    for (const size of PAGE_SIZES) {
      sizeSelect.append(createOption(String(size), String(size)));
    }

    sizeSelect.value = String(this.#pageSize);
    sizeLabel.append(sizeText, sizeSelect);

    container.replaceChildren(range, controls, sizeLabel);
  }

  #createPaginationButton(action, label, disabled, path) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-icon-button table-pagination__button';
    button.dataset.pageAction = action;
    button.disabled = disabled;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.append(createSvg(path));
    return button;
  }

  #handleExport = () => {
    this.#onExport(this.getFilteredTransactions());
  };

  #handleChipClick = (event) => {
    const button = event.target.closest('[data-clear-filter]');

    if (!button) {
      return;
    }

    const filter = button.dataset.clearFilter;

    this.#clearSearchTimer();
    this.#clearSelection();

    if (filter === 'query') {
      this.#filters.query = '';
      this.#elements.search.value = '';
    } else if (filter === 'category') {
      this.#filters.category = 'all';
      this.#elements.category.value = 'all';
    } else if (filter === 'type') {
      this.#filters.type = 'all';
      this.#elements.type.value = 'all';
    }

    this.#page = 1;
    this.render();
  };

  #handleListClick = (event) => {
    if (event.target.closest('[data-sort-field]')) {
      this.#handleSortHeaderClick(event);
      return;
    }

    if (event.target.closest('[data-empty-clear]')) {
      this.resetFilters();
      return;
    }

    const categoryButton = event.target.closest('[data-category-key]');

    if (categoryButton) {
      const transaction = this.#byKey.get(categoryButton.closest('[data-key]')?.dataset.key);

      if (transaction) {
        this.#openCategoryMenu(transaction, categoryButton);
      }

      return;
    }

    const actionsButton = event.target.closest('[data-actions-key]');

    if (actionsButton) {
      const transaction = this.#byKey.get(actionsButton.closest('[data-key]')?.dataset.key);

      if (transaction) {
        this.#openRowMenu(transaction, actionsButton);
      }

      return;
    }

    const openButton = event.target.closest('[data-open-key]');

    if (openButton) {
      const transaction = this.#byKey.get(openButton.closest('[data-key]')?.dataset.key);

      if (transaction) {
        this.#onSelect(transaction);
      }

      return;
    }

    if (event.target.closest('button, input, label, a, select')) {
      return;
    }

    const row = event.target.closest('[data-key]');
    const transaction = row ? this.#byKey.get(row.dataset.key) : null;

    if (transaction) {
      this.#onSelect(transaction);
    }
  };

  #handleListChange = (event) => {
    if (event.target.matches('[data-select-page]')) {
      const keys = this.#visible.map((transaction) => transaction.scopedKey);

      if (event.target.checked) {
        for (const key of keys) {
          this.#selected.add(key);
        }
      } else {
        for (const key of keys) {
          this.#selected.delete(key);
        }
      }

      this.#updateSelectionUI();
      return;
    }

    const checkbox = event.target.closest('[data-select-key]');

    if (!checkbox) {
      return;
    }

    if (checkbox.checked) {
      this.#selected.add(checkbox.dataset.selectKey);
    } else {
      this.#selected.delete(checkbox.dataset.selectKey);
    }

    this.#updateSelectionUI();
  };

  #updateSelectionUI() {
    const visibleKeys = new Set(this.#visible.map((transaction) => transaction.scopedKey));

    for (const row of this.#elements.list.querySelectorAll('[data-key]')) {
      const selected = this.#selected.has(row.dataset.key);
      row.classList.toggle('is-selected', selected);
      row.setAttribute('aria-selected', String(selected));
    }

    for (const checkbox of this.#elements.list.querySelectorAll('[data-select-key]')) {
      checkbox.checked = this.#selected.has(checkbox.dataset.selectKey);
    }

    const selectedOnPage = this.#visible.filter((transaction) =>
      this.#selected.has(transaction.scopedKey),
    ).length;

    for (const checkbox of this.#elements.list.querySelectorAll('[data-select-page]')) {
      checkbox.checked = this.#visible.length > 0 && selectedOnPage === this.#visible.length;
      checkbox.indeterminate = selectedOnPage > 0 && selectedOnPage < this.#visible.length;
    }

    this.#renderBulkBar();

    if (visibleKeys.size === 0 && !this.#selectionPersistent) {
      this.#selected.clear();
    }
  }

  #renderBulkBar() {
    const selected = this.#selectedTransactions();
    const count = selected.length;

    this.#elements.bulkBar.hidden = count === 0;

    if (count === 0) {
      return;
    }

    this.#elements.bulkCount.textContent = `${count} ${
      count === 1 ? 'selecionada' : 'selecionadas'
    }`;

    const filteredKeys = new Set(this.#filtered.map((transaction) => transaction.scopedKey));
    const hidden = selected.filter(
      (transaction) => !filteredKeys.has(transaction.scopedKey),
    ).length;

    if (hidden > 0) {
      this.#elements.bulkCount.textContent += ` · ${hidden} ${
        hidden === 1 ? 'oculta' : 'ocultas'
      } pelo filtro`;
    }

    const summaryTransactions = selected.filter((transaction) => !transaction.excluded);
    const total = summaryTransactions.reduce((sum, transaction) => sum + transaction.amount, 0);
    const totalLabel = `Total no resumo: ${formatCurrency(total, this.#currency)}`;
    const title =
      summaryTransactions.length === 0
        ? 'Nenhuma das transações selecionadas entra no resumo.'
        : `Soma de ${summaryTransactions.length} de ${count} transações selecionadas que entram no resumo.`;

    this.#elements.bulkTotal.textContent = totalLabel;
    this.#elements.bulkTotal.title = title;
    this.#elements.bulkTotal.setAttribute('aria-label', `${totalLabel}. ${title}`);

    const allSelected = count >= this.#filtered.length && this.#filtered.length > 0;
    this.#elements.bulkSelectAll.hidden = allSelected || this.#filtered.length === 0;
    this.#elements.bulkSelectAll.textContent = `Selecionar todos os ${this.#filtered.length} filtrados`;
    this.#elements.bulkExport.disabled = count === 0;
    this.#updateBulkExcludeAction(selected);
  }

  /**
   * O botão alterna entre excluir e incluir conforme o estado das transações
   * elegíveis. Transferências já ficam fora do resumo por regra do domínio.
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} selected
   */
  #updateBulkExcludeAction(selected) {
    const button = this.#elements.bulkExclude;
    const eligible = selected.filter((transaction) => !isInternalTransfer(transaction));

    if (eligible.length === 0) {
      button.disabled = true;
      button.textContent = 'Fora do resumo';
      button.setAttribute('aria-label', 'Transferências internas já ficam fora do resumo');
      return;
    }

    const include = eligible.every((transaction) => transaction.excluded);
    const label = include ? 'Incluir no resumo' : 'Fora do resumo';
    const action = include ? 'Incluir' : 'Excluir';
    const noun = eligible.length === 1 ? 'transação' : 'transações';

    button.disabled = false;
    button.textContent = label;
    button.setAttribute(
      'aria-label',
      include
        ? `${action} ${eligible.length} ${noun} no resumo`
        : `${action} ${eligible.length} ${noun} do resumo`,
    );
  }

  #selectedTransactions() {
    return [...this.#selected].map((key) => this.#byKey.get(key)).filter(Boolean);
  }

  #clearSelection() {
    this.#selected.clear();

    if (this.#elements.list.childElementCount > 0) {
      this.#updateSelectionUI();
    } else {
      this.#renderBulkBar();
    }
  }

  #handleBulkCategory = () => {
    const selected = this.#selectedTransactions();

    if (selected.length === 0) {
      return;
    }

    openMenu({
      anchor: this.#elements.bulkCategory,
      label: 'Categorizar transações selecionadas',
      items: this.#bulkCategoryMenuItems(selected),
      onSelect: (value) => {
        this.#onBulkCategory?.(selected, value === '__none__' ? null : value);
      },
    });
  };

  #handleBulkToggleExcluded = () => {
    const selected = this.#selectedTransactions();
    const eligible = selected.filter((transaction) => !isInternalTransfer(transaction));

    if (eligible.length === 0) {
      return;
    }

    const include = eligible.every((transaction) => transaction.excluded);
    const nextExcluded = !include;
    const changed = eligible.filter((transaction) => transaction.excluded !== nextExcluded);

    if (changed.length > 0) {
      this.#onBulkToggleExcluded?.(changed, { include });
    }
  };

  #handleBulkExport = () => {
    const selected = this.#selectedTransactions();

    if (selected.length > 0) {
      this.#onExport(selected);
    }
  };

  #handleBulkSelectAll = () => {
    for (const transaction of this.#filtered) {
      this.#selected.add(transaction.scopedKey);
    }

    this.#updateSelectionUI();
  };

  #handleBulkClear = () => {
    this.#clearSelection();
  };

  #openCategoryMenu(transaction, anchor) {
    openMenu({
      anchor,
      label: `Categoria de ${transaction.description}`,
      items: this.#categoryMenuItems(transaction),
      onSelect: (value) => {
        if (value === '__details__') {
          this.#onSelect(transaction);
          return;
        }

        this.#onCategoryChange?.(transaction, value === '__none__' ? null : value);
        this.#focusRowControl(transaction.scopedKey, '[data-category-key]');
      },
    });
  }

  #focusRowControl(key, selector) {
    window.requestAnimationFrame(() => {
      const row = [...this.#elements.list.querySelectorAll('[data-key]')].find(
        (element) => element.dataset.key === key,
      );
      const target = row?.querySelector(selector) ?? this.#elements.list;
      target?.focus({ preventScroll: true });
    });
  }

  #openRowMenu(transaction, anchor) {
    const items = [{ label: 'Editar detalhes…', value: 'details' }];

    if (!isInternalTransfer(transaction)) {
      items.push({
        label: transaction.excluded ? 'Incluir no resumo' : 'Fora do resumo',
        value: 'toggle-excluded',
      });
    }

    openMenu({
      anchor,
      label: `Ações para ${transaction.description}`,
      items,
      onSelect: (value) => {
        if (value === 'details') {
          this.#onSelect(transaction);
        } else {
          this.#onToggleExcluded?.(transaction);
          this.#focusRowControl(transaction.scopedKey, '[data-actions-key]');
        }
      },
    });
  }

  #categoryMenuItems(transaction) {
    const items = [];
    const label = getCategoryLabel(transaction.categoryId);
    const compatible = (category) => isCategoryCompatible(category.id, transaction.amount);

    if (transaction.categorySource === 'suggestion') {
      const confidence = Number.isFinite(transaction.categoryConfidence)
        ? ` (${Math.round(transaction.categoryConfidence * 100)}%)`
        : '';

      items.push({ type: 'section', label: 'Sugestão automática' });
      items.push({
        label: `Confirmar ${label}${confidence}`,
        value: transaction.categoryId,
        checked: true,
        role: 'menuitemradio',
      });
      items.push({ type: 'separator' });
    }

    items.push({
      label: 'Sem categoria',
      value: '__none__',
      checked: transaction.categoryId === null,
      role: 'menuitemradio',
    });

    this.#pushCategorySection(items, 'Receitas', INCOME_CATEGORIES.filter(compatible), transaction);
    this.#pushCategorySection(
      items,
      'Despesas',
      EXPENSE_CATEGORIES.filter(compatible),
      transaction,
    );
    this.#pushCategorySection(
      items,
      'Investimentos',
      INVESTMENT_CATEGORIES.filter(compatible),
      transaction,
    );
    this.#pushCategorySection(items, 'Outros', OTHER_CATEGORIES.filter(compatible), transaction);

    items.push({ type: 'separator' });
    items.push({ label: 'Editar detalhes…', value: '__details__' });

    return items;
  }

  #bulkCategoryMenuItems(transactions) {
    const compatible = (category) =>
      transactions.every((transaction) => isCategoryCompatible(category.id, transaction.amount));
    const items = [{ label: 'Sem categoria', value: '__none__', role: 'menuitemradio' }];

    this.#pushCategorySection(items, 'Receitas', INCOME_CATEGORIES.filter(compatible), null);
    this.#pushCategorySection(items, 'Despesas', EXPENSE_CATEGORIES.filter(compatible), null);
    this.#pushCategorySection(
      items,
      'Investimentos',
      INVESTMENT_CATEGORIES.filter(compatible),
      null,
    );
    this.#pushCategorySection(items, 'Outros', OTHER_CATEGORIES.filter(compatible), null);

    return items;
  }

  #pushCategorySection(items, label, categories, transaction) {
    if (categories.length === 0) {
      return;
    }

    items.push({ type: 'section', label });

    for (const category of categories) {
      items.push({
        label: category.label,
        value: category.id,
        checked: transaction ? transaction.categoryId === category.id : false,
        role: 'menuitemradio',
      });
    }
  }

  #renderCategoryOptions() {
    const current = this.#filters.category;
    const options = [
      createOption('all', 'Todas as categorias'),
      createOption('uncategorized', 'Sem categoria'),
      ...CATEGORIES.map((category) => createOption(category.id, category.label)),
    ];
    this.#elements.category.replaceChildren(...options);
    this.#elements.category.value = current;
  }

  #renderChips() {
    const chips = [];

    if (this.#filters.query) {
      chips.push(['query', `Busca: “${this.#filters.query}”`]);
    }

    if (this.#filters.category !== 'all') {
      chips.push([
        'category',
        `Categoria: ${
          this.#filters.category === 'uncategorized'
            ? 'Sem categoria'
            : getCategoryLabel(this.#filters.category)
        }`,
      ]);
    }

    if (this.#filters.type !== 'all') {
      chips.push(['type', `Tipo: ${TYPE_LABELS[this.#filters.type]}`]);
    }

    const fragment = document.createDocumentFragment();

    for (const [filter, label] of chips) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'filter-chip';
      button.dataset.clearFilter = filter;
      button.setAttribute('aria-label', `Remover filtro ${label}`);
      button.textContent = `${label} ×`;
      fragment.append(button);
    }

    this.#elements.chips.replaceChildren(fragment);
    this.#elements.chips.hidden = chips.length === 0;
    this.#elements.clear.hidden = chips.length === 0;
  }

  #renderList(visible) {
    if (this.#filtered.length === 0) {
      this.#elements.list.replaceChildren(this.#createEmptyState());
      return;
    }

    if (this.#layout === 'table') {
      this.#elements.list.replaceChildren(this.#createTable(visible));
    } else {
      this.#elements.list.replaceChildren(this.#createMobileList(visible));
    }
  }

  #createTable(visible) {
    const table = document.createElement('table');
    table.className = 'transactions-table';
    const caption = document.createElement('caption');
    caption.className = 'visually-hidden';
    caption.textContent = 'Transações do período, com data, descrição, categoria e valor.';
    table.append(caption);

    const thead = document.createElement('thead');
    const header = document.createElement('tr');
    const checkHeader = document.createElement('th');
    checkHeader.scope = 'col';
    checkHeader.className = 'cell-check';
    checkHeader.append(this.#createPageCheckbox());
    header.append(checkHeader);

    header.append(
      this.#createSortHeader('Data', 'date'),
      this.#createSortHeader('Descrição', 'description'),
      this.#createSortHeader('Categoria', 'category'),
      this.#createSortHeader('Valor', 'amount'),
    );

    if (this.#showBalance) {
      const balanceHeader = document.createElement('th');
      balanceHeader.scope = 'col';
      balanceHeader.className = 'cell-balance';
      balanceHeader.textContent = 'Saldo';
      header.append(balanceHeader);
    }

    const actionsHeader = document.createElement('th');
    actionsHeader.scope = 'col';
    actionsHeader.className = 'cell-actions';
    const actionsLabel = document.createElement('span');
    actionsLabel.className = 'visually-hidden';
    actionsLabel.textContent = 'Ações';
    actionsHeader.append(actionsLabel);
    header.append(actionsHeader);
    thead.append(header);
    table.append(thead);

    const tbody = document.createElement('tbody');
    tbody.id = 'transactions-body';

    for (const transaction of visible) {
      tbody.append(this.#createTableRow(transaction));
    }

    table.append(tbody);
    return table;
  }

  #createSortHeader(label, field) {
    const th = document.createElement('th');
    th.scope = 'col';
    const [currentField, direction] = this.#filters.sort.split('-');
    const active = currentField === field;

    th.setAttribute(
      'aria-sort',
      active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none',
    );

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-sort';
    button.dataset.sortField = field;
    button.append(document.createTextNode(label));

    const icon = document.createElement('span');
    icon.className = 'table-sort__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = active ? (direction === 'asc' ? '↑' : '↓') : '↕';
    button.append(icon);
    th.append(button);
    return th;
  }

  #createTableRow(transaction) {
    const row = document.createElement('tr');
    row.className = 'transaction-row';
    row.dataset.key = transaction.scopedKey;
    row.setAttribute('aria-selected', String(this.#selected.has(transaction.scopedKey)));

    if (transaction.excluded) {
      row.classList.add('transaction--excluded');
    }

    if (this.#selected.has(transaction.scopedKey)) {
      row.classList.add('is-selected');
    }

    const checkCell = document.createElement('td');
    checkCell.className = 'cell-check';
    checkCell.append(this.#createRowCheckbox(transaction));

    const dateCell = document.createElement('td');
    dateCell.className = 'cell-date';
    const time = document.createElement('time');
    time.dateTime = transaction.isoDate;
    time.textContent = formatDate(transaction.postedAt);
    dateCell.append(time);

    const descriptionCell = document.createElement('td');
    descriptionCell.className = 'cell-description';
    const descriptionWrap = document.createElement('div');
    descriptionWrap.className = 'transaction-primary-wrap';
    descriptionWrap.append(
      this.#createTypeIcon(transaction),
      this.#createDescriptionButton(transaction, 'transaction-primary'),
    );
    descriptionCell.append(descriptionWrap);

    const categoryCell = document.createElement('td');
    categoryCell.className = 'cell-type';
    categoryCell.append(this.#createCategoryChip(transaction));

    const amountCell = document.createElement('td');
    amountCell.className = `cell-amount ${amountClass(transaction)}`;
    amountCell.textContent = formatCurrency(transaction.amount, this.#currency);

    const actionsCell = document.createElement('td');
    actionsCell.className = 'cell-actions';
    actionsCell.append(this.#createMenuButton(transaction, 'table-icon-button'));

    row.append(checkCell, dateCell, descriptionCell, categoryCell, amountCell);

    if (this.#showBalance) {
      const balanceCell = document.createElement('td');
      const balance = this.#balances.get(transaction.scopedKey);
      balanceCell.className = 'cell-balance';
      balanceCell.textContent = Number.isFinite(balance)
        ? formatCurrency(balance, this.#currency)
        : '—';
      row.append(balanceCell);
    }

    row.append(actionsCell);
    return row;
  }

  #createMobileList(visible) {
    const list = document.createElement('ul');
    list.className = 'transaction-list';
    const grouped = this.#filters.sort.startsWith('date');

    if (!grouped) {
      for (const transaction of visible) {
        list.append(this.#createMobileItem(transaction));
      }

      return list;
    }

    const groups = new Map();

    for (const transaction of visible) {
      const group = groups.get(transaction.isoDate) ?? [];
      group.push(transaction);
      groups.set(transaction.isoDate, group);
    }

    for (const [date, transactions] of groups) {
      const day = document.createElement('li');
      day.className = 'transaction-day';
      const total = transactions
        .filter((transaction) => !transaction.excluded)
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      const header = document.createElement('div');
      header.className = 'transaction-day__header';

      const dateLabel = document.createElement('span');
      dateLabel.className = 'transaction-day__date';
      dateLabel.textContent = formatDate(date);

      const meta = document.createElement('span');
      meta.className = 'transaction-day__meta';
      meta.textContent = `${transactions.length} ${
        transactions.length === 1 ? 'lançamento' : 'lançamentos'
      }`;

      const totalLabel = document.createElement('span');
      totalLabel.className = `transaction-day__total ${amountClassForValue(total)}`;
      totalLabel.textContent = formatCurrency(total, this.#currency);
      totalLabel.title = 'Total das transações consideradas no resumo';

      header.append(dateLabel, meta, totalLabel);
      day.append(header);

      const nested = document.createElement('ul');
      nested.className = 'transaction-list transaction-list--nested';

      for (const transaction of transactions) {
        nested.append(this.#createMobileItem(transaction));
      }

      day.append(nested);
      list.append(day);
    }

    return list;
  }

  #createMobileItem(transaction) {
    const item = document.createElement('li');
    item.className = 'transaction-item';
    item.dataset.key = transaction.scopedKey;
    item.setAttribute('aria-selected', String(this.#selected.has(transaction.scopedKey)));

    if (transaction.excluded) {
      item.classList.add('transaction--excluded');
    }

    if (this.#selected.has(transaction.scopedKey)) {
      item.classList.add('is-selected');
    }

    const checkbox = this.#createRowCheckbox(transaction);
    const icon = this.#createTypeIcon(transaction);
    const content = document.createElement('div');
    content.className = 'transaction-item__content';
    content.append(this.#createDescriptionButton(transaction, 'transaction-item__main'));

    const footer = document.createElement('div');
    footer.className = 'transaction-item__footer';
    footer.append(this.#createCategoryChip(transaction));
    content.append(footer);

    const amount = document.createElement('span');
    amount.className = `transaction-item__amount ${amountClass(transaction)}`;
    amount.textContent = formatCurrency(transaction.amount, this.#currency);

    const side = document.createElement('div');
    side.className = 'transaction-item__side';
    side.append(amount, this.#createMenuButton(transaction, 'transaction-item__menu'));

    item.append(checkbox, icon, content, side);
    return item;
  }

  #createDescriptionButton(transaction, className) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.dataset.openKey = transaction.scopedKey;
    button.setAttribute('aria-label', `Abrir detalhes de ${transaction.description}`);

    const description = document.createElement('span');
    description.className = 'transaction-primary__description';
    description.textContent = transaction.description;

    const meta = document.createElement('span');
    meta.className = 'transaction-meta';
    meta.textContent = buildMetaLabel(transaction, {
      accountLabel: this.#showAccount ? transaction.accountLabel : null,
      runningBalance: this.#balances.get(transaction.scopedKey),
      currency: this.#currency,
    });

    button.append(description, meta);
    return button;
  }

  #createCategoryChip(transaction) {
    const label = getCategoryLabel(transaction.categoryId);
    const suggested = transaction.categorySource === 'suggestion';
    const confidence =
      suggested && Number.isFinite(transaction.categoryConfidence)
        ? ` (${Math.round(transaction.categoryConfidence * 100)}%)`
        : '';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `type-badge${suggested ? ' type-badge--suggested' : ''}`;
    button.dataset.categoryKey = transaction.scopedKey;
    button.title = suggested
      ? `Sugestão automática${confidence}. Abrir opções de categoria.`
      : 'Alterar categoria';
    button.setAttribute(
      'aria-label',
      suggested
        ? `${label}, sugestão automática${confidence}. Abrir opções de categoria.`
        : `Categoria ${label}. Alterar categoria.`,
    );
    button.textContent = label;

    const caret = document.createElement('span');
    caret.className = 'type-badge__caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    button.append(caret);
    return button;
  }

  #createTypeIcon(transaction) {
    const kind = transaction.isTransfer
      ? 'transfer'
      : transaction.isInvestment
        ? 'investment'
        : transaction.isRefund
          ? 'refund'
          : transaction.amount >= 0
            ? 'income'
            : 'expense';
    const span = document.createElement('span');
    span.className = `transaction-type transaction-type--${kind}`;
    span.setAttribute('aria-hidden', 'true');
    span.append(createSvg(ICONS[kind]));
    return span;
  }

  #createMenuButton(transaction, className) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `md-icon-button ${className}`;
    button.dataset.actionsKey = transaction.scopedKey;
    button.setAttribute('aria-label', `Mais ações para ${transaction.description}`);
    button.title = 'Mais ações';
    button.append(createSvg(ICONS.more));
    return button;
  }

  #createRowCheckbox(transaction) {
    const label = document.createElement('label');
    label.className = 'transaction-check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.selectKey = transaction.scopedKey;
    input.checked = this.#selected.has(transaction.scopedKey);
    const text = document.createElement('span');
    text.className = 'visually-hidden';
    text.textContent = `Selecionar ${transaction.description}`;
    label.append(input, text);
    return label;
  }

  #createPageCheckbox() {
    const label = document.createElement('label');
    label.className = 'transaction-check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.selectPage = '';
    const text = document.createElement('span');
    text.className = 'visually-hidden';
    text.textContent = 'Selecionar página';
    label.append(input, text);
    return label;
  }

  #createEmptyState() {
    const empty = document.createElement('div');
    empty.className = 'transactions-empty';
    empty.append(createSvg(ICONS.searchOff, 'transactions-empty__icon'));

    const title = document.createElement('h3');
    title.className = 'transactions-empty__title';
    title.textContent = 'Nenhuma transação encontrada';

    const body = document.createElement('p');
    body.className = 'transactions-empty__body';
    const hasFilters = this.#hasActiveFilters();
    body.textContent = hasFilters
      ? 'Tente ajustar a busca, a categoria ou o tipo.'
      : 'Importe um extrato ou selecione outro período.';

    empty.append(title, body);

    if (hasFilters) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'md-button md-button--text';
      clear.dataset.emptyClear = '';
      clear.textContent = 'Limpar filtros';
      empty.append(clear);
    }

    return empty;
  }

  #hasActiveFilters() {
    return (
      Boolean(this.#filters.query) ||
      this.#filters.category !== 'all' ||
      this.#filters.type !== 'all'
    );
  }

  /**
   * @param {number} visible
   * @returns {string}
   */
  #buildCountLabel(visible) {
    if (visible === this.#transactions.length) {
      return `${this.#transactions.length} ${
        this.#transactions.length === 1 ? 'transação' : 'transações'
      }`;
    }

    return `${visible} de ${this.#transactions.length} transações`;
  }

  #buildTotalLabel(transactions) {
    const total = transactions
      .filter((transaction) => !transaction.excluded)
      .reduce((sum, transaction) => sum + transaction.amount, 0);

    return `Total no resumo ${formatCurrency(total, this.#currency)}`;
  }

  #updateTableHint = () => {
    const { list, tableHint } = this.#elements;
    tableHint.hidden = this.#layout !== 'table' || list.scrollWidth <= list.clientWidth + 1;
  };

  destroy() {
    this.#clearSearchTimer();
    this.#elements.search.removeEventListener('input', this.#handleSearch);
    this.#elements.category.removeEventListener('change', this.#handleCategoryChange);
    this.#elements.type.removeEventListener('change', this.#handleTypeChange);
    this.#elements.sort.removeEventListener('change', this.#handleSortChange);
    this.#elements.clear.removeEventListener('click', this.resetFilters);
    this.#elements.exportButton.removeEventListener('click', this.#handleExport);
    this.#elements.chips.removeEventListener('click', this.#handleChipClick);
    this.#elements.list.removeEventListener('click', this.#handleListClick);
    this.#elements.list.removeEventListener('change', this.#handleListChange);
    this.#elements.paginationTop.removeEventListener('click', this.#handlePaginationClick);
    this.#elements.paginationBottom.removeEventListener('click', this.#handlePaginationClick);
    this.#elements.paginationTop.removeEventListener('change', this.#handlePaginationChange);
    this.#elements.paginationBottom.removeEventListener('change', this.#handlePaginationChange);
    this.#elements.bulkCategory.removeEventListener('click', this.#handleBulkCategory);
    this.#elements.bulkExclude.removeEventListener('click', this.#handleBulkToggleExcluded);
    this.#elements.bulkExport.removeEventListener('click', this.#handleBulkExport);
    this.#elements.bulkSelectAll.removeEventListener('click', this.#handleBulkSelectAll);
    this.#elements.bulkClear.removeEventListener('click', this.#handleBulkClear);
    this.#mediaQuery?.removeEventListener('change', this.#handleLayoutChange);
    window.removeEventListener('resize', this.#updateTableHint);
  }
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {string}
 */
function typeLabel(transaction) {
  if (transaction.isTransfer) {
    return 'Transferência';
  }

  if (transaction.isInvestment) {
    return 'Investimento';
  }

  if (transaction.isRefund) {
    return 'Estorno';
  }

  return transaction.amount >= 0 ? 'Receita' : 'Despesa';
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @param {{
 *   accountLabel?: string|null,
 *   runningBalance?: number,
 *   currency?: string
 * }} [context]
 * @returns {string}
 */
function buildMetaLabel(
  transaction,
  { accountLabel = null, runningBalance, currency = 'BRL' } = {},
) {
  const parts = [];

  if (accountLabel) {
    parts.push(accountLabel);
  }

  if (transaction.merchant && transaction.merchant !== transaction.description) {
    parts.push(transaction.merchant);
  }

  parts.push(typeLabel(transaction));

  if (
    transaction.categorySource === 'suggestion' &&
    Number.isFinite(transaction.categoryConfidence)
  ) {
    parts.push(`Sugestão ${Math.round(transaction.categoryConfidence * 100)}%`);
  }

  const isAccountTransfer =
    transaction.categorySource === 'account-transfer' ||
    transaction.categorySource === 'account-transfer-pair';

  if (transaction.excluded) {
    parts.push('Fora do resumo');
  }

  if (isAccountTransfer) {
    const related = transaction.transferAccountLabel
      ? `: ${transaction.transferAccountLabel}`
      : ' cadastrada';

    parts.push(
      transaction.categorySource === 'account-transfer-pair'
        ? `Conta relacionada${related}`
        : `Conta destino${related}`,
    );
  }

  if (Number.isFinite(runningBalance)) {
    parts.push(`Saldo ${formatCurrency(runningBalance, currency)}`);
  }

  return parts.join(' · ');
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {boolean}
 */
function isInternalTransfer(transaction) {
  return Boolean(
    transaction?.isTransfer &&
    (transaction.transferAccountId ||
      transaction.categorySource === 'account-transfer' ||
      transaction.categorySource === 'account-transfer-pair'),
  );
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {string}
 */
function amountClass(transaction) {
  if (transaction.countsAsIncome || transaction.countsAsRefund) {
    return 'amount--income';
  }

  if (transaction.countsAsExpense) {
    return 'amount--expense';
  }

  if (transaction.countsAsInvestment) {
    return 'amount--investment';
  }

  return 'amount--neutral';
}

/**
 * @param {number} value
 * @returns {string}
 */
function amountClassForValue(value) {
  if (value > 0) {
    return 'amount--income';
  }

  if (value < 0) {
    return 'amount--expense';
  }

  return 'amount--neutral';
}

/**
 * @param {string} path
 * @param {string} [className]
 * @returns {SVGSVGElement}
 */
function createSvg(path, className = 'md-icon') {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const pathElement = document.createElementNS(namespace, 'path');
  pathElement.setAttribute('d', path);
  svg.append(pathElement);
  return svg;
}

/**
 * @returns {number}
 */
function readPageSize() {
  try {
    const stored = Number(localStorage.getItem(PAGE_SIZE_KEY));

    return PAGE_SIZES.includes(stored) ? stored : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

/**
 * @param {number} size
 */
function writePageSize(size) {
  try {
    localStorage.setItem(PAGE_SIZE_KEY, String(size));
  } catch {
    // Preferência local indisponível; mantém apenas em memória.
  }
}
