import { Account, accountFingerprint, suggestedAccountName } from '../../core/domain/account.js';
import { ValidationError } from '../../core/errors.js';

export const MAX_BATCH_FILES = 20;
export const MAX_BATCH_BYTES = 50 * 1024 * 1024;

/**
 * Caso de uso: valida e prepara um lote de extratos antes da revisão.
 *
 * Cada arquivo é interpretado isoladamente para que um erro não impeça a
 * importação dos demais. O resultado contém itens prontos, duplicados e com
 * erro, além dos grupos de conta usados pela revisão.
 */
export class PrepareImportBatch {
  #parseOfxFile;
  #maxFiles;
  #maxBytes;

  /**
   * @param {{
   *   parseOfxFile: { execute: (file: Object) => Promise<Object> },
   *   maxFiles?: number,
   *   maxBytes?: number
   * }} options
   */
  constructor({ parseOfxFile, maxFiles = MAX_BATCH_FILES, maxBytes = MAX_BATCH_BYTES }) {
    if (!parseOfxFile || typeof parseOfxFile.execute !== 'function') {
      throw new ValidationError('O caso de uso de parsing é obrigatório.');
    }

    this.#parseOfxFile = parseOfxFile;
    this.#maxFiles = maxFiles;
    this.#maxBytes = maxBytes;
  }

  /**
   * Valida quantidade e tamanho total antes de ler qualquer arquivo.
   *
   * @param {File[]} files
   * @returns {{ valid: true }|{ valid: false, message: string }}
   */
  validate(files) {
    if (!Array.isArray(files) || files.length === 0) {
      return { valid: false, message: 'Selecione ao menos um arquivo OFX.' };
    }

    if (files.length > this.#maxFiles) {
      return {
        valid: false,
        message: `Selecione no máximo ${this.#maxFiles} arquivos por vez.`,
      };
    }

    const totalBytes = files.reduce((sum, file) => sum + (Number(file?.size) || 0), 0);

    if (totalBytes > this.#maxBytes) {
      return {
        valid: false,
        message: `O lote excede o limite total de ${formatMegabytes(this.#maxBytes)}.`,
      };
    }

    return { valid: true };
  }

  /**
   * @param {File[]} files
   * @param {{
   *   accounts?: Array<Object>,
   *   imports?: Array<Object>,
   *   importTransactions?: Array<Object>
   * }} [context]
   * @returns {Promise<{ items: Array<Object>, groups: Array<Object> }>}
   */
  async execute(files, { accounts = [], imports = [], importTransactions = [] } = {}) {
    const validation = this.validate(files);

    if (!validation.valid) {
      throw new ValidationError(validation.message);
    }

    const parsed = [];

    for (const file of files) {
      const startedAt = now();

      try {
        const result = await this.#parseOfxFile.execute(file);
        parsed.push({
          file,
          result,
          durationMs: elapsed(startedAt),
          error: null,
        });
      } catch (error) {
        parsed.push({
          file,
          result: null,
          durationMs: elapsed(startedAt),
          error,
        });
      }
    }

    return this.#build(parsed, { accounts, imports, importTransactions });
  }

  /**
   * @param {Array<{ file: Object, result: Object|null, durationMs: number, error: unknown }>} parsed
   * @param {{
   *   accounts: Array<Object>,
   *   imports: Array<Object>,
   *   importTransactions: Array<Object>
   * }} context
   * @returns {{ items: Array<Object>, groups: Array<Object> }}
   */
  #build(parsed, { accounts, imports, importTransactions }) {
    const items = [];
    const groups = new Map();
    const seenHashes = new Set();

