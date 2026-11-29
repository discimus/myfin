import { ValidationError } from '../errors.js';
import { normalizeCurrency } from '../utils/number.js';

/**
 * Resumo financeiro calculado a partir de uma coleção de transações.
 * Receitas e despesas são expostas como valores positivos; estornos reduzem
 * a despesa líquida, transferências internas não entram no resultado e
 * investimentos são contabilizados à parte.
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
    let investmentContributions = 0;
    let investmentRedemptions = 0;
    let investmentCount = 0;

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
      } else if (transaction.countsAsInvestment) {
        if (transaction.amount < 0) {
          investmentContributions += Math.abs(transaction.amount);
        } else if (transaction.amount > 0) {
          investmentRedemptions += transaction.amount;
        }

        investmentCount += 1;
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
    this.investmentContributions = investmentContributions;
    this.investmentRedemptions = investmentRedemptions;
    this.netInvested = investmentContributions - investmentRedemptions;
    this.available = this.balance - this.netInvested;
    this.incomeCount = incomeCount;
    this.expenseCount = expenseCount;
    this.refundCount = refundCount;
    this.transferCount = transferCount;
    this.investmentCount = investmentCount;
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

  get investmentRate() {
    return this.totalIncome > 0 ? this.netInvested / this.totalIncome : 0;
  }

  get incomes() {
    return this.transactions.filter((transaction) => transaction.countsAsIncome);
  }

  get expenses() {
    return this.transactions.filter((transaction) => transaction.countsAsExpense);
  }

  get investments() {
    return this.transactions.filter((transaction) => transaction.countsAsInvestment);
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
      investmentContributions: this.investmentContributions,
      investmentRedemptions: this.investmentRedemptions,
      netInvested: this.netInvested,
      available: this.available,
      incomeCount: this.incomeCount,
      expenseCount: this.expenseCount,
      refundCount: this.refundCount,
      transferCount: this.transferCount,
      investmentCount: this.investmentCount,
      transactionCount: this.transactionCount,
      savingsRate: this.savingsRate,
      investmentRate: this.investmentRate,
      currency: this.currency,
    };
  }
}
