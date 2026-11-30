import { DetectAnomalies } from '../../src/application/usecases/detect-anomalies.js';
import { Transaction } from '../../src/core/domain/transaction.js';

function expense(amount, id, date = '2024-01-10', overrides = {}) {
  return new Transaction({
    amount,
    description: `Compra ${id}`,
    postedAt: date,
    type: 'DEBIT',
    categoryId: 'groceries',
    merchant: 'Mercado Central',
    accountId: 'acct-1',
    id,
    ...overrides,
  });
}

function baseline() {
  return [100, 105, 95, 110, 90, 102, 98, 108].map((amount, index) =>
    expense(-amount, `base-${index}`, `2023-12-${String(index + 1).padStart(2, '0')}`),
  );
}

describe('DetectAnomalies', () => {
  const useCase = new DetectAnomalies();

  it('detecta uma despesa muito acima do padrão histórico', () => {
    const outlier = expense(-600, 'outlier', '2024-01-15');
    const result = useCase.execute({
      transactions: [outlier],
      baselineTransactions: baseline(),
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      transaction: outlier,
      merchant: 'Mercado Central',
      categoryId: 'groceries',
      amount: 600,
      date: '2024-01-15',
      median: 101,
    });
    expect(result[0].score).toBeGreaterThan(3.5);
    expect(result[0].baselineCount).toBe(8);
  });

  it('não sinaliza uma despesa dentro do padrão', () => {
    const result = useCase.execute({
      transactions: [expense(-110, 'normal', '2024-01-15')],
      baselineTransactions: baseline(),
    });

    expect(result).toEqual([]);
  });

  it('exige uma quantidade mínima de amostras', () => {
    const result = useCase.execute({
      transactions: [expense(-600, 'outlier', '2024-01-15')],
      baselineTransactions: baseline().slice(0, 5),
      minimumSamples: 6,
      merchantMinimumSamples: 6,
    });

    expect(result).toEqual([]);
  });

  it('funciona quando o histórico tem valores constantes', () => {
    const result = useCase.execute({
      transactions: [expense(-500, 'outlier', '2024-01-15')],
      baselineTransactions: Array.from({ length: 8 }, (_, index) =>
        expense(-100, `const-${index}`, `2023-12-${String(index + 1).padStart(2, '0')}`),
      ),
    });

    expect(result).toHaveLength(1);
    expect(result[0].amount).toBe(500);
  });

  it('usa o comerciante quando a categoria não tem amostras suficientes', () => {
    const result = useCase.execute({
      transactions: [expense(-600, 'outlier', '2024-01-15')],
      baselineTransactions: baseline().slice(0, 5),
      minimumSamples: 6,
      merchantMinimumSamples: 5,
    });

    expect(result).toHaveLength(1);
    expect(result[0].basis).toBe('merchant');
  });

  it('mantém apenas um resultado por transação', () => {
    const result = useCase.execute({
      transactions: [expense(-600, 'outlier', '2024-01-15')],
      baselineTransactions: baseline(),
    });

    expect(result).toHaveLength(1);
  });

  it('ignora transferências, investimentos, estornos e excluídas', () => {
    const result = useCase.execute({
      transactions: [
        expense(-600, 'transfer', '2024-01-15', { type: 'TRANSFER', isTransfer: true }),
        expense(-600, 'investment', '2024-01-15', { categoryId: 'investments' }),
        expense(-600, 'refund', '2024-01-15', { isRefund: true }),
        expense(-600, 'excluded', '2024-01-15', { excluded: true }),
      ],
      baselineTransactions: baseline(),
    });

    expect(result).toEqual([]);
  });

  it('limita a quantidade de anomalias por score', () => {
    const transactions = [
      expense(-600, 'outlier-1', '2024-01-15'),
      expense(-900, 'outlier-2', '2024-01-16'),
      expense(-700, 'outlier-3', '2024-01-17'),
    ];
    const result = useCase.execute({
      transactions,
      baselineTransactions: baseline(),
      limit: 2,
    });

    expect(result).toHaveLength(2);
    expect(result[0].amount).toBe(900);
    expect(result[1].amount).toBe(700);
  });
});
