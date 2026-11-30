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

  it('separa estornos e transferências do resultado', () => {
    const transactions = [
      new Transaction({ amount: 1000, description: 'Salário', postedAt: '2024-01-05' }),
      new Transaction({ amount: -200, description: 'Mercado', postedAt: '2024-01-06' }),
      new Transaction({
        amount: -500,
        description: 'Transferência',
        postedAt: '2024-01-07',
        type: 'TRANSFER',
        categoryId: 'transfer',
        excluded: true,
      }),
      new Transaction({
        amount: 50,
        description: 'Estorno',
        postedAt: '2024-01-08',
        categoryId: 'refund',
        isRefund: true,
      }),
    ];
    const summary = FinancialSummary.fromTransactions(transactions);

    expect(summary.totalIncome).toBe(1000);
    expect(summary.totalExpenses).toBe(200);
    expect(summary.totalRefunds).toBe(50);
    expect(summary.netExpenses).toBe(150);
    expect(summary.balance).toBe(850);
    expect(summary.savingsRate).toBe(0.85);
    expect(summary.transferCount).toBe(1);
    expect(summary.refundCount).toBe(1);
    expect(summary.incomes).toHaveLength(1);
    expect(summary.expenses).toHaveLength(1);
    expect(summary.refunds).toHaveLength(1);
    expect(summary.transfers).toHaveLength(1);
  });

  it('separa os dois lados de uma transferência entre contas do resultado', () => {
    const summary = FinancialSummary.fromTransactions([
      new Transaction({
        amount: -500,
        description: 'TED enviado',
        postedAt: '2024-01-10',
        type: 'DEBIT',
        categoryId: 'transfer',
        accountId: 'acct-a',
        excluded: true,
      }),
      new Transaction({
        amount: 500,
        description: 'Transferência recebida',
        postedAt: '2024-01-10',
        type: 'CREDIT',
        categoryId: 'transfer',
        accountId: 'acct-b',
        excluded: true,
      }),
      new Transaction({ amount: 1000, description: 'Salário', postedAt: '2024-01-05' }),
    ]);

    expect(summary.totalIncome).toBe(1000);
    expect(summary.totalExpenses).toBe(0);
    expect(summary.balance).toBe(1000);
    expect(summary.transferCount).toBe(2);
    expect(summary.transfers).toHaveLength(2);
  });

  it('inclui transferências externas como receita e despesa', () => {
    const summary = FinancialSummary.fromTransactions([
      new Transaction({
        amount: -500,
        description: 'Transferência enviada',
        postedAt: '2024-01-10',
        type: 'TRANSFER',
        categoryId: 'transfer',
      }),
      new Transaction({
        amount: 300,
        description: 'Transferência recebida',
        postedAt: '2024-01-11',
        type: 'TRANSFER',
        categoryId: 'transfer',
      }),
    ]);

    expect(summary.totalExpenses).toBe(500);
    expect(summary.totalIncome).toBe(300);
    expect(summary.balance).toBe(-200);
    expect(summary.transferCount).toBe(2);
  });

  it('separa investimentos do resultado e calcula o valor investido', () => {
    const summary = FinancialSummary.fromTransactions([
      new Transaction({ amount: 1000, description: 'Salário', postedAt: '2024-01-05' }),
      new Transaction({ amount: -200, description: 'Mercado', postedAt: '2024-01-06' }),
      new Transaction({
        amount: -300,
        description: 'Aporte',
        postedAt: '2024-01-10',
        categoryId: 'investments',
      }),
      new Transaction({
        amount: 50,
        description: 'Resgate',
        postedAt: '2024-01-20',
        categoryId: 'investments',
      }),
    ]);

    expect(summary.totalIncome).toBe(1000);
    expect(summary.totalExpenses).toBe(200);
    expect(summary.netExpenses).toBe(200);
    expect(summary.balance).toBe(800);
    expect(summary.investmentContributions).toBe(300);
    expect(summary.investmentRedemptions).toBe(50);
    expect(summary.netInvested).toBe(250);
    expect(summary.available).toBe(550);
    expect(summary.investmentRate).toBe(0.25);
    expect(summary.investmentCount).toBe(2);
    expect(summary.expenses).toHaveLength(1);
    expect(summary.investments).toHaveLength(2);
    expect(summary.investmentContributions + summary.investmentRedemptions).toBe(350);
  });

  it('é imutável', () => {
    const summary = FinancialSummary.fromTransactions([transaction(1)]);

    expect(Object.isFrozen(summary)).toBe(true);
    expect(Object.isFrozen(summary.transactions)).toBe(true);
  });
});
