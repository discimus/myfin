import { TransactionRepository } from '../../core/ports/transaction-repository.js';

/**
 * Implementação em memória da porta de repositório.
 * Como o MyFin processa tudo no navegador, não há persistência externa.
 */
export class InMemoryTransactionRepository extends TransactionRepository {
  /** @type {import('../../core/domain/transaction.js').Transaction[]} */
  #transactions = [];

  replaceAll(transactions) {
    this.#transactions = Object.freeze(Array.isArray(transactions) ? [...transactions] : []);
  }

  all() {
    return [...this.#transactions];
  }

  clear() {
    this.#transactions = [];
  }

  get size() {
    return this.#transactions.length;
  }
}
