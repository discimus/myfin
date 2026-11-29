import { formatDate } from '../../core/utils/date.js';
import { formatTarget, isTransferCandidate } from '../../core/domain/transfer-target.js';

export const TRANSFER_DATE_TOLERANCE_DAYS = 3;

/**
 * Detecta transferências internas entre contas cadastradas.
 *
 * A regra é conservadora: os dois lados precisam ter contexto de transferência
 * (tipo OFX ou termo como TED/PIX) e precisam ter o mesmo valor absoluto, sinal
 * oposto e datas próximas. Isso evita parear um PIX com um depósito comum de
 * mesmo valor.
 */
export class DetectInternalTransfers {
  /**
   * @param {{
   *   transactions?: import('../../core/domain/transaction.js').Transaction[],
   *   accounts?: Array<{
   *     id?: string,
   *     nickname?: string,
   *     displayLabel?: string,
   *     currency?: string,
   *     bankCode?: string,
   *     branch?: string,
   *     accountNumber?: string
   *   }>,
   *   toleranceDays?: number
   * }} [input]
   * @returns {Map<string, {
   *   counterpartKey: string,
   *   counterpartAccountId: string,
   *   counterpartAccountLabel: string,
   *   counterpartTarget: { bankCode: string|null, branch: string|null, accountNumber: string, raw: string }|null,
   *   counterpartDate: string,
   *   evidence: string
   * }>}
   */
  execute({ transactions = [], accounts = [], toleranceDays = TRANSFER_DATE_TOLERANCE_DAYS } = {}) {
    const list = Array.isArray(transactions) ? transactions : [];
    const accountMap = new Map(
      (Array.isArray(accounts) ? accounts : [])
        .filter((account) => account?.id)
        .map((account) => [account.id, account]),
    );
    const toleranceMs = Math.max(0, Number(toleranceDays) || 0) * 24 * 60 * 60 * 1000;
    const candidates = list.filter(
      (transaction) =>
        transaction?.accountId &&
        accountMap.has(transaction.accountId) &&
        Number.isFinite(transaction.amount) &&
        transaction.amount !== 0 &&
        isTransferCandidate(transaction),
    );

    if (candidates.length < 2) {
      return new Map();
    }

    const buckets = new Map();

    for (const transaction of candidates) {
      const amountKey = Math.round(Math.abs(transaction.amount) * 100);

      if (!buckets.has(amountKey)) {
        buckets.set(amountKey, []);
      }

      buckets.get(amountKey).push(transaction);
    }

    const pairs = [];

    for (const bucket of buckets.values()) {
      if (bucket.length < 2) {
        continue;
      }

      const debits = bucket.filter((transaction) => transaction.amount < 0);
      const credits = bucket.filter((transaction) => transaction.amount > 0);

      for (const debit of debits) {
        for (const credit of credits) {
          if (debit.accountId === credit.accountId) {
            continue;
          }

          const debitAccount = accountMap.get(debit.accountId);
          const creditAccount = accountMap.get(credit.accountId);

          if (debitAccount?.currency !== creditAccount?.currency) {
            continue;
          }

          const distance = Math.abs(toTimestamp(debit.postedAt) - toTimestamp(credit.postedAt));

          if (distance > toleranceMs) {
            continue;
          }

          pairs.push({ debit, credit, distance });
        }
      }
    }

    pairs.sort(
      (first, second) =>
        first.distance - second.distance ||
        first.debit.isoDate.localeCompare(second.debit.isoDate) ||
        first.debit.scopedKey.localeCompare(second.debit.scopedKey) ||
        first.credit.scopedKey.localeCompare(second.credit.scopedKey),
    );

    const used = new Set();
    const matches = new Map();

    for (const pair of pairs) {
      if (used.has(pair.debit.scopedKey) || used.has(pair.credit.scopedKey)) {
        continue;
      }

      used.add(pair.debit.scopedKey);
      used.add(pair.credit.scopedKey);
      matches.set(
        pair.debit.scopedKey,
        buildMatch(pair.credit, accountMap.get(pair.credit.accountId)),
      );
      matches.set(
        pair.credit.scopedKey,
        buildMatch(pair.debit, accountMap.get(pair.debit.accountId)),
      );
    }

    return matches;
  }
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} counterpart
 * @param {Object} counterpartAccount
 * @returns {{
 *   counterpartKey: string,
 *   counterpartAccountId: string,
 *   counterpartAccountLabel: string,
 *   counterpartTarget: { bankCode: string|null, branch: string|null, accountNumber: string, raw: string }|null,
 *   counterpartDate: string,
 *   evidence: string
 * }}
 */
function buildMatch(counterpart, counterpartAccount) {
  const accountLabel =
    counterpartAccount?.nickname ||
    counterpartAccount?.displayLabel ||
    (counterpartAccount?.accountNumber
      ? `Conta ${counterpartAccount.accountNumber}`
      : counterpartAccount?.id || 'Conta cadastrada');
  const accountNumber = String(counterpartAccount?.accountNumber ?? '').trim();
  const target = accountNumber
    ? {
        bankCode: counterpartAccount?.bankCode || null,
        branch: counterpartAccount?.branch || null,
        accountNumber,
        raw: '',
      }
    : null;

  if (target) {
    target.raw = formatTarget(target);
  }

  const counterpartDate = formatDate(counterpart.postedAt);

  return {
    counterpartKey: counterpart.scopedKey,
    counterpartAccountId: String(counterpartAccount?.id ?? ''),
    counterpartAccountLabel: accountLabel,
    counterpartTarget: target,
    counterpartDate,
    evidence: `${accountLabel} · ${counterpartDate}`,
  };
}

/**
 * @param {Date|string} value
 * @returns {number}
 */
function toTimestamp(value) {
  if (value instanceof Date) {
    return value.getTime();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}
