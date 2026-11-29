import { GenerateInsights } from '../../src/application/usecases/generate-insights.js';
import { FinancialSummary } from '../../src/core/domain/financial-summary.js';
import { Transaction } from '../../src/core/domain/transaction.js';

function transaction({ amount, description, date, categoryId = null, type = 'DEBIT' }) {
  return new Transaction({
    amount,
    description,
    postedAt: date,
    type,
    categoryId,
    merchant: description,
  });
}

const currentTransactions = [
  transaction({
    amount: 5000,
    description: 'Salário',
    date: '2024-01-05',
    categoryId: 'salary',
    type: 'CREDIT',
  }),
  transaction({
    amount: -300,
    description: 'Mercado',
    date: '2024-01-10',
    categoryId: 'groceries',
  }),
  transaction({ amount: -1500, description: 'Aluguel', date: '2024-01-07', categoryId: 'housing' }),
  transaction({
    amount: -1000,
    description: 'Transferência',
    date: '2024-01-15',
    categoryId: 'transfer',
    type: 'TRANSFER',
  }),
  transaction({ amount: -50, description: 'Loja sem regra', date: '2024-01-20' }),
];

const previousTransactions = [
  transaction({
    amount: 5000,
    description: 'Salário',
    date: '2023-12-05',
    categoryId: 'salary',
    type: 'CREDIT',
  }),
  transaction({ amount: -2000, description: 'Gastos', date: '2023-12-10', categoryId: 'other' }),
];

describe('GenerateInsights', () => {
  const useCase = new GenerateInsights();

  it('gera comparação, categoria principal, recorrências, poupança e pendências', () => {
    const summary = FinancialSummary.fromTransactions(currentTransactions);
    const previousSummary = FinancialSummary.fromTransactions(previousTransactions);
    const insights = useCase.execute({
      transactions: currentTransactions,
      summary,
      previousSummary,
      recurring: [{ monthlyEstimate: 100 }, { monthlyEstimate: 50 }],
      period: { from: '2024-01-01', to: '2024-01-31' },
    });
    const byId = new Map(insights.map((insight) => [insight.id, insight]));

    expect(byId.get('expense-change').tone).toBe('positive');
    expect(byId.get('top-category').action).toEqual({
      type: 'filter',
      categoryId: 'housing',
    });
    expect(byId.get('recurring').message).toContain('150,00');
    expect(byId.get('savings-rate').message).toContain('63%');
    expect(byId.get('uncategorized').action).toEqual({
      type: 'filter',
      categoryId: 'uncategorized',
    });
    expect(byId.get('largest-expense').message).toContain('Aluguel');
    expect(insights).toHaveLength(6);
  });

  it('omite comparação quando não há período anterior', () => {
    const summary = FinancialSummary.fromTransactions(currentTransactions);
    const insights = useCase.execute({
      transactions: currentTransactions,
      summary,
      previousSummary: null,
      recurring: [],
      period: { from: '2024-01-01', to: '2024-01-31' },
    });

    expect(insights.some((insight) => insight.id === 'expense-change')).toBe(false);
  });
});
