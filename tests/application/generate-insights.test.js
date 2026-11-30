import { GenerateInsights } from '../../src/application/usecases/generate-insights.js';
import { FinancialSummary } from '../../src/core/domain/financial-summary.js';
import { Transaction } from '../../src/core/domain/transaction.js';

function transaction({
  amount,
  description,
  date,
  categoryId = null,
  type = 'DEBIT',
  excluded = false,
}) {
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
    excluded: true,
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
    expect(byId.get('recurring').message).toContain('1.800,00');
    expect(byId.get('savings-rate').message).toContain('63%');
    expect(byId.get('uncategorized').action).toEqual({
      type: 'filter',
      categoryId: 'uncategorized',
    });
    expect(byId.get('largest-expense').message).toContain('Aluguel');
    expect(insights).toHaveLength(6);
  });

  it('destaca o comerciante que mais consumiu', () => {
    const transactions = [
      transaction({
        amount: -100,
        description: 'Mercado',
        date: '2024-01-02',
        categoryId: 'groceries',
      }),
      transaction({
        amount: -200,
        description: 'Mercado',
        date: '2024-01-05',
        categoryId: 'groceries',
      }),
      transaction({
        amount: -50,
        description: 'Padaria',
        date: '2024-01-06',
        categoryId: 'groceries',
      }),
    ];
    const insights = useCase.execute({
      transactions,
      summary: FinancialSummary.fromTransactions(transactions),
      period: { from: '2024-01-01', to: '2024-01-31' },
    });
    const topMerchant = insights.find((insight) => insight.id === 'top-merchant');

    expect(topMerchant.message).toContain('Mercado');
    expect(topMerchant.message).toContain('300,00');
    expect(topMerchant.message).toContain('2 compras');
  });

  it('projeta o fechamento do mês em curso com base na média diária', () => {
    const transactions = [
      transaction({
        amount: 3000,
        description: 'Salário',
        date: '2024-01-02',
        categoryId: 'salary',
        type: 'CREDIT',
      }),
      transaction({
        amount: -310,
        description: 'Mercado',
        date: '2024-01-05',
        categoryId: 'groceries',
      }),
    ];
    const insights = useCase.execute({
      transactions,
      summary: FinancialSummary.fromTransactions(transactions),
      period: { from: '2024-01-01', to: '2024-01-31' },
      today: new Date('2024-01-10T12:00:00Z'),
    });
    const projection = insights.find((insight) => insight.id === 'month-projection');

    expect(projection.message).toContain('31,00 por dia');
    expect(projection.message).toContain('961,00');
    expect(projection.message).toContain('Projeção simples');
  });

  it('não projeta meses passados', () => {
    const summary = FinancialSummary.fromTransactions(currentTransactions);
    const insights = useCase.execute({
      transactions: currentTransactions,
      summary,
      period: { from: '2024-01-01', to: '2024-01-31' },
      today: new Date('2024-03-15T12:00:00Z'),
    });

    expect(insights.some((insight) => insight.id === 'month-projection')).toBe(false);
  });

  it('destaca o valor investido no período', () => {
    const transactions = [
      transaction({
        amount: 1000,
        description: 'Salário',
        date: '2024-01-05',
        categoryId: 'salary',
        type: 'CREDIT',
      }),
      transaction({
        amount: -300,
        description: 'Aporte Tesouro Direto',
        date: '2024-01-10',
        categoryId: 'investments',
      }),
    ];
    const summary = FinancialSummary.fromTransactions(transactions);
    const insights = useCase.execute({
      transactions,
      summary,
      period: { from: '2024-01-01', to: '2024-01-31' },
      today: new Date('2024-03-15T12:00:00Z'),
    });
    const investment = insights.find((insight) => insight.id === 'investments');

    expect(investment.tone).toBe('positive');
    expect(investment.message).toContain('300,00');
    expect(investment.message).toContain('30%');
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

  it('detecta gastos fora do padrão histórico', () => {
    const baseline = [100, 105, 95, 110, 90, 102, 98, 108].map((amount, index) =>
      transaction({
        amount: -amount,
        description: 'Mercado Central',
        date: `2023-12-${String(index + 1).padStart(2, '0')}`,
        categoryId: 'groceries',
      }),
    );
    const outlier = transaction({
      amount: -600,
      description: 'Mercado Central',
      date: '2024-01-15',
      categoryId: 'groceries',
    });
    const transactions = [outlier];
    const summary = FinancialSummary.fromTransactions(transactions);
    const insights = useCase.execute({
      transactions,
      allTransactions: [...baseline, ...transactions],
      summary,
      recurring: [],
      period: { from: '2024-01-01', to: '2024-01-31' },
      today: new Date('2024-01-20T12:00:00Z'),
    });
    const anomaly = insights.find((insight) => insight.id === 'unusual-expenses');

    expect(anomaly).toBeDefined();
    expect(anomaly.tone).toBe('warning');
    expect(anomaly.message).toContain('Mercado Central');
    expect(anomaly.message).toContain('600,00');
    expect(anomaly.message).toContain('x a mediana');
    expect(anomaly.action).toEqual({ type: 'filter', categoryId: 'groceries' });
  });

  it('mostra a próxima recorrência dentro de 30 dias', () => {
    const transactions = [
      transaction({
        amount: 3000,
        description: 'Salário',
        date: '2024-01-02',
        categoryId: 'salary',
        type: 'CREDIT',
      }),
      transaction({
        amount: -100,
        description: 'Mercado',
        date: '2024-01-05',
        categoryId: 'groceries',
      }),
    ];
    const summary = FinancialSummary.fromTransactions(transactions);
    const insights = useCase.execute({
      transactions,
      summary,
      recurring: [
        {
          merchant: 'Netflix',
          monthlyEstimate: 39.9,
          averageAmount: 39.9,
          nextExpectedDate: '2024-01-25',
        },
        {
          merchant: 'Spotify',
          monthlyEstimate: 21.9,
          averageAmount: 21.9,
          nextExpectedDate: '2024-02-20',
        },
      ],
      period: { from: '2024-01-01', to: '2024-01-31' },
      today: new Date('2024-01-10T12:00:00Z'),
    });
    const upcoming = insights.find((insight) => insight.id === 'upcoming-recurring');

    expect(upcoming).toBeDefined();
    expect(upcoming.title).toBe('Próxima recorrência');
    expect(upcoming.message).toContain('Netflix');
    expect(upcoming.message).toContain('25/01/2024');
    expect(upcoming.message).not.toContain('Spotify');
  });
});
