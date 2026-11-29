import { ValidationError } from '../errors.js';
import { normalizeCurrency } from '../utils/number.js';

/**
 * Resumo financeiro calculado a partir de uma coleção de transações.
 * Receitas e despesas são sempre expostas como valores positivos; o saldo
 * é a diferença entre os dois.
 */
export class FinancialSummary {
  /**
   * @param {{
   *   transactions?: import('./transaction.js').Transaction[],
   *   currency?: string
   * }} [input]
   */
  constructor({ transactions = [], currency = 'BRL' } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    this.transactions = Object.freeze([...transactions]);
    this.currency = normalizeCurrency(currency);

    let totalIncome = 0;
    let totalExpenses = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    for (const transaction of this.transactions) {
      if (!Number.isFinite(transaction?.amount)) {
        throw new ValidationError('Há uma transação com valor inválido no resumo.');
      }

      if (transaction.amount > 0) {
        totalIncome += transaction.amount;
        incomeCount += 1;
      } else if (transaction.amount < 0) {
        totalExpenses += Math.abs(transaction.amount);
        expenseCount += 1;
      }
    }

    this.totalIncome = totalIncome;
    this.totalExpenses = totalExpenses;
    this.balance = totalIncome - totalExpenses;
    this.incomeCount = incomeCount;
    this.expenseCount = expenseCount;
    this.transactionCount = this.transactions.length;

    Object.freeze(this);
  }

  /**
   * @param {import('./transaction.js').Transaction[]} transactions
   * @param {{ currency?: string }} [options]
   * @returns {FinancialSummary}
   */
  static fromTransactions(transactions, { currency = 'BRL' } = {}) {
    return new FinancialSummary({ transactions, currency });
  }

  get isPositive() {
    return this.balance > 0;
  }

  get isNegative() {
    return this.balance < 0;
  }

  get incomes() {
    return this.transactions.filter((transaction) => transaction.amount > 0);
  }

  get expenses() {
    return this.transactions.filter((transaction) => transaction.amount < 0);
  }

  toJSON() {
    return {
      totalIncome: this.totalIncome,
      totalExpenses: this.totalExpenses,
      balance: this.balance,
      incomeCount: this.incomeCount,
      expenseCount: this.expenseCount,
      transactionCount: this.transactionCount,
      currency: this.currency,
    };
  }
}
