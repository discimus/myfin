import { BankAccount } from '../../core/domain/bank-account.js';
import { Transaction } from '../../core/domain/transaction.js';

export const SESSION_VERSION = 1;

/**
 * Serializa apenas os campos base do OFX. Categorias e regras são
 * reaplicadas na leitura com as preferências atuais.
 *
 * @param {{
 *   account: BankAccount,
 *   transactions: Transaction[],
 *   savedAt?: string
 * }} session
 */
export function serializeSession({ account, transactions, savedAt = new Date().toISOString() }) {
  return {
    id: 'last',
    version: SESSION_VERSION,
    savedAt,
    account: account.toJSON(),
    transactions: transactions.map((transaction) => {
      const json = transaction.toJSON();

      return {
        amount: json.amount,
        description: json.description,
        postedAt: json.postedAt,
        type: json.type,
        id: json.id,
      };
    }),
  };
}

/**
 * @param {unknown} record
 * @returns {{
 *   account: BankAccount,
 *   transactions: Transaction[],
 *   savedAt: string
 * }|null}
 */
export function deserializeSession(record) {
  if (
    !record ||
    typeof record !== 'object' ||
    record.version !== SESSION_VERSION ||
    !record.account ||
    !Array.isArray(record.transactions) ||
    record.transactions.length === 0
  ) {
    return null;
  }

  try {
    const account = new BankAccount(record.account);
    const transactions = record.transactions.map((transaction) => new Transaction(transaction));

    return {
      account,
      transactions,
      savedAt: String(record.savedAt ?? ''),
    };
  } catch {
    return null;
  }
}
