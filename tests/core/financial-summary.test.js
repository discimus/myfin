import { FinancialSummary } from '../../src/core/domain/financial-summary.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

function transaction(amount, date = '2024-01-10') {
  return new Transaction({ amount, description: `T${amount}`, postedAt: date });
}

describe('FinancialSummary', () => {
  it('calcula receitas, despesas e saldo com despesas positivas', () => {
    const summary = FinancialSummary.fromTransactions(
      [transaction(1000), transaction(-250.5), transaction(-49.5), transaction(100)],
      { currency: 'BRL' },
    );

    expect(summary.totalIncome).toBe(1100);
    expect(summary.totalExpenses).toBe(300);
    expect(summary.balance).toBe(800);
    expect(summary.incomeCount).toBe(2);
    expect(summary.expenseCount).toBe(2);
    expect(summary.transactionCount).toBe(4);
    expect(summary.currency).toBe('BRL');
    expect(summary.isPositive).toBe(true);
    expect(summary.isNegative).toBe(false);
  });

  it('expõe listas de receitas e despesas', () => {
    const summary = FinancialSummary.fromTransactions([transaction(10), transaction(-2)]);

    expect(summary.incomes).toHaveLength(1);
    expect(summary.expenses).toHaveLength(1);
  });

  it('rejeita transações com valores inválidos', () => {
    expect(() => new FinancialSummary({ transactions: [{ amount: Number.NaN }] })).toThrow(
      ValidationError,
    );
  });

  it('rejeita uma lista inválida', () => {
    expect(() => new FinancialSummary({ transactions: 'nope' })).toThrow(ValidationError);
  });

  it('é imutável', () => {
    const summary = FinancialSummary.fromTransactions([transaction(1)]);

    expect(Object.isFrozen(summary)).toBe(true);
    expect(Object.isFrozen(summary.transactions)).toBe(true);
  });
});
