/**
 * Porta do ledger local multi-conta. O repositório é responsável por
 * persistir contas, importações, transações importadas e snapshots de saldo
 * de forma atômica, sem expor detalhes de IndexedDB à aplicação.
 */
export class LedgerRepository {
  /**
   * @returns {Promise<{
   *   accounts: Array<Object>,
   *   imports: Array<Object>,
   *   importTransactions: Array<Object>,
   *   snapshots: Array<Object>
   * }>}
   */
  async load() {
    throw new Error('LedgerRepository.load não implementado.');
  }

  /**
   * @param {{
   *   account: Object,
   *   importRecord: Object,
   *   transactions: Array<Object>,
   *   snapshots?: Array<Object>
   * }} _input
   * @returns {Promise<void>}
   */
  async saveImport(_input) {
    throw new Error('LedgerRepository.saveImport não implementado.');
  }

  async saveAccount(_account) {
    throw new Error('LedgerRepository.saveAccount não implementado.');
  }

  async saveSnapshot(_snapshot) {
    throw new Error('LedgerRepository.saveSnapshot não implementado.');
  }

  async deleteSnapshot(_snapshotId) {
    throw new Error('LedgerRepository.deleteSnapshot não implementado.');
  }

  async deleteImport(_importId) {
    throw new Error('LedgerRepository.deleteImport não implementado.');
  }

  async deleteAccount(_accountId) {
    throw new Error('LedgerRepository.deleteAccount não implementado.');
  }

  async clear() {
    throw new Error('LedgerRepository.clear não implementado.');
  }
}
