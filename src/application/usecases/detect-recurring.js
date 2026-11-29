import { ValidationError } from '../../core/errors.js';
import { normalizeText } from '../../core/domain/category.js';
import { toDate } from '../../core/utils/date.js';
import { addDays } from '../../core/utils/period.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const CADENCES = [
  { min: 5, max: 10, tolerance: 2, label: 'Semanal', monthlyMultiplier: 30.44 / 7 },
  { min: 12, max: 18, tolerance: 3, label: 'Quinzenal', monthlyMultiplier: 30.44 / 14 },
  { min: 25, max: 35, tolerance: 7, label: 'Mensal', monthlyMultiplier: 1 },
  { min: 55, max: 70, tolerance: 12, label: 'Bimestral', monthlyMultiplier: 0.5 },
];

/**
 * Detecta possíveis despesas recorrentes por comerciante, intervalo e
 * estabilidade de valor. O resultado é uma sugestão, não uma certeza.
 */
export class DetectRecurring {
  /**
   * @param {{ transactions: import('../../core/domain/transaction.js').Transaction[] }} input
   * @returns {Array<{
   *   merchant: string,
   *   categoryId: string|null,
   *   averageAmount: number,
   *   monthlyEstimate: number,
   *   annualEstimate: number,
   *   occurrences: number,
   *   intervalDays: number,
   *   cadence: string,
   *   nextExpectedDate: string,
   *   lastDate: string,
   *   confidence: 'low'|'medium'|'high'
   * }>}
   */
  execute({ transactions } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    /** @type {Map<string, { merchant: string, categoryId: string|null, byDate: Map<string, { total: number, count: number, categoryId: string|null }> }>} */
    const groups = new Map();

    for (const transaction of transactions) {
      if (!transaction.countsAsExpense || transaction.categoryId === 'cash') {
        continue;
      }

      const merchant = transaction.merchant || transaction.description;
      const key = normalizeText(merchant);
      const group = groups.get(key) ?? {
        merchant,
        categoryId: transaction.categoryId,
        byDate: new Map(),
      };
      const day = group.byDate.get(transaction.isoDate) ?? {
        total: 0,
        count: 0,
        categoryId: transaction.categoryId,
      };

      day.total += Math.abs(transaction.amount);
      day.count += 1;
      day.categoryId = day.categoryId ?? transaction.categoryId;
      group.byDate.set(transaction.isoDate, day);
      group.categoryId = group.categoryId ?? transaction.categoryId;
      groups.set(key, group);
    }

    const recurring = [];

    for (const group of groups.values()) {
      const days = [...group.byDate.entries()]
        .map(([date, day]) => ({ date, ...day }))
        .sort((first, second) => first.date.localeCompare(second.date));

      if (days.length < 2) {
        continue;
      }

      const intervals = [];

      for (let index = 1; index < days.length; index += 1) {
        intervals.push(daysBetween(days[index - 1].date, days[index].date));
      }

      if (intervals.some((interval) => interval <= 0)) {
        continue;
      }

      const median = medianOf(intervals);
      const cadence = CADENCES.find(
        (candidate) => median >= candidate.min && median <= candidate.max,
      );

      if (!cadence) {
        continue;
      }

      const stableInterval = intervals.every(
        (interval) => Math.abs(interval - median) <= cadence.tolerance,
      );

      if (!stableInterval) {
        continue;
      }

      const amounts = days.map((day) => day.total);
      const averageAmount = averageOf(amounts);
      const stableAmount = amounts.every(
        (amount) => Math.abs(amount - averageAmount) <= Math.max(2, averageAmount * 0.25),
      );

      if (!stableAmount) {
        continue;
      }

      const monthlyEstimate = averageAmount * cadence.monthlyMultiplier;

      recurring.push({
        merchant: group.merchant,
        categoryId: group.categoryId,
        averageAmount: roundCurrency(averageAmount),
        monthlyEstimate: roundCurrency(monthlyEstimate),
        annualEstimate: roundCurrency(monthlyEstimate * 12),
        occurrences: days.length,
        intervalDays: Math.round(median),
        cadence: cadence.label,
        nextExpectedDate: addDays(days[days.length - 1].date, Math.round(median)),
        lastDate: days[days.length - 1].date,
        confidence: days.length >= 4 ? 'high' : days.length >= 3 ? 'medium' : 'low',
      });
    }

    return recurring.sort((first, second) => second.monthlyEstimate - first.monthlyEstimate);
  }
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {number}
 */
function daysBetween(from, to) {
  const start = toDate(from);
  const end = toDate(to);

  if (!start || !end) {
    return 0;
  }

  return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function medianOf(values) {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function averageOf(values) {
  return values.reduce((accumulator, value) => accumulator + value, 0) / values.length;
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
