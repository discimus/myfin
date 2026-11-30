import { BuildDashboard } from '../../src/application/usecases/build-dashboard.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

function transaction({ amount, description, date, categoryId, type = 'DEBIT', excluded = false }) {
  return new Transaction({
    amount,
    description,
    postedAt: date,
    type,
    categoryId,
    excluded,
    merchant: description,
  });
}

const transactions = [
  transaction({
    amount: 1000,
    description: 'Salário',
    date: '2026-01-05',
    categoryId: 'salary',
    type: 'CREDIT',
  }),
  transaction({
    amount: -200,
    description: 'Mercado',
    date: '2026-01-10',
    categoryId: 'groceries',
  }),
  transaction({
    amount: -500,
    description: 'Transferência',
    date: '2026-01-15',
    categoryId: 'transfer',
    type: 'TRANSFER',
    excluded: true,
  }),
  transaction({
    amount: 800,
    description: 'Salário',
    date: '2025-12-05',
    categoryId: 'salary',
    type: 'CREDIT',
  }),
  transaction({
    amount: -250,
    description: 'Mercado',
    date: '2025-12-10',
    categoryId: 'groceries',
  }),
];

describe('BuildDashboard', () => {
  it('filtra o período, compara com a janela anterior e gera os relatórios', () => {
    const dashboard = new BuildDashboard().execute({
      transactions,
      currency: 'BRL',
      period: {
        from: '2026-01-01',
        to: '2026-01-31',
        compare: true,
        previous: { from: '2025-12-01', to: '2025-12-31' },
      },
    });

    expect(dashboard.transactions).toHaveLength(3);
    expect(dashboard.summary.totalIncome).toBe(1000);
    expect(dashboard.summary.netExpenses).toBe(200);
    expect(dashboard.summary.balance).toBe(800);
    expect(dashboard.previousSummary.totalIncome).toBe(800);
    expect(dashboard.previousSummary.netExpenses).toBe(250);
    expect(dashboard.reports.charts.expensesByCategory.labels).toEqual(['Mercado']);
    expect(dashboard.reports.charts.expensesByCategory.values).toEqual([200]);
    expect(dashboard.insights.find((insight) => insight.id === 'expense-change').tone).toBe(
      'positive',
    );
    expect(dashboard.comparison).toMatchObject({
      hasPrevious: true,
      totals: {
        currentExpenses: 200,
        previousExpenses: 250,
        expenseDelta: -50,
      },
    });
    expect(dashboard.comparison.changes).toContainEqual(
      expect.objectContaining({ categoryId: 'groceries', delta: -50 }),
    );
  });

  it('não calcula comparação quando compare é falso', () => {
    const dashboard = new BuildDashboard().execute({
      transactions,
      period: { from: '2026-01-01', to: '2026-01-31', compare: false },
    });

    expect(dashboard.previousSummary).toBeNull();
    expect(dashboard.previousTransactions).toEqual([]);
    expect(dashboard.comparison.hasPrevious).toBe(false);
  });

  it('rejeita período inválido ou lista inválida', () => {
    expect(() =>
      new BuildDashboard().execute({
        transactions,
        period: { from: '2026-02-01', to: '2026-01-01' },
      }),
    ).toThrow(ValidationError);
    expect(() =>
      new BuildDashboard().execute({
        transactions: null,
        period: { from: '2026-01-01', to: '2026-01-31' },
      }),
    ).toThrow(ValidationError);
  });
});
