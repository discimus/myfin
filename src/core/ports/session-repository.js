/**
 * Porta de persistência da última sessão financeira.
 * Implementações devem lidar apenas com dados locais.
 */
export class SessionRepository {
  /**
   * @param {{
   *   account: import('../domain/bank-account.js').BankAccount,
   *   transactions: import('../domain/transaction.js').Transaction[]
   * }} _session
   * @returns {Promise<{ savedAt: string }>}
   */
  async save(_session) {
    throw new Error('SessionRepository.save não implementado.');
  }

  /**
   * @returns {Promise<{
   *   account: import('../domain/bank-account.js').BankAccount,
   *   transactions: import('../domain/transaction.js').Transaction[],
   *   savedAt: string
   * }|null>}
   */
  async load() {
    throw new Error('SessionRepository.load não implementado.');
  }

  async clear() {
    throw new Error('SessionRepository.clear não implementado.');
  }
}
