import { ValidationError } from '../../core/errors.js';
import { FinancialSummary } from '../../core/domain/financial-summary.js';
import { isWithinRange, previousRange } from '../../core/utils/period.js';
import { DetectRecurring } from './detect-recurring.js';
import { GenerateInsights } from './generate-insights.js';
import { GenerateReports } from './generate-reports.js';
import { ComparePeriods } from './compare-periods.js';

/**
 * Orquestra o período selecionado, comparação, gráficos, recorrências e
 * insights. É a única camada que a view precisa consultar para renderizar
 * o painel financeiro.
 */
export class BuildDashboard {
  /**
   * @param {{
   *   generateReports?: GenerateReports,
   *   detectRecurring?: DetectRecurring,
   *   generateInsights?: GenerateInsights
   * }} [dependencies]
   */
  constructor({
    generateReports = new GenerateReports(),
    detectRecurring = new DetectRecurring(),
    generateInsights = new GenerateInsights(),
    comparePeriods = new ComparePeriods(),
  } = {}) {
    this.generateReports = generateReports;
    this.detectRecurring = detectRecurring;
    this.generateInsights = generateInsights;
    this.comparePeriods = comparePeriods;
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   period: {
   *     from: string,
   *     to: string,
   *     label?: string,
   *     compare?: boolean,
   *     previous?: { from: string, to: string }|null
   *   },
   *   currency?: string
   * }} input
   */
  execute({ transactions, period, currency = 'BRL' } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    if (!period?.from || !period?.to || period.from > period.to) {
      throw new ValidationError('O período selecionado é inválido.');
    }

    const currentTransactions = transactions.filter((transaction) =>
      isWithinRange(transaction.isoDate, period.from, period.to),
    );
    const comparisonRange = period.compare ? (period.previous ?? previousRange(period)) : null;
    const previousTransactions = comparisonRange
      ? transactions.filter((transaction) =>
          isWithinRange(transaction.isoDate, comparisonRange.from, comparisonRange.to),
        )
      : [];
    const summary = FinancialSummary.fromTransactions(currentTransactions, { currency });
    const previousSummary = comparisonRange
      ? FinancialSummary.fromTransactions(previousTransactions, { currency })
      : null;
    const reports = this.generateReports.execute({
      transactions: currentTransactions,
      allTransactions: transactions,
      period,
      summary,
    });
    const recurring = this.detectRecurring.execute({ transactions });
    const insights = this.generateInsights.execute({
      transactions: currentTransactions,
      allTransactions: transactions,
      summary,
      previousSummary,
      recurring,
      period,
    });
    const comparison = this.comparePeriods.execute({
      currentTransactions,
      previousTransactions,
      currency,
    });

    return {
      period: {
        ...period,
        label: period.label ?? `${period.from} a ${period.to}`,
        compare: Boolean(period.compare),
      },
      transactions: currentTransactions,
      previousTransactions,
      summary,
      previousSummary,
      reports,
      recurring,
      insights,
      comparison,
      currency,
    };
  }
}
