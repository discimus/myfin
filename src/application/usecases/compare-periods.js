import { getCategoryLabel } from '../../core/domain/category.js';

/**
 * Compara despesas por categoria entre o período atual e o anterior.
 * A comparação usa despesas brutas, sem transferências, investimentos e
 * transações excluídas do resumo.
 */
export class ComparePeriods {
  /**
   * @param {{
   *   currentTransactions?: import('../../core/domain/transaction.js').Transaction[],
   *   previousTransactions?: import('../../core/domain/transaction.js').Transaction[],
   *   currency?: string,
   *   limit?: number
   * }} [input]
   * @returns {{
   *   hasPrevious: boolean,
   *   currency: string,
   *   totals: {
   *     currentExpenses: number,
   *     previousExpenses: number,
   *     expenseDelta: number,
   *     currentIncome: number,
   *     previousIncome: number,
   *     incomeDelta: number
   *   },
   *   changes: Array<{
   *     categoryId: string,
   *     label: string,
   *     current: number,
   *     previous: number,
   *     delta: number
   *   }>
   * }}
   */
  execute({
    currentTransactions = [],
    previousTransactions = [],
    currency = 'BRL',
    limit = 6,
  } = {}) {
    const current = summarize(currentTransactions);
    const previous = summarize(previousTransactions);
    const categoryIds = new Set([...current.byCategory.keys(), ...previous.byCategory.keys()]);
    const changes = [...categoryIds]
      .map((categoryId) => {
        const currentValue = current.byCategory.get(categoryId) ?? 0;
        const previousValue = previous.byCategory.get(categoryId) ?? 0;

        return {
          categoryId,
          label: getCategoryLabel(categoryId === 'uncategorized' ? null : categoryId),
          current: roundCurrency(currentValue),
          previous: roundCurrency(previousValue),
          delta: roundCurrency(currentValue - previousValue),
        };
      })
      .filter((change) => Math.abs(change.delta) >= 0.01)
      .sort((first, second) => Math.abs(second.delta) - Math.abs(first.delta))
      .slice(0, Math.max(1, limit));

    return {
      hasPrevious: previousTransactions.length > 0,
      currency,
      totals: {
        currentExpenses: roundCurrency(current.expenses),
        previousExpenses: roundCurrency(previous.expenses),
        expenseDelta: roundCurrency(current.expenses - previous.expenses),
        currentIncome: roundCurrency(current.income),
        previousIncome: roundCurrency(previous.income),
        incomeDelta: roundCurrency(current.income - previous.income),
      },
      changes,
    };
  }
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @returns {{
 *   expenses: number,
 *   income: number,
 *   byCategory: Map<string, number>
 * }}
 */
function summarize(transactions) {
  const byCategory = new Map();
  let expenses = 0;
  let income = 0;

  for (const transaction of transactions) {
    if (transaction.countsAsIncome) {
      income += transaction.amount;
      continue;
    }

    if (!transaction.countsAsExpense) {
      continue;
    }

    const value = Math.abs(transaction.amount);
    const categoryId = transaction.categoryId ?? 'uncategorized';
    expenses += value;
    byCategory.set(categoryId, (byCategory.get(categoryId) ?? 0) + value);
  }

  return { expenses, income, byCategory };
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
