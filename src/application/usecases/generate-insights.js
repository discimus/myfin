import { ValidationError } from '../../core/errors.js';
import { getCategoryLabel } from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger, formatPercent } from '../../core/utils/number.js';
import { daysInRange } from '../../core/utils/period.js';

/**
 * Gera insights curtos, neutros e acionáveis sobre o período analisado.
 * Não emite conselho financeiro nem recomenda investimentos.
 */
export class GenerateInsights {
  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   summary: import('../../core/domain/financial-summary.js').FinancialSummary,
   *   previousSummary?: import('../../core/domain/financial-summary.js').FinancialSummary|null,
   *   recurring?: Array<{ monthlyEstimate: number }>,
   *   period: { from: string, to: string }
   * }} input
   * @returns {Array<{
   *   id: string,
   *   tone: 'positive'|'negative'|'neutral'|'warning',
   *   title: string,
   *   message: string,
   *   action: { type: 'filter', categoryId: string|null }|null
   * }>}
   */
  execute({ transactions, summary, previousSummary = null, recurring = [], period } = {}) {
    if (!Array.isArray(transactions) || !summary) {
      throw new ValidationError('Dados insuficientes para gerar insights.');
    }

    const currency = summary.currency;
    const insights = [];

    if (previousSummary && previousSummary.netExpenses > 0) {
      const change =
        (summary.netExpenses - previousSummary.netExpenses) / previousSummary.netExpenses;

      if (Math.abs(change) >= 0.01) {
        insights.push({
          id: 'expense-change',
          tone: change > 0 ? 'negative' : 'positive',
          title: change > 0 ? 'Despesas em alta' : 'Despesas em queda',
          message: `As despesas ${change > 0 ? 'aumentaram' : 'caíram'} ${formatPercent(
            Math.abs(change),
          )} em relação ao período anterior (${formatCurrency(
            previousSummary.netExpenses,
            currency,
          )} para ${formatCurrency(summary.netExpenses, currency)}).`,
          action: null,
        });
      }
    }

    const expenseByCategory = new Map();

    for (const transaction of transactions) {
      if (!transaction.countsAsExpense) {
        continue;
      }

      const key = transaction.categoryId ?? 'uncategorized';
      expenseByCategory.set(key, (expenseByCategory.get(key) ?? 0) + Math.abs(transaction.amount));
    }

    const topCategory = [...expenseByCategory.entries()].sort(
      ([, first], [, second]) => second - first,
    )[0];

    if (topCategory && summary.totalExpenses > 0) {
      const [categoryId, amount] = topCategory;
      const share = amount / summary.totalExpenses;

      insights.push({
        id: 'top-category',
        tone: 'neutral',
        title: 'Maior categoria',
        message: `${getCategoryLabel(categoryId === 'uncategorized' ? null : categoryId)} concentrou ${formatPercent(
          share,
        )} das despesas: ${formatCurrency(amount, currency)}.`,
        action: {
          type: 'filter',
          categoryId: categoryId === 'uncategorized' ? 'uncategorized' : categoryId,
        },
      });
    }

    const recurringTotal = recurring.reduce(
      (accumulator, item) => accumulator + item.monthlyEstimate,
      0,
    );

    if (recurring.length > 0 && recurringTotal > 0) {
      insights.push({
        id: 'recurring',
        tone: 'warning',
        title: 'Possíveis recorrências',
        message: `${formatInteger(recurring.length)} ${
          recurring.length === 1 ? 'despesa recorrente' : 'despesas recorrentes'
        } somam cerca de ${formatCurrency(recurringTotal, currency)} por mês.`,
        action: null,
      });
    }

    if (summary.totalIncome > 0) {
      insights.push({
        id: 'savings-rate',
        tone:
          summary.savingsRate >= 0.2
            ? 'positive'
            : summary.savingsRate < 0
              ? 'negative'
              : 'neutral',
        title: 'Taxa de poupança',
        message:
          summary.savingsRate >= 0
            ? `Você guardou ${formatPercent(summary.savingsRate)} das receitas no período.`
            : `As despesas superaram as receitas em ${formatPercent(
                Math.abs(summary.savingsRate),
              )} do total recebido no período.`,
        action: null,
      });
    }

    const uncategorized = transactions.filter(
      (transaction) =>
        !transaction.isTransfer &&
        !transaction.isRefund &&
        !transaction.excluded &&
        transaction.categoryId === null,
    );

    if (uncategorized.length > 0) {
      insights.push({
        id: 'uncategorized',
        tone: 'warning',
        title: 'Transações sem categoria',
        message: `${formatInteger(uncategorized.length)} ${
          uncategorized.length === 1
            ? 'transação ainda não tem categoria'
            : 'transações ainda não têm categoria'
        }. Categorizar melhora os gráficos e o orçamento.`,
        action: { type: 'filter', categoryId: 'uncategorized' },
      });
    }

    const largestExpense = transactions
      .filter((transaction) => transaction.countsAsExpense)
      .sort((first, second) => Math.abs(second.amount) - Math.abs(first.amount))[0];

    if (largestExpense) {
      insights.push({
        id: 'largest-expense',
        tone: 'neutral',
        title: 'Maior despesa',
        message: `${largestExpense.merchant || largestExpense.description}: ${formatCurrency(
          Math.abs(largestExpense.amount),
          currency,
        )} em ${formatDate(largestExpense.postedAt)}.`,
        action: null,
      });
    }

    const days = daysInRange(period.from, period.to);

    if (days > 0 && summary.netExpenses > 0) {
      insights.push({
        id: 'daily-average',
        tone: 'neutral',
        title: 'Média diária',
        message: `O gasto médio foi de ${formatCurrency(
          summary.netExpenses / days,
          currency,
        )} por dia no período selecionado.`,
        action: null,
      });
    }

    return insights.slice(0, 6);
  }
}
