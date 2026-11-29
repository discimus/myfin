/**
 * Remove dados de demonstração que tenham sido gravados no ledger real por
 * versões antigas. Importações demo, transações, snapshots, logs e contas
 * órfãs são removidos; dados reais são preservados.
 */
export class PurgeDemoData {
  #repository;

  /**
   * @param {{
   *   repository: import('../../core/ports/ledger-repository.js').LedgerRepository
   * }} options
   */
  constructor({ repository }) {
    this.#repository = repository;
  }

  /**
   * @returns {Promise<{
   *   removedImports: number,
   *   removedAccounts: number,
   *   removedLogs: number,
   *   removedAccountIds: string[]
   * }>}
   */
  async execute() {
    const before = await this.#repository.load();
    const demoAccountIds = new Set(
      before.accounts
        .filter(
          (account) =>
            comparableDigits(account.bankCode) === '1' &&
            comparableDigits(account.branch) === '1' &&
            comparableDigits(account.accountNumber) === '123456',
        )
        .map((account) => account.id),
    );
    const demoImports = before.imports.filter(
      (record) =>
        record.source === 'demo' ||
        (record.source === 'ofx' &&
          record.fileName === 'exemplo.ofx' &&
          demoAccountIds.has(record.accountId)),
    );
    const demoImportIds = new Set(demoImports.map((record) => record.id));
    const demoLogs = before.importLogs.filter(
      (log) => log.source === 'demo' || (log.importId && demoImportIds.has(log.importId)),
    );

    if (demoImports.length === 0 && demoLogs.length === 0) {
      return {
        removedImports: 0,
        removedAccounts: 0,
        removedLogs: 0,
        removedAccountIds: [],
      };
    }

    const affectedAccountIds = new Set(demoImports.map((record) => record.accountId));

    for (const record of demoImports) {
      await this.#repository.deleteImport(record.id);
    }

    for (const log of demoLogs) {
      await this.#repository.deleteImportLog(log.id);
    }

    const after = await this.#repository.load();
    const removedAccountIds = [];

    for (const accountId of affectedAccountIds) {
      const account = after.accounts.find((candidate) => candidate.id === accountId);

      if (!account) {
        continue;
      }

      const hasImports = after.imports.some((record) => record.accountId === accountId);
      const hasTransactions = after.importTransactions.some(
        (record) => record.accountId === accountId,
      );
      const hasSnapshots = after.snapshots.some((snapshot) => snapshot.accountId === accountId);

      if (!hasImports && !hasTransactions && !hasSnapshots) {
        await this.#repository.deleteAccount(accountId);
        removedAccountIds.push(accountId);
      }
    }

    return {
      removedImports: demoImports.length,
      removedAccounts: removedAccountIds.length,
      removedLogs: demoLogs.length,
      removedAccountIds,
    };
  }
}

/**
 * @param {string|null|undefined} value
 * @returns {string}
 */
function comparableDigits(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.replace(/^0+/, '') || digits;
}
