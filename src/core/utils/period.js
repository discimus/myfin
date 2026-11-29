import { formatMonth, toDate, toIsoDate } from './date.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {string} isoDate
 * @returns {string}
 */
export function startOfMonth(isoDate) {
  return `${isoDate.slice(0, 7)}-01`;
}

/**
 * @param {string} isoDate
 * @returns {string}
 */
export function endOfMonth(isoDate) {
  const date = toDate(`${isoDate.slice(0, 7)}-01`);

  if (!date) {
    return isoDate;
  }

  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));

  return toIsoDate(end);
}

/**
 * @param {string} isoDate
 * @param {number} months
 * @returns {string}
 */
export function addMonths(isoDate, months) {
  const date = toDate(`${isoDate.slice(0, 7)}-01`);

  if (!date) {
    return isoDate;
  }

  return toIsoDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1)));
}

/**
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addDays(isoDate, days) {
  const date = toDate(isoDate);

  if (!date) {
    return isoDate;
  }

  return toIsoDate(new Date(date.getTime() + days * DAY_MS));
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {number}
 */
export function daysInRange(from, to) {
  const start = toDate(from);
  const end = toDate(to);

  if (!start || !end || start > end) {
    return 0;
  }

  return Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
}

/**
 * @param {string} isoDate
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function isWithinRange(isoDate, from, to) {
  return isoDate >= from && isoDate <= to;
}

/**
 * Janela imediatamente anterior, com a mesma quantidade de dias.
 *
 * @param {{ from: string, to: string }} period
 * @returns {{ from: string, to: string }}
 */
export function previousRange({ from, to }) {
  const days = daysInRange(from, to);
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(Math.max(days, 1) - 1));

  return { from: previousFrom, to: previousTo };
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function periodLabel(from, to) {
  const start = toDate(from);
  const end = toDate(to);

  if (!start || !end) {
    return 'Período personalizado';
  }

  if (from === to) {
    return toIsoDate(start);
  }

  if (from === startOfMonth(to) && to === endOfMonth(to)) {
    return formatMonth(to);
  }

  return `${formatMonth(from)} a ${formatMonth(to)}`;
}

/**
 * @param {{ from: string, to: string, label?: string, id?: string, compare?: boolean }} period
 * @returns {{ from: string, to: string, label: string, id: string, compare: boolean }}
 */
export function normalizePeriod(period) {
  return {
    from: period.from,
    to: period.to,
    label: period.label ?? periodLabel(period.from, period.to),
    id: period.id ?? 'custom',
    compare: period.compare ?? false,
  };
}
