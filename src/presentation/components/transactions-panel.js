import { CATEGORIES, getCategoryLabel, normalizeText } from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency } from '../../core/utils/number.js';

const TYPE_LABELS = {
  all: 'Todos',
  income: 'Receitas',
  expense: 'Despesas',
  transfer: 'Transferências',
  refund: 'Estornos',
};

/**
 * Painel de transações com busca, filtros, ordenação, exportação e detalhe.
 */
export class TransactionsPanel {
  #elements;
  #transactions = [];
  #byKey = new Map();
  #currency = 'BRL';
  #filters = {
    query: '',
    category: 'all',
    type: 'all',
    sort: 'date-desc',
  };
  #onSelect;
  #onExport;
  #page = 1;
  #pageSize = 50;

  /**
   * @param {{
   *   elements: {
   *     search: HTMLInputElement,
   *     category: HTMLSelectElement,
   *     type: HTMLSelectElement,
   *     sort: HTMLSelectElement,
   *     clear: HTMLButtonElement,
   *     chips: HTMLElement,
   *     body: HTMLElement,
   *     count: HTMLElement,
   *     tableScroll: HTMLElement,
   *     tableHint: HTMLElement,
   *     exportButton: HTMLButtonElement
   *   },
   *   onSelect: (transaction: import('../../core/domain/transaction.js').Transaction) => void,
   *   onExport: (transactions: import('../../core/domain/transaction.js').Transaction[]) => void
   * }} options
   */
  constructor({ elements, onSelect, onExport }) {
    this.#elements = elements;
    this.#onSelect = onSelect;
    this.#onExport = onExport;
    this.#elements.search.addEventListener('input', this.#handleSearch);
    this.#elements.category.addEventListener('change', this.#handleCategoryChange);
    this.#elements.type.addEventListener('change', this.#handleTypeChange);
    this.#elements.sort.addEventListener('change', this.#handleSortChange);
    this.#elements.clear.addEventListener('click', this.resetFilters);
    this.#elements.exportButton.addEventListener('click', this.#handleExport);
    this.#elements.chips.addEventListener('click', this.#handleChipClick);
    this.#elements.body.addEventListener('click', this.#handleRowClick);
    this.#elements.body.addEventListener('keydown', this.#handleRowKeydown);
    this.#elements.pagePrev.addEventListener('click', this.#handlePreviousPage);
    this.#elements.pageNext.addEventListener('click', this.#handleNextPage);
    window.addEventListener('resize', this.#updateTableHint);
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   currency?: string,
   *   preserveFilters?: boolean
   * }} input
   */
  setData({ transactions, currency = 'BRL', preserveFilters = false }) {
    this.#transactions = Array.isArray(transactions) ? transactions : [];
    this.#byKey = new Map(this.#transactions.map((transaction) => [transaction.key, transaction]));
    this.#currency = currency;

    if (!preserveFilters) {
      this.resetFilters({ render: false });
    }

    this.#renderCategoryOptions();
    this.render();
  }

  render() {
    const transactions = this.getFilteredTransactions();
    const totalPages = Math.max(1, Math.ceil(transactions.length / this.#pageSize));
    this.#page = Math.min(Math.max(this.#page, 1), totalPages);
    const start = (this.#page - 1) * this.#pageSize;
    const visible = transactions.slice(start, start + this.#pageSize);
    const fragment = document.createDocumentFragment();

    if (transactions.length === 0) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.className = 'table-empty';
      cell.textContent = 'Nenhuma transação encontrada com os filtros atuais.';
      row.append(cell);
      fragment.append(row);
    } else {
      for (const transaction of visible) {
        fragment.append(this.#createRow(transaction));
      }
    }

    this.#elements.body.replaceChildren(fragment);
    this.#elements.count.textContent = this.#buildCountLabel(transactions.length);
    this.#elements.exportButton.disabled = transactions.length === 0;
    this.#renderPagination(transactions.length, totalPages);
    this.#renderChips();
    window.requestAnimationFrame(this.#updateTableHint);
  }

  getFilteredTransactions() {
    const query = normalizeText(this.#filters.query);
    const filtered = this.#transactions.filter((transaction) => {
      if (this.#filters.category === 'uncategorized') {
        if (transaction.categoryId !== null) {
          return false;
        }
      } else if (
        this.#filters.category !== 'all' &&
        transaction.categoryId !== this.#filters.category
      ) {
        return false;
      }

      if (this.#filters.type === 'income' && !transaction.countsAsIncome) {
        return false;
      }

      if (this.#filters.type === 'expense' && !transaction.countsAsExpense) {
        return false;
      }

      if (this.#filters.type === 'transfer' && !transaction.isTransfer) {
        return false;
      }

      if (this.#filters.type === 'refund' && !transaction.countsAsRefund) {
        return false;
      }

      if (query) {
        const haystack = normalizeText(
          `${transaction.description} ${transaction.merchant ?? ''} ${getCategoryLabel(
            transaction.categoryId,
          )}`,
        );

        if (!haystack.includes(query)) {
          return false;
        }
      }

      return true;
    });

    return filtered.sort((first, second) => {
      if (this.#filters.sort === 'date-asc') {
        return first.isoDate.localeCompare(second.isoDate);
      }

      if (this.#filters.sort === 'amount-desc') {
        return Math.abs(second.amount) - Math.abs(first.amount);
      }

      if (this.#filters.sort === 'amount-asc') {
        return Math.abs(first.amount) - Math.abs(second.amount);
      }

      return second.isoDate.localeCompare(first.isoDate);
    });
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

    this.#page = 1;
    this.render();
  }

  resetFilters = ({ render = true } = {}) => {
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

    if (render) {
      this.render();
    }
  };

  #handleSearch = (event) => {
    this.#filters.query = event.currentTarget.value;
    this.#page = 1;
    this.render();
  };

  #handleCategoryChange = (event) => {
    this.#filters.category = event.currentTarget.value;
    this.#page = 1;
    this.render();
  };

  #handleTypeChange = (event) => {
    this.#filters.type = event.currentTarget.value;
    this.#page = 1;
    this.render();
  };

  #handleSortChange = (event) => {
    this.#filters.sort = event.currentTarget.value;
    this.#page = 1;
    this.render();
  };

  #handlePreviousPage = () => {
    if (this.#page > 1) {
      this.#page -= 1;
      this.render();
      this.#elements.tableScroll.scrollTop = 0;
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
      this.#elements.tableScroll.scrollTop = 0;
    }
  };

  #renderPagination(total, totalPages) {
    this.#elements.pagination.hidden = total <= this.#pageSize;
    this.#elements.pageInfo.textContent = `Página ${this.#page} de ${totalPages}`;
    this.#elements.pagePrev.disabled = this.#page <= 1;
    this.#elements.pageNext.disabled = this.#page >= totalPages;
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

  #handleRowClick = (event) => {
    const row = event.target.closest('tr[data-key]');
    const transaction = row ? this.#byKey.get(row.dataset.key) : null;

    if (transaction) {
      this.#onSelect(transaction);
    }
  };

  #handleRowKeydown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    const row = event.target.closest('tr[data-key]');

    if (!row) {
      return;
    }

    event.preventDefault();
    const transaction = this.#byKey.get(row.dataset.key);

    if (transaction) {
      this.#onSelect(transaction);
    }
  };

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

  /**
   * @param {import('../../core/domain/transaction.js').Transaction} transaction
   * @returns {HTMLTableRowElement}
   */
  #createRow(transaction) {
    const row = document.createElement('tr');
    row.dataset.key = transaction.key;
    row.tabIndex = 0;
    row.setAttribute(
      'aria-label',
      `${formatDate(transaction.postedAt)}, ${transaction.description}, ${formatCurrency(
        transaction.amount,
        this.#currency,
      )}, ${getCategoryLabel(transaction.categoryId)}`,
    );

    if (transaction.isTransfer || transaction.excluded) {
      row.classList.add('transaction--excluded');
    }

    const dateCell = document.createElement('td');
    dateCell.className = 'cell-date';
    dateCell.textContent = formatDate(transaction.postedAt);

    const amountCell = document.createElement('td');
    amountCell.className = `cell-amount ${
      transaction.countsAsIncome || transaction.countsAsRefund
        ? 'amount--income'
        : transaction.countsAsExpense
          ? 'amount--expense'
          : 'amount--neutral'
    }`;
    amountCell.textContent = formatCurrency(transaction.amount, this.#currency);

    const descriptionCell = document.createElement('td');
    descriptionCell.className = 'cell-description';
    descriptionCell.textContent = transaction.description;
    descriptionCell.dataset.meta = `${getCategoryLabel(transaction.categoryId)} · ${typeLabel(
      transaction,
    )}`;

    const categoryCell = document.createElement('td');
    categoryCell.className = 'cell-type';
    const badge = document.createElement('span');
    badge.className = 'type-badge';
    badge.textContent = getCategoryLabel(transaction.categoryId);
    categoryCell.append(badge);

    row.append(dateCell, amountCell, descriptionCell, categoryCell);

    return row;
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

  #updateTableHint = () => {
    const { tableScroll, tableHint } = this.#elements;
    tableHint.hidden = tableScroll.scrollWidth <= tableScroll.clientWidth + 1;
  };

  destroy() {
    this.#elements.search.removeEventListener('input', this.#handleSearch);
    this.#elements.category.removeEventListener('change', this.#handleCategoryChange);
    this.#elements.type.removeEventListener('change', this.#handleTypeChange);
    this.#elements.sort.removeEventListener('change', this.#handleSortChange);
    this.#elements.clear.removeEventListener('click', this.resetFilters);
    this.#elements.exportButton.removeEventListener('click', this.#handleExport);
    this.#elements.chips.removeEventListener('click', this.#handleChipClick);
    this.#elements.body.removeEventListener('click', this.#handleRowClick);
    this.#elements.body.removeEventListener('keydown', this.#handleRowKeydown);
    this.#elements.pagePrev.removeEventListener('click', this.#handlePreviousPage);
    this.#elements.pageNext.removeEventListener('click', this.#handleNextPage);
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

  if (transaction.isRefund) {
    return 'Estorno';
  }

  return transaction.amount >= 0 ? 'Receita' : 'Despesa';
}

/**
 * @param {string} value
 * @param {string} label
 * @returns {HTMLOptionElement}
 */
function createOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;

  return option;
}