    for (const [index, entry] of parsed.entries()) {
      const item = {
        id: `batch-item-${index}`,
        fileName: entry.file.name,
        size: Number(entry.file.size) || 0,
        durationMs: entry.durationMs,
        status: 'error',
        result: entry.result,
        reason: null,
        message: null,
        groupKey: null,
        historyDuplicates: 0,
        duplicateImport: null,
        error: entry.error,
      };

      if (entry.error) {
        item.reason = 'parse-error';
        items.push(item);
        continue;
      }

      const result = entry.result;
      const existingAccount = findAccount(accounts, result.account);
      const draft = Account.fromBankAccount(result.account);
      const groupKey = `${draft.fingerprint}|${draft.currency}`;
      const hashKey = result.fileHash ? `${groupKey}|${result.fileHash}` : null;
      item.groupKey = groupKey;

      const existingImport =
        existingAccount && result.fileHash
          ? imports.find(
              (record) =>
                record.accountId === existingAccount.id && record.fileHash === result.fileHash,
            )
          : null;

      if (existingImport) {
        item.status = 'duplicate';
        item.reason = 'duplicate-history';
        item.duplicateImport = existingImport;
        item.historyDuplicates = countHistoryDuplicates(
          importTransactions,
          existingAccount.id,
          result.transactions,
        );
        items.push(item);
        continue;
      }

      if (hashKey && seenHashes.has(hashKey)) {
        item.status = 'duplicate';
        item.reason = 'duplicate-batch';
        items.push(item);
        continue;
      }

      if (hashKey) {
        seenHashes.add(hashKey);
      }

      item.status = 'ready';
      items.push(item);

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          key: groupKey,
          existing: Boolean(existingAccount),
          accountId: existingAccount?.id ?? draft.id,
          displayLabel: existingAccount?.displayLabel ?? draft.displayLabel,
          accountData: existingAccount?.toJSON() ?? draft.toJSON(),
          nickname: existingAccount?.nickname ?? suggestedAccountName(result.account),
          openingDate: previousDay(earliestDate(result.transactions)),
          openingBalance: null,
          items: [],
        });
      }

      const group = groups.get(groupKey);
      const earliest = earliestDate(result.transactions);

      if (earliest && (!group.openingDate || previousDay(earliest) < group.openingDate)) {
        group.openingDate = previousDay(earliest);
      }

      group.items.push(item);
    }

    return { items, groups: [...groups.values()] };
  }
}

/**
 * @param {Array<Object>} accounts
 * @param {import('../../core/domain/bank-account.js').BankAccount} bankAccount
 * @returns {Object|null}
 */
function findAccount(accounts, bankAccount) {
  const fingerprint = accountFingerprint(bankAccount);

  return (
    accounts.find(
      (account) =>
        accountFingerprint(account) === fingerprint && account.currency === bankAccount.currency,
    ) ?? null
  );
}

/**
 * @param {Array<Object>} importTransactions
 * @param {string|null} accountId
 * @param {Array<{ id?: string }>} transactions
 * @returns {number}
 */
function countHistoryDuplicates(importTransactions, accountId, transactions) {
  if (!accountId) {
    return 0;
  }

  const known = new Set(
    importTransactions
      .filter((record) => record.accountId === accountId && record.fitid)
      .map((record) => record.fitid),
  );

  return transactions.filter((transaction) => transaction.id && known.has(transaction.id)).length;
}

/**
 * @param {Array<{ isoDate?: string }>} transactions
 * @returns {string|null}
 */
function earliestDate(transactions) {
  const dates = transactions
    .map((transaction) => transaction.isoDate)
    .filter(Boolean)
    .sort();

  return dates[0] ?? null;
}

/**
 * @param {string|null} isoDate
 * @returns {string}
 */
function previousDay(isoDate) {
  if (!isoDate) {
    return '';
  }

  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);

  return date.toISOString().slice(0, 10);
}

/**
 * @param {number} bytes
 * @returns {string}
 */
function formatMegabytes(bytes) {
  const megabytes = Math.round((bytes / (1024 * 1024)) * 10) / 10;

  return `${megabytes} MB`;
}

/**
 * @returns {number}
 */
function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}

/**
 * @param {number} startedAt
 * @returns {number}
 */
function elapsed(startedAt) {
  return Math.max(0, Math.round(now() - startedAt));
}
