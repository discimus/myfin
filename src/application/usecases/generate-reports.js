import { ValidationError } from '../../core/errors.js';
import { FinancialSummary } from '../../core/domain/financial-summary.js';
import { toIsoDate } from '../../core/utils/date.js';

/**
 * @typedef {Object} ChartSeries
 * @property {string[]} labels
 * @property {number[]} values
 * @property {number[]} [counts]
 */

/**
 * Caso de uso: transforma entidades de domínio em dados prontos para os
 * gráficos, sem conhecer Chart.js nem o DOM.
 */
export class GenerateReports {
  /**
   * @param {{ maxPieSlices?: number }} [options]
   */
  constructor({ maxPieSlices = 8 } = {}) {
    if (!Number.isInteger(maxPieSlices) || maxPieSlices < 1) {
      throw new ValidationError('O limite de fatias do gráfico deve ser um inteiro positivo.');
    }

    this.maxPieSlices = maxPieSlices;
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   account?: import('../../core/domain/bank-account.js').BankAccount,
   *   summary?: FinancialSummary
   * }} input
   */
  execute({ transactions, account = null, summary = null } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    const currency = account?.currency ?? summary?.currency ?? 'BRL';
    const resolvedSummary =
      summary ?? FinancialSummary.fromTransactions(transactions, { currency });

    const incomes = transactions.filter((transaction) => transaction.amount > 0);
    const expenses = transactions.filter((transaction) => transaction.amount < 0);

    return {
      account,
      currency,
      summary: resolvedSummary,
      charts: {
        flowByDay: this.#flowByDay(incomes, expenses),
        incomeByDay: this.#dailySeries(incomes),
        expensesByDay: this.#dailySeries(expenses, { absolute: true }),
        incomeByCategory: this.#categorySeries(incomes),
        expensesByCategory: this.#categorySeries(expenses, { absolute: true }),
      },
    };
  }

  /**
   * Agrupa receitas e despesas no mesmo eixo de datas para o gráfico de fluxo.
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} incomes
   * @param {import('../../core/domain/transaction.js').Transaction[]} expenses
   * @returns {{
   *   labels: string[],
   *   incomes: number[],
   *   expenses: number[],
   *   incomeCounts: number[],
   *   expenseCounts: number[]
   * }}
   */
  #flowByDay(incomes, expenses) {
    /** @type {Map<string, { income: number, expense: number, incomeCount: number, expenseCount: number }>} */
    const groups = new Map();

    const ensure = (key) => {
      if (!groups.has(key)) {
        groups.set(key, { income: 0, expense: 0, incomeCount: 0, expenseCount: 0 });
      }

      return groups.get(key);
    };

    for (const transaction of incomes) {
      const key = toIsoDate(transaction.postedAt);

      if (!key) {
        continue;
      }

      const group = ensure(key);
      group.income += transaction.amount;
      group.incomeCount += 1;
    }

    for (const transaction of expenses) {
      const key = toIsoDate(transaction.postedAt);

      if (!key) {
        continue;
      }

      const group = ensure(key);
      group.expense += Math.abs(transaction.amount);
      group.expenseCount += 1;
    }

    const entries = [...groups.entries()].sort(([first], [second]) => first.localeCompare(second));

    return {
      labels: entries.map(([label]) => label),
      incomes: entries.map(([, group]) => roundCurrency(group.income)),
      expenses: entries.map(([, group]) => roundCurrency(group.expense)),
      incomeCounts: entries.map(([, group]) => group.incomeCount),
      expenseCounts: entries.map(([, group]) => group.expenseCount),
    };
  }

  /**
   * Agrupa transações por dia e ordena cronologicamente.
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @param {{ absolute?: boolean }} [options]
   * @returns {ChartSeries}
   */
  #dailySeries(transactions, { absolute = false } = {}) {
    /** @type {Map<string, { value: number, count: number }>} */
    const groups = new Map();

    for (const transaction of transactions) {
      const key = toIsoDate(transaction.postedAt);

      if (!key) {
        continue;
      }

      const current = groups.get(key) ?? { value: 0, count: 0 };
      current.value += absolute ? Math.abs(transaction.amount) : transaction.amount;
      current.count += 1;
      groups.set(key, current);
    }

    const entries = [...groups.entries()].sort(([first], [second]) => first.localeCompare(second));

    return {
      labels: entries.map(([label]) => label),
      values: entries.map(([, group]) => roundCurrency(group.value)),
      counts: entries.map(([, group]) => group.count),
    };
  }

  /**
   * Agrupa transações por descrição, mantendo as maiores categorias e
   * somando o restante em "Outros".
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @param {{ absolute?: boolean }} [options]
   * @returns {ChartSeries}
   */
  #categorySeries(transactions, { absolute = false } = {}) {
    /** @type {Map<string, { value: number, count: number }>} */
    const groups = new Map();

    for (const transaction of transactions) {
      const key = transaction.description || 'Sem descrição';
      const current = groups.get(key) ?? { value: 0, count: 0 };
      current.value += absolute ? Math.abs(transaction.amount) : transaction.amount;
      current.count += 1;
      groups.set(key, current);
    }

    const sorted = [...groups.entries()].sort(
      ([, first], [, second]) => second.value - first.value,
    );
    const visible = sorted.slice(0, this.maxPieSlices);
    const remaining = sorted.slice(this.maxPieSlices);

    if (remaining.length > 0) {
      const other = remaining.reduce(
        (accumulator, [, group]) => ({
          value: accumulator.value + group.value,
          count: accumulator.count + group.count,
        }),
        { value: 0, count: 0 },
      );

      visible.push(['Outros', other]);
    }

    return {
      labels: visible.map(([label]) => label),
      values: visible.map(([, group]) => roundCurrency(group.value)),
      counts: visible.map(([, group]) => group.count),
    };
  }
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
