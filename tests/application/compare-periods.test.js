import { ComparePeriods } from '../../src/application/usecases/compare-periods.js';
import { Transaction } from '../../src/core/domain/transaction.js';

function transaction(amount, categoryId, date = '2024-01-10') {
  return new Transaction({
    amount,
    description: 'Teste',
    postedAt: date,
    categoryId,
  });
}

describe('ComparePeriods', () => {
  const useCase = new ComparePeriods();

  it('compara despesas e receitas por categoria', () => {
    const result = useCase.execute({
      currentTransactions: [
        transaction(-500, 'groceries'),
        transaction(-200, 'leisure'),
        transaction(3000, 'salary'),
      ],
      previousTransactions: [transaction(-400, 'groceries'), transaction(-100, 'transport')],
    });

    expect(result.hasPrevious).toBe(true);
    expect(result.totals).toEqual({
      currentExpenses: 700,
      previousExpenses: 500,
      expenseDelta: 200,
      currentIncome: 3000,
      previousIncome: 0,
      incomeDelta: 3000,
    });
    expect(result.changes[0]).toMatchObject({
      categoryId: 'leisure',
      label: 'Lazer',
      current: 200,
      previous: 0,
      delta: 200,
    });
    expect(result.changes).toContainEqual(
      expect.objectContaining({ categoryId: 'transport', delta: -100 }),
    );
  });

  it('inclui categorias sem categoria', () => {
    const result = useCase.execute({
      currentTransactions: [transaction(-50, null)],
      previousTransactions: [transaction(-20, 'groceries')],
    });

    expect(result.changes).toContainEqual(
      expect.objectContaining({ categoryId: 'uncategorized', label: 'Sem categoria', delta: 50 }),
    );
  });

  it('ignora transferências, investimentos e excluídas', () => {
    const result = useCase.execute({
      currentTransactions: [
        new Transaction({
          amount: -100,
          description: 'Transferência',
          postedAt: '2024-01-10',
          categoryId: 'transfer',
          isTransfer: true,
          excluded: true,
        }),
        transaction(-100, 'investments'),
        new Transaction({
          amount: -50,
          description: 'Ignorada',
          postedAt: '2024-01-10',
          categoryId: 'leisure',
          excluded: true,
        }),
      ],
      previousTransactions: [],
    });

    expect(result.totals.currentExpenses).toBe(0);
    expect(result.changes).toEqual([]);
  });

  it('limita a quantidade de mudanças exibidas', () => {
    const result = useCase.execute({
      currentTransactions: [
        transaction(-10, 'groceries'),
        transaction(-20, 'leisure'),
        transaction(-30, 'transport'),
      ],
      previousTransactions: [],
      limit: 2,
    });

    expect(result.changes).toHaveLength(2);
  });

  it('sinaliza ausência de período anterior', () => {
    const result = useCase.execute({ currentTransactions: [transaction(-10, 'groceries')] });

    expect(result.hasPrevious).toBe(false);
    expect(result.totals.previousExpenses).toBe(0);
  });
});
