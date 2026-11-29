import { GenerateReports } from '../../src/application/usecases/generate-reports.js';
import { BankAccount } from '../../src/core/domain/bank-account.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

function transaction(amount, description, date, type = 'OTHER') {
  return new Transaction({ amount, description, postedAt: date, type });
}

const transactions = [
  transaction(100, 'Salário', '2024-01-02T00:00:00.000Z', 'CREDIT'),
  transaction(50, 'Freela', '2024-01-01T00:00:00.000Z', 'CREDIT'),
  transaction(25, 'Salário', '2024-01-01T00:00:00.000Z', 'CREDIT'),
  transaction(-10, 'Mercado', '2024-01-02T00:00:00.000Z', 'DEBIT'),
  transaction(-20, 'Mercado', '2024-01-03T00:00:00.000Z', 'DEBIT'),
  transaction(-5, 'Farmácia', '2024-01-03T00:00:00.000Z', 'DEBIT'),
];

describe('GenerateReports', () => {
  it('agrupa receitas e despesas por dia em ordem cronológica', () => {
    const account = new BankAccount({ currency: 'BRL' });
    const report = new GenerateReports().execute({ transactions, account });

    expect(report.currency).toBe('BRL');
    expect(report.summary.balance).toBe(140);
    expect(report.charts.incomeByDay).toEqual({
      labels: ['2024-01-01', '2024-01-02'],
      values: [75, 100],
      counts: [2, 1],
    });
    expect(report.charts.expensesByDay).toEqual({
      labels: ['2024-01-02', '2024-01-03'],
      values: [10, 25],
      counts: [1, 2],
    });
    expect(report.charts.flowByDay).toEqual({
      labels: ['2024-01-01', '2024-01-02', '2024-01-03'],
      incomes: [75, 100, 0],
      expenses: [0, 10, 25],
      incomeCounts: [2, 1, 0],
      expenseCounts: [0, 1, 2],
    });
  });

  it('agrupa categorias por descrição e destaca as maiores', () => {
    const report = new GenerateReports().execute({ transactions });

    expect(report.charts.incomeByCategory.labels).toEqual(['Salário', 'Freela']);
    expect(report.charts.incomeByCategory.values).toEqual([125, 50]);
    expect(report.charts.expensesByCategory.labels).toEqual(['Mercado', 'Farmácia']);
    expect(report.charts.expensesByCategory.values).toEqual([30, 5]);
  });

  it('soma as categorias excedentes em "Outros"', () => {
    const report = new GenerateReports({ maxPieSlices: 1 }).execute({ transactions });
    const expenses = report.charts.expensesByCategory;

    expect(expenses.labels).toEqual(['Mercado', 'Outros']);
    expect(expenses.values).toEqual([30, 5]);
    expect(expenses.counts).toEqual([2, 1]);
  });

  it('reaproveita o resumo recebido', () => {
    const summary = { currency: 'USD', balance: 1 };
    const report = new GenerateReports().execute({ transactions, summary });

    expect(report.summary).toBe(summary);
    expect(report.currency).toBe('USD');
  });

  it('rejeita listas inválidas e limite de fatias inválido', () => {
    expect(() => new GenerateReports({ maxPieSlices: 0 })).toThrow(ValidationError);
    expect(() => new GenerateReports().execute({ transactions: null })).toThrow(ValidationError);
  });

  it('lida com listas vazias', () => {
    const report = new GenerateReports().execute({ transactions: [] });

    expect(report.charts.incomeByDay.values).toEqual([]);
    expect(report.charts.expensesByCategory.labels).toEqual([]);
    expect(report.charts.flowByDay).toEqual({
      labels: [],
      incomes: [],
      expenses: [],
      incomeCounts: [],
      expenseCounts: [],
    });
  });
});
