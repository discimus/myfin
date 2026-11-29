/**
 * Porta de repositório de transações. A aplicação depende desta interface,
 * nunca de uma implementação concreta de armazenamento.
 */
export class TransactionRepository {
  /**
   * @param {import('../domain/transaction.js').Transaction[]} _transactions
   */
  replaceAll(_transactions) {
    throw new Error('TransactionRepository.replaceAll não implementado.');
  }

  /**
   * @returns {import('../domain/transaction.js').Transaction[]}
   */
  all() {
    throw new Error('TransactionRepository.all não implementado.');
  }

  clear() {
    throw new Error('TransactionRepository.clear não implementado.');
  }
}
