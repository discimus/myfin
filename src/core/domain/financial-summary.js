import { ValidationError } from '../errors.js';
import { normalizeCurrency } from '../utils/number.js';

/**
 * Resumo financeiro calculado a partir de uma coleção de transações.
 * Receitas e despesas são expostas como valores positivos; estornos reduzem
 * a despesa líquida e transferências internas não entram no resultado.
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
    let totalRefunds = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    let refundCount = 0;
    let transferCount = 0;

    for (const transaction of this.transactions) {
      if (!Number.isFinite(transaction?.amount)) {
        throw new ValidationError('Há uma transação com valor inválido no resumo.');
      }

      if (transaction.countsAsIncome) {
        totalIncome += transaction.amount;
        incomeCount += 1;
      } else if (transaction.countsAsExpense) {
        totalExpenses += Math.abs(transaction.amount);
        expenseCount += 1;
      } else if (transaction.countsAsRefund) {
        totalRefunds += transaction.amount;
        refundCount += 1;
      }

      if (transaction.isTransfer) {
        transferCount += 1;
      }
    }

    this.totalIncome = totalIncome;
    this.totalExpenses = totalExpenses;
    this.totalRefunds = totalRefunds;
    this.netExpenses = totalExpenses - totalRefunds;
    this.balance = totalIncome - this.netExpenses;
    this.incomeCount = incomeCount;
    this.expenseCount = expenseCount;
    this.refundCount = refundCount;
    this.transferCount = transferCount;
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

  get savingsRate() {
    return this.totalIncome > 0 ? this.balance / this.totalIncome : 0;
  }

  get incomes() {
    return this.transactions.filter((transaction) => transaction.countsAsIncome);
  }

  get expenses() {
    return this.transactions.filter((transaction) => transaction.countsAsExpense);
  }

  get refunds() {
    return this.transactions.filter((transaction) => transaction.countsAsRefund);
  }

  get transfers() {
    return this.transactions.filter((transaction) => transaction.isTransfer);
  }

  toJSON() {
    return {
      totalIncome: this.totalIncome,
      totalExpenses: this.totalExpenses,
      totalRefunds: this.totalRefunds,
      netExpenses: this.netExpenses,
      balance: this.balance,
      incomeCount: this.incomeCount,
      expenseCount: this.expenseCount,
      refundCount: this.refundCount,
      transferCount: this.transferCount,
      transactionCount: this.transactionCount,
      savingsRate: this.savingsRate,
      currency: this.currency,
    };
  }
}
