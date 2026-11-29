import { ValidationError } from '../errors.js';
import { toDate, toIsoDate } from '../utils/date.js';
import { parseDecimal } from '../utils/number.js';

export const SNAPSHOT_SOURCES = new Set(['manual', 'ofx-ledger', 'reconciled']);

/**
 * Um saldo conhecido em uma data. Snapshots são a base do saldo da conta:
 * o saldo em uma data é o snapshot mais recente até ela mais as transações
 * posteriores. O "saldo inicial" é apenas o primeiro snapshot manual.
 */
export class BalanceSnapshot {
  /**
   * @param {{
   *   id?: string,
   *   accountId: string,
   *   date: string|Date,
   *   amount: number|string,
   *   source?: 'manual'|'ofx-ledger'|'reconciled',
   *   importId?: string|null,
   *   createdAt?: string
   * }} input
   */
  constructor({ id, accountId, date, amount, source = 'manual', importId = null, createdAt }) {
    const parsedDate = toDate(date);
    const parsedAmount = parseDecimal(amount);

    if (!accountId) {
      throw new ValidationError('O snapshot precisa estar vinculado a uma conta.');
    }

    if (!parsedDate) {
      throw new ValidationError('O snapshot possui uma data inválida.');
    }

    if (!Number.isFinite(parsedAmount)) {
      throw new ValidationError('O snapshot possui um saldo inválido.');
    }

    this.id =
      id ??
      `snap-${String(accountId)}-${toIsoDate(parsedDate)}-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
    this.accountId = String(accountId);
    this.date = toIsoDate(parsedDate);
    this.amount = roundMoney(parsedAmount);
    this.source = SNAPSHOT_SOURCES.has(source) ? source : 'manual';
    this.importId = importId ? String(importId) : null;
    this.createdAt = createdAt ?? new Date().toISOString();

    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id,
      accountId: this.accountId,
      date: this.date,
      amount: this.amount,
      source: this.source,
      importId: this.importId,
      createdAt: this.createdAt,
    };
  }
}

/**
 * Calcula o saldo de uma conta em uma data usando snapshots e transações.
 *
 * Regra: o snapshot vale para o fim do dia. Só entram transações com data
 * posterior ao snapshot e anterior ou igual à data consultada. Sem snapshot,
 * o saldo é a soma de todas as transações até a data (não conciliado).
 *
 * @param {{
 *   snapshots?: Array<BalanceSnapshot|{date: string, amount: number}>,
 *   transactions?: Array<{postedAt?: Date|string, isoDate?: string, amount: number}>,
 *   date?: string|Date
 * }} input
 * @returns {{
 *   amount: number,
 *   date: string,
 *   reconciled: boolean,
 *   snapshot: BalanceSnapshot|{date: string, amount: number}|null
 * }}
 */
export function calculateBalanceAt({ snapshots = [], transactions = [], date } = {}) {
  const targetDate = date ? toIsoDate(date) : latestDate(transactions, snapshots);
  const validSnapshots = [...snapshots]
    .map((snapshot) => ({
      snapshot,
      date: toIsoDate(snapshot?.date),
      amount: Number(snapshot?.amount),
    }))
    .filter(
      (candidate) =>
        candidate.date && candidate.date <= targetDate && Number.isFinite(candidate.amount),
    )
    .sort((first, second) => first.date.localeCompare(second.date));

  const base = validSnapshots[validSnapshots.length - 1] ?? null;
  const startDate = base?.date ?? '';
  const transactionsAfter = transactions.filter((transaction) => {
    const transactionDate = toIsoDate(transaction?.isoDate ?? transaction?.postedAt);

    if (!transactionDate || transactionDate > targetDate) {
      return false;
    }

    return !startDate || transactionDate > startDate;
  });
  const amount =
    (base?.amount ?? 0) +
    transactionsAfter.reduce((sum, item) => {
      const value = Number(item?.amount);

      return Number.isFinite(value) ? sum + value : sum;
    }, 0);

  return {
    amount: roundMoney(amount),
    date: targetDate,
    reconciled: Boolean(base),
    snapshot: base?.snapshot ?? null,
  };
}

/**
 * Compara o saldo calculado com o saldo informado pelo banco.
 *
 * @param {{
 *   snapshots?: Array,
 *   transactions?: Array,
 *   ledgerBalance: number|string,
 *   ledgerDate: string|Date
 * }} input
 * @returns {{ expected: number, reported: number, delta: number, reconciled: boolean }}
 */
export function reconcileLedgerBalance({
  snapshots = [],
  transactions = [],
  ledgerBalance,
  ledgerDate,
}) {
  const reported = roundMoney(Number(ledgerBalance));
  const expected = calculateBalanceAt({
    snapshots,
    transactions,
    date: ledgerDate,
  }).amount;

  return {
    expected,
    reported,
    delta: roundMoney(reported - expected),
    reconciled: Math.abs(reported - expected) < 0.01,
  };
}

/**
 * @param {Array} transactions
 * @param {Array} snapshots
 * @returns {string}
 */
function latestDate(transactions, snapshots) {
  const dates = [
    ...transactions.map((transaction) => toIsoDate(transaction?.isoDate ?? transaction?.postedAt)),
    ...snapshots.map((snapshot) => toIsoDate(snapshot?.date)),
  ].filter(Boolean);

  dates.sort();

  return dates[dates.length - 1] ?? toIsoDate(new Date());
}

/**
 * @param {number} value
 * @returns {number}
 */
export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}
