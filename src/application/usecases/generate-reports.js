import { ValidationError } from '../../core/errors.js';
import { FinancialSummary } from '../../core/domain/financial-summary.js';
import { getCategoryLabel } from '../../core/domain/category.js';
import { addMonths, startOfMonth } from '../../core/utils/period.js';

/**
 * @typedef {Object} ChartSeries
 * @property {string[]} labels
 * @property {string[]} ids
 * @property {number[]} values
 * @property {number[]} [counts]
 */

/**
 * @typedef {Object} SankeyNode
 * @property {string} key
 * @property {string} label
 * @property {0|1|2} column
 * @property {'income'|'refund'|'investment'|'deficit'|'total'|'expense'|'savings'} kind
 */

/**
 * Caso de uso: transforma entidades de domínio em dados prontos para os
 * gráficos, sem conhecer Chart.js nem o DOM.
 */
export class GenerateReports {
  /**
   * @param {{ maxPieSlices?: number, maxSankeyNodes?: number }} [options]
   */
  constructor({ maxPieSlices = 8, maxSankeyNodes = 6 } = {}) {
    if (!Number.isInteger(maxPieSlices) || maxPieSlices < 1) {
      throw new ValidationError('O limite de fatias do gráfico deve ser um inteiro positivo.');
    }

    if (!Number.isInteger(maxSankeyNodes) || maxSankeyNodes < 1) {
      throw new ValidationError('O limite de nós do Sankey deve ser um inteiro positivo.');
    }

    this.maxPieSlices = maxPieSlices;
    this.maxSankeyNodes = maxSankeyNodes;
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   allTransactions?: import('../../core/domain/transaction.js').Transaction[],
   *   account?: import('../../core/domain/bank-account.js').BankAccount,
   *   summary?: FinancialSummary,
   *   period?: { from: string, to: string }|null
   * }} input
   */
  execute({
    transactions,
    allTransactions = transactions,
    account = null,
    summary = null,
    period = null,
  } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    const currency = account?.currency ?? summary?.currency ?? 'BRL';
    const resolvedSummary =
      summary ?? FinancialSummary.fromTransactions(transactions, { currency });

    const incomes = transactions.filter((transaction) => transaction.countsAsIncome);
    const expenses = transactions.filter((transaction) => transaction.countsAsExpense);

    return {
      account,
      currency,
      summary: resolvedSummary,
      charts: {
        flowByDay: this.#flowByDay(incomes, expenses),
        incomeByCategory: this.#categorySeries(incomes),
        expensesByCategory: this.#categorySeries(expenses, { absolute: true }),
        sankey: this.#sankey(incomes, expenses, resolvedSummary),
        monthlyFlow: this.#monthlyFlow(allTransactions, period),
      },
    };
  }

  /**
   * Evolução de todos os meses do período selecionado, incluindo meses sem
   * movimento. Estornos entram no saldo, mas não nas barras de despesa bruta.
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @param {{ from: string, to: string }|null} period
   * @returns {{ labels: string[], incomes: number[], expenses: number[], balances: number[] }}
   */
  #monthlyFlow(transactions, period) {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return { labels: [], incomes: [], expenses: [], balances: [] };
    }

    const dates = transactions
      .map((transaction) => transaction.isoDate)
      .filter(Boolean)
      .sort((first, second) => first.localeCompare(second));
    const from = period?.from ?? dates[0];
    const to = period?.to ?? dates.at(-1);

    if (!/^\d{4}-\d{2}/.test(from ?? '') || !/^\d{4}-\d{2}/.test(to ?? '') || from > to) {
      return { labels: [], incomes: [], expenses: [], balances: [] };
    }

    const months = [];
    const lastMonth = to.slice(0, 7);
    let cursor = startOfMonth(from);

    while (cursor.slice(0, 7) <= lastMonth) {
      months.push(cursor.slice(0, 7));
      const next = addMonths(cursor, 1);

      if (next === cursor) {
        break;
      }

      cursor = next;
    }

    const groups = new Map(months.map((month) => [month, { income: 0, expenses: 0, refunds: 0 }]));

    for (const transaction of transactions) {
      if (transaction.isoDate < from || transaction.isoDate > to) {
        continue;
      }

      const group = groups.get(transaction.isoDate.slice(0, 7));

      if (!group) {
        continue;
      }

      if (transaction.countsAsIncome) {
        group.income += transaction.amount;
      } else if (transaction.countsAsExpense) {
        group.expenses += Math.abs(transaction.amount);
      } else if (transaction.countsAsRefund) {
        group.refunds += transaction.amount;
      }
    }

    return {
      labels: months,
      incomes: months.map((month) => roundCurrency(groups.get(month).income)),
      expenses: months.map((month) => roundCurrency(groups.get(month).expenses)),
      balances: months.map((month) =>
        roundCurrency(
          groups.get(month).income - groups.get(month).expenses + groups.get(month).refunds,
        ),
      ),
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
      const group = ensure(transaction.isoDate);
      group.income += transaction.amount;
      group.incomeCount += 1;
    }

    for (const transaction of expenses) {
      const group = ensure(transaction.isoDate);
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
   * Agrupa transações por categoria, mantendo as maiores e somando o
   * restante em "Outros".
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @param {{ absolute?: boolean, limit?: number }} [options]
   * @returns {ChartSeries}
   */
  #categorySeries(transactions, { absolute = false, limit = this.maxPieSlices } = {}) {
    /** @type {Map<string, { id: string, label: string, value: number, count: number }>} */
    const groups = new Map();

    for (const transaction of transactions) {
      const key = transaction.categoryId ?? 'uncategorized';
      const current = groups.get(key) ?? {
        id: key,
        label: getCategoryLabel(transaction.categoryId),
        value: 0,
        count: 0,
      };
      current.value += absolute ? Math.abs(transaction.amount) : transaction.amount;
      current.count += 1;
      groups.set(key, current);
    }

    const sorted = [...groups.values()].sort((first, second) => second.value - first.value);
    const visible = sorted.slice(0, limit);
    const remaining = sorted.slice(limit);

    if (remaining.length > 0) {
      visible.push({
        id: 'other',
        label: 'Outros',
        value: remaining.reduce((accumulator, group) => accumulator + group.value, 0),
        count: remaining.reduce((accumulator, group) => accumulator + group.count, 0),
      });
    }

    return {
      labels: visible.map((group) => group.label),
      ids: visible.map((group) => group.id),
      values: visible.map((group) => roundCurrency(group.value)),
      counts: visible.map((group) => group.count),
    };
  }

  /**
   * Monta o fluxo do período no formato de um Sankey:
   * receitas → total → despesas + economia.
   *
   * Estornos entram como fonte e o saldo anterior cobre os meses em que as
   * despesas superam as receitas, garantindo que entradas e saídas sempre
   * fechem no mesmo valor.
   *
   * @param {import('../../core/domain/transaction.js').Transaction[]} incomes
   * @param {import('../../core/domain/transaction.js').Transaction[]} expenses
   * @param {FinancialSummary} summary
   * @returns {{
   *   nodes: SankeyNode[],
   *   flows: Array<{ from: string, to: string, flow: number }>,
   *   totals: {
   *     income: number,
   *     expenses: number,
   *     refunds: number,
   *     invested: number,
   *     savings: number
   *   }
   * }}
   */
  #sankey(incomes, expenses, summary) {
    const HUB = { key: 'total', label: 'Total', column: 1, kind: 'total' };
    const incomeSeries = this.#categorySeries(incomes, { limit: this.maxSankeyNodes });
    const expenseSeries = this.#categorySeries(expenses, {
      absolute: true,
      limit: this.maxSankeyNodes,
    });

    /** @type {SankeyNode[]} */
    const sources = incomeSeries.ids.map((id, index) => ({
      key: `in:${id}`,
      label: incomeSeries.labels[index],
      column: 0,
      kind: 'income',
    }));

    const refunds =
      Number.isFinite(summary?.totalRefunds) && summary.totalRefunds > 0 ? summary.totalRefunds : 0;
    const balance = Number.isFinite(summary?.balance) ? summary.balance : 0;
    const netInvested = Number.isFinite(summary?.netInvested) ? summary.netInvested : 0;
    const savings = balance - netInvested;

    if (refunds > 0) {
      sources.push({ key: 'in:refunds', label: 'Estornos', column: 0, kind: 'refund' });
    }

    if (netInvested < 0) {
      sources.push({ key: 'in:redemptions', label: 'Resgates', column: 0, kind: 'investment' });
    }

    if (savings < 0) {
      sources.push({ key: 'in:deficit', label: 'Saldo anterior', column: 0, kind: 'deficit' });
    }

    /** @type {SankeyNode[]} */
    const targets = expenseSeries.ids.map((id, index) => ({
      key: `out:${id}`,
      label: expenseSeries.labels[index],
      column: 2,
      kind: 'expense',
    }));

    if (netInvested > 0) {
      targets.push({
        key: 'out:investments',
        label: 'Investimentos',
        column: 2,
        kind: 'investment',
      });
    }

    if (savings > 0) {
      targets.push({ key: 'out:savings', label: 'Economia', column: 2, kind: 'savings' });
    }

    const sourceValues = [...incomeSeries.values];

    if (refunds > 0) {
      sourceValues.push(roundCurrency(refunds));
    }

    if (netInvested < 0) {
      sourceValues.push(roundCurrency(-netInvested));
    }

    if (savings < 0) {
      sourceValues.push(roundCurrency(-savings));
    }

    const targetValues = [...expenseSeries.values];

    if (netInvested > 0) {
      targetValues.push(roundCurrency(netInvested));
    }

    if (savings > 0) {
      targetValues.push(roundCurrency(savings));
    }

    const flows = [
      ...sources.map((node, index) => ({
        from: node.key,
        to: HUB.key,
        flow: sourceValues[index],
      })),
      ...targets.map((node, index) => ({
        from: HUB.key,
        to: node.key,
        flow: targetValues[index],
      })),
    ].filter((flow) => flow.flow > 0);

    const referenced = new Set(flows.flatMap((flow) => [flow.from, flow.to]));

    return {
      nodes: [HUB, ...sources, ...targets].filter((node) => referenced.has(node.key)),
      flows,
      totals: {
        income: roundCurrency(sum(sourceValues.slice(0, incomeSeries.values.length))),
        expenses: roundCurrency(sum(targetValues.slice(0, expenseSeries.values.length))),
        refunds: roundCurrency(refunds),
        invested: roundCurrency(netInvested),
        savings: roundCurrency(savings),
      },
    };
  }
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function sum(values) {
  return values.reduce((accumulator, value) => accumulator + value, 0);
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
