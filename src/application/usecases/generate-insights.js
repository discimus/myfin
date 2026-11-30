import { ValidationError } from '../../core/errors.js';
import { getCategoryLabel, normalizeText } from '../../core/domain/category.js';
import { formatDate, toIsoDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger, formatPercent } from '../../core/utils/number.js';
import { daysInRange } from '../../core/utils/period.js';
import { DetectAnomalies } from './detect-anomalies.js';

const UPCOMING_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Gera insights curtos, neutros e acionáveis sobre o período analisado.
 * Não emite conselho financeiro nem recomenda investimentos.
 */
export class GenerateInsights {
  /**
   * @param {{ detectAnomalies?: DetectAnomalies }} [dependencies]
   */
  constructor({ detectAnomalies = new DetectAnomalies() } = {}) {
    this.detectAnomalies = detectAnomalies;
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   allTransactions?: import('../../core/domain/transaction.js').Transaction[],
   *   summary: import('../../core/domain/financial-summary.js').FinancialSummary,
   *   previousSummary?: import('../../core/domain/financial-summary.js').FinancialSummary|null,
   *   recurring?: Array<{
   *     merchant?: string,
   *     monthlyEstimate: number,
   *     annualEstimate?: number,
   *     averageAmount?: number,
   *     nextExpectedDate?: string
   *   }>,
   *   period: { from: string, to: string },
   *   today?: Date
   * }} input
   * @returns {Array<{
   *   id: string,
   *   tone: 'positive'|'negative'|'neutral'|'warning',
   *   title: string,
   *   message: string,
   *   action: { type: 'filter', categoryId: string|null }|null
   * }>}
   */
  execute({
    transactions,
    allTransactions = transactions,
    summary,
    previousSummary = null,
    recurring = [],
    period,
    today = new Date(),
  } = {}) {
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
          priority: 90,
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
        priority: 60,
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
    const recurringAnnual = recurring.reduce(
      (accumulator, item) => accumulator + (item.annualEstimate ?? item.monthlyEstimate * 12),
      0,
    );

    if (recurring.length > 0 && recurringTotal > 0) {
      insights.push({
        id: 'recurring',
        priority: 70,
        tone: 'warning',
        title: 'Possíveis recorrências',
        message: `${formatInteger(recurring.length)} ${
          recurring.length === 1 ? 'despesa recorrente' : 'despesas recorrentes'
        } somam cerca de ${formatCurrency(recurringTotal, currency)} por mês (${formatCurrency(
          recurringAnnual,
          currency,
        )} por ano).`,
        action: null,
      });
    }

    const upcomingFrom = toIsoDate(today);
    const upcomingLimit = toIsoDate(new Date(today.getTime() + UPCOMING_WINDOW_DAYS * DAY_MS));
    const upcoming = recurring
      .filter(
        (item) =>
          item.nextExpectedDate &&
          item.nextExpectedDate >= upcomingFrom &&
          item.nextExpectedDate <= upcomingLimit,
      )
      .sort((first, second) => first.nextExpectedDate.localeCompare(second.nextExpectedDate));

    if (upcoming.length > 0) {
      const next = upcoming[0];
      const amount = Number.isFinite(next.averageAmount)
        ? next.averageAmount
        : next.monthlyEstimate;
      const extra =
        upcoming.length > 1
          ? ` Mais ${formatInteger(upcoming.length - 1)} nos próximos ${UPCOMING_WINDOW_DAYS} dias.`
          : '';

      insights.push({
        id: 'upcoming-recurring',
        priority: 75,
        tone: 'neutral',
        title: 'Próxima recorrência',
        message: `${next.merchant ?? 'Despesa recorrente'}: ${formatCurrency(
          amount,
          currency,
        )} em ${formatDate(next.nextExpectedDate)}.${extra}`,
        action: null,
      });
    }

    if (summary.totalIncome > 0) {
      insights.push({
        id: 'savings-rate',
        priority: 50,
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

    const netInvested = Number.isFinite(summary.netInvested) ? summary.netInvested : 0;

    if (netInvested !== 0) {
      const investmentRate = Number.isFinite(summary.investmentRate) ? summary.investmentRate : 0;
      const rateLabel =
        netInvested > 0 && investmentRate > 0 ? ` (${formatPercent(investmentRate)} da renda)` : '';

      insights.push({
        id: 'investments',
        priority: 55,
        tone: netInvested > 0 ? 'positive' : 'neutral',
        title: netInvested > 0 ? 'Investido no período' : 'Resgates de investimentos',
        message:
          netInvested > 0
            ? `Você direcionou ${formatCurrency(netInvested, currency)} para investimentos${rateLabel}.`
            : `Você resgatou ${formatCurrency(Math.abs(netInvested), currency)} de investimentos no período.`,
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
        priority: 100,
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

    const anomalies = this.detectAnomalies.execute({
      transactions,
      baselineTransactions: allTransactions.filter(
        (transaction) => transaction.isoDate < period.from,
      ),
    });

    if (anomalies.length > 0) {
      const top = anomalies[0];
      const ratio = top.median > 0 ? top.amount / top.median : null;
      const ratioLabel = ratio
        ? `, ${ratio.toFixed(1).replace('.', ',')}x a mediana histórica`
        : '';

      insights.push({
        id: 'unusual-expenses',
        priority: 95,
        tone: 'warning',
        title: 'Gastos fora do padrão',
        message: `${formatInteger(anomalies.length)} ${
          anomalies.length === 1 ? 'despesa fugiu' : 'despesas fugiram'
        } do padrão histórico. A maior foi ${top.merchant}: ${formatCurrency(
          top.amount,
          currency,
        )} em ${formatDate(top.date)}${ratioLabel}.`,
        action: { type: 'filter', categoryId: top.categoryId ?? 'uncategorized' },
      });
    }

    const largestExpense = transactions
      .filter((transaction) => transaction.countsAsExpense)
      .sort((first, second) => Math.abs(second.amount) - Math.abs(first.amount))[0];

    if (largestExpense) {
      insights.push({
        id: 'largest-expense',
        priority: 30,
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
        priority: 20,
        tone: 'neutral',
        title: 'Média diária',
        message: `O gasto médio foi de ${formatCurrency(
          summary.netExpenses / days,
          currency,
        )} por dia no período selecionado.`,
        action: null,
      });
    }

    const merchantTotals = new Map();

    for (const transaction of transactions) {
      if (!transaction.countsAsExpense) {
        continue;
      }

      const label = transaction.merchant || transaction.description;
      const key = normalizeText(label);
      const current = merchantTotals.get(key) ?? { label, amount: 0, count: 0 };
      current.amount += Math.abs(transaction.amount);
      current.count += 1;
      merchantTotals.set(key, current);
    }

    const topMerchant = [...merchantTotals.values()].sort(
      (first, second) => second.amount - first.amount,
    )[0];

    if (topMerchant && topMerchant.count >= 2) {
      insights.push({
        id: 'top-merchant',
        priority: 40,
        tone: 'neutral',
        title: 'Comerciante frequente',
        message: `${topMerchant.label} somou ${formatCurrency(
          topMerchant.amount,
          currency,
        )} em ${formatInteger(topMerchant.count)} compras no período.`,
        action: null,
      });
    }

    const todayIso = toIsoDate(today);
    const monthKey = period.from.slice(0, 7);
    const isCurrentMonth =
      monthKey === period.to.slice(0, 7) &&
      monthKey === todayIso.slice(0, 7) &&
      todayIso >= period.from &&
      todayIso <= period.to;

    if (isCurrentMonth && summary.netExpenses > 0) {
      const elapsedDays = daysInRange(period.from, todayIso);
      const totalDays = daysInRange(period.from, period.to);

      if (elapsedDays >= 3 && elapsedDays < totalDays) {
        const dailyAverage = summary.netExpenses / elapsedDays;
        const projected = dailyAverage * totalDays;

        insights.push({
          id: 'month-projection',
          priority: 80,
          tone: 'neutral',
          title: 'Projeção do mês',
          message: `No ritmo atual (${formatCurrency(
            dailyAverage,
            currency,
          )} por dia), o mês deve fechar em cerca de ${formatCurrency(
            projected,
            currency,
          )}. Projeção simples, baseada na média diária.`,
          action: null,
        });
      }
    }

    return insights
      .sort((first, second) => second.priority - first.priority)
      .slice(0, 6)
      .map(({ priority: _priority, ...insight }) => insight);
  }
}
