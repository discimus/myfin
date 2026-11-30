import { normalizeText } from '../../core/domain/category.js';
import { toIsoDate } from '../../core/utils/date.js';

const DEFAULT_MINIMUM_SAMPLES = 6;
const DEFAULT_MERCHANT_MINIMUM_SAMPLES = 5;
const DEFAULT_THRESHOLD = 3.5;
const MAX_RESULTS = 5;

/**
 * Detecta despesas fora do padrão histórico usando mediana e desvio absoluto
 * mediano (MAD). A comparação é feita por categoria e por comerciante.
 *
 * O cálculo é determinístico e local. Transferências, investimentos, estornos
 * e transações fora do resumo não entram como candidatas.
 */
export class DetectAnomalies {
  /**
   * @param {{
   *   transactions?: import('../../core/domain/transaction.js').Transaction[],
   *   baselineTransactions?: import('../../core/domain/transaction.js').Transaction[],
   *   minimumSamples?: number,
   *   merchantMinimumSamples?: number,
   *   threshold?: number,
   *   limit?: number
   * }} [input]
   * @returns {Array<{
   *   transaction: import('../../core/domain/transaction.js').Transaction,
   *   merchant: string,
   *   categoryId: string|null,
   *   amount: number,
   *   date: string,
   *   score: number,
   *   median: number,
   *   baselineCount: number,
   *   basis: 'category'|'merchant'
   * }>}
   */
  execute({
    transactions = [],
    baselineTransactions = [],
    minimumSamples = DEFAULT_MINIMUM_SAMPLES,
    merchantMinimumSamples = DEFAULT_MERCHANT_MINIMUM_SAMPLES,
    threshold = DEFAULT_THRESHOLD,
    limit = MAX_RESULTS,
  } = {}) {
    const current = Array.isArray(transactions) ? transactions.filter(isCandidate) : [];
    const baseline = Array.isArray(baselineTransactions)
      ? baselineTransactions.filter(isCandidate)
      : [];

    if (current.length === 0 || baseline.length === 0) {
      return [];
    }

    const categoryStats = buildStats(
      baseline,
      (transaction) => transaction.categoryId ?? 'uncategorized',
      Math.max(2, Number(minimumSamples) || DEFAULT_MINIMUM_SAMPLES),
    );
    const merchantStats = buildStats(
      baseline,
      (transaction) => normalizeText(transaction.merchant || transaction.description),
      Math.max(2, Number(merchantMinimumSamples) || DEFAULT_MERCHANT_MINIMUM_SAMPLES),
    );
    const found = new Map();

    for (const transaction of current) {
      const categoryKey = transaction.categoryId ?? 'uncategorized';
      const merchantKey = normalizeText(transaction.merchant || transaction.description);

      evaluate(found, transaction, categoryStats.get(categoryKey), threshold, 'category');
      evaluate(found, transaction, merchantStats.get(merchantKey), threshold, 'merchant');
    }

    return [...found.values()]
      .sort((first, second) => second.score - first.score)
      .slice(0, Math.max(1, Number(limit) || MAX_RESULTS));
  }
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {boolean}
 */
function isCandidate(transaction) {
  return Boolean(
    transaction &&
    transaction.countsAsExpense &&
    !transaction.isTransfer &&
    !transaction.isRefund &&
    Number.isFinite(transaction.amount) &&
    transaction.amount < 0,
  );
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @param {(transaction: import('../../core/domain/transaction.js').Transaction) => string} keyOf
 * @param {number} minimumSamples
 * @returns {Map<string, { median: number, dispersion: number, count: number }>}
 */
function buildStats(transactions, keyOf, minimumSamples) {
  const groups = new Map();

  for (const transaction of transactions) {
    const key = keyOf(transaction);

    if (!key) {
      continue;
    }

    const amount = Math.abs(transaction.amount);
    const values = groups.get(key) ?? [];

    values.push(amount);
    groups.set(key, values);
  }

  const stats = new Map();

  for (const [key, values] of groups) {
    if (values.length < minimumSamples) {
      continue;
    }

    const median = medianOf(values);
    const mad = medianOf(values.map((value) => Math.abs(value - median)));
    // Quando não há dispersão, usa uma escala mínima para não dividir por zero.
    const dispersion = mad > 0 ? mad : Math.max(median * 0.05, 1);

    stats.set(key, { median, dispersion, count: values.length });
  }

  return stats;
}

/**
 * @param {Map<string, Object>} found
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @param {{ median: number, dispersion: number, count: number }|undefined} stats
 * @param {number} threshold
 * @param {'category'|'merchant'} basis
 */
function evaluate(found, transaction, stats, threshold, basis) {
  if (!stats) {
    return;
  }

  const amount = Math.abs(transaction.amount);
  const score = (0.6745 * (amount - stats.median)) / stats.dispersion;

  if (!Number.isFinite(score) || score < threshold) {
    return;
  }

  const key = transaction.scopedKey;
  const current = found.get(key);

  if (current && current.score >= score) {
    return;
  }

  found.set(key, {
    transaction,
    merchant: transaction.merchant || transaction.description,
    categoryId: transaction.categoryId,
    amount: roundCurrency(amount),
    date: toIsoDate(transaction.postedAt),
    score: round(score, 1),
    median: roundCurrency(stats.median),
    baselineCount: stats.count,
    basis,
  });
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
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * @param {number} value
 * @param {number} digits
 * @returns {number}
 */
function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
