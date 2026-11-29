import { getCategoryLabel, normalizeText } from '../../core/domain/category.js';

const TYPE_PREDICATES = {
  income: (transaction) => transaction.countsAsIncome,
  expense: (transaction) => transaction.countsAsExpense,
  investment: (transaction) => transaction.countsAsInvestment,
  transfer: (transaction) => transaction.isTransfer,
  refund: (transaction) => transaction.countsAsRefund,
};

/**
 * Texto normalizado usado pela busca do painel de transações.
 *
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {string}
 */
export function buildSearchHaystack(transaction) {
  return normalizeText(
    `${transaction.description} ${transaction.merchant ?? ''} ${getCategoryLabel(
      transaction.categoryId,
    )}`,
  );
}

/**
 * Índice de busca por transação, calculado uma vez por carga para evitar
 * normalizar descrições a cada tecla.
 *
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @returns {WeakMap<object, string>}
 */
export function buildSearchIndex(transactions) {
  const index = new WeakMap();

  for (const transaction of transactions) {
    index.set(transaction, buildSearchHaystack(transaction));
  }

  return index;
}

/**
 * Aplica busca, filtros e ordenação sem tocar no DOM.
 *
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @param {{ query: string, category: string, type: string, sort: string }} filters
 * @param {WeakMap<object, string>|null} [searchIndex]
 * @returns {import('../../core/domain/transaction.js').Transaction[]}
 */
export function filterTransactions(transactions, filters, searchIndex = null) {
  const query = normalizeText(filters.query);
  const matchesType = TYPE_PREDICATES[filters.type];

  return transactions
    .filter((transaction) => {
      if (filters.category === 'uncategorized') {
        if (transaction.categoryId !== null) {
          return false;
        }
      } else if (filters.category !== 'all' && transaction.categoryId !== filters.category) {
        return false;
      }

      if (matchesType && !matchesType(transaction)) {
        return false;
      }

      if (query) {
        const haystack = searchIndex?.get(transaction) ?? buildSearchHaystack(transaction);

        if (!haystack.includes(query)) {
          return false;
        }
      }

      return true;
    })
    .sort(createComparator(filters.sort));
}

/**
 * @param {string} sort
 * @returns {(first: import('../../core/domain/transaction.js').Transaction, second: import('../../core/domain/transaction.js').Transaction) => number}
 */
function createComparator(sort) {
  if (sort === 'date-asc') {
    return (first, second) => first.isoDate.localeCompare(second.isoDate);
  }

  if (sort === 'amount-desc') {
    return (first, second) => Math.abs(second.amount) - Math.abs(first.amount);
  }

  if (sort === 'amount-asc') {
    return (first, second) => Math.abs(first.amount) - Math.abs(second.amount);
  }

  if (sort === 'description-asc' || sort === 'description-desc') {
    const direction = sort === 'description-asc' ? 1 : -1;

    return (first, second) =>
      direction * first.description.localeCompare(second.description, 'pt-BR');
  }

  if (sort === 'category-asc' || sort === 'category-desc') {
    const direction = sort === 'category-asc' ? 1 : -1;

    return (first, second) =>
      direction *
      getCategoryLabel(first.categoryId).localeCompare(
        getCategoryLabel(second.categoryId),
        'pt-BR',
      );
  }

  return (first, second) => second.isoDate.localeCompare(first.isoDate);
}
