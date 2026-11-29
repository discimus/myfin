import { calculateBalanceAt } from './balance-snapshot.js';
import { addDays, addMonths, daysInRange, endOfMonth } from '../utils/period.js';

const DAILY_LIMIT_DAYS = 183;

/**
 * Monta a evolução do saldo de uma conta para o período selecionado.
 * Períodos curtos usam pontos diários; períodos longos usam o fim de cada
 * mês. O saldo sempre considera o snapshot mais recente e todas as
 * transações posteriores, não apenas as transações do período.
 *
 * @param {{
 *   snapshots?: Array<{ date: string, amount: number }>,
 *   transactions?: Array<{ postedAt?: Date|string, isoDate?: string, amount: number }>,
 *   period: { from: string, to: string }
 * }} input
 * @returns {{
 *   labels: string[],
 *   balances: number[],
 *   granularity: 'day'|'month'
 * }}
 */
export function buildBalanceSeries({ snapshots = [], transactions = [], period } = {}) {
  const from = period?.from;
  const to = period?.to;

  if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
    return { labels: [], balances: [], granularity: 'day' };
  }

  const days = daysInRange(from, to);
  const granularity = days <= DAILY_LIMIT_DAYS ? 'day' : 'month';
  const labels = granularity === 'day' ? dailyDates(from, days) : monthlyDates(from, to);
  const balances = labels.map(
    (date) =>
      calculateBalanceAt({
        snapshots,
        transactions,
        date,
      }).amount,
  );

  return { labels, balances, granularity };
}

/**
 * Soma séries de contas diferentes. Usado apenas quando todas as contas
 * compartilham a mesma moeda.
 *
 * @param {Array<{ labels: string[], balances: number[], granularity: 'day'|'month' }>} series
 * @returns {{ labels: string[], balances: number[], granularity: 'day'|'month' }}
 */
export function combineBalanceSeries(series) {
  const valid = (series ?? []).filter((item) => item?.labels?.length > 0);

  if (valid.length === 0) {
    return { labels: [], balances: [], granularity: 'day' };
  }

  const labels = valid[0].labels;
  const balances = labels.map((_label, index) =>
    roundCurrency(valid.reduce((sum, item) => sum + (Number(item.balances[index]) || 0), 0)),
  );

  return {
    labels,
    balances,
    granularity: valid[0].granularity,
  };
}

/**
 * @param {string} from
 * @param {number} days
 * @returns {string[]}
 */
function dailyDates(from, days) {
  return Array.from({ length: Math.max(days, 1) }, (_value, index) => addDays(from, index));
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {string[]}
 */
function monthlyDates(from, to) {
  const dates = [from];
  let cursor = endOfMonth(from);

  while (cursor <= to) {
    if (cursor !== dates[dates.length - 1]) {
      dates.push(cursor);
    }

    const next = endOfMonth(addMonths(cursor, 1));

    if (next === cursor) {
      break;
    }

    cursor = next;
  }

  if (dates[dates.length - 1] !== to) {
    dates.push(to);
  }

  return dates;
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''));
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
