import { DetectRecurring } from '../../src/application/usecases/detect-recurring.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

function expense(amount, description, date, categoryId = 'subscriptions') {
  return new Transaction({
    amount,
    description,
    postedAt: date,
    type: 'DEBIT',
    categoryId,
    merchant: description,
  });
}

describe('DetectRecurring', () => {
  const useCase = new DetectRecurring();

  it('detecta uma assinatura mensal estável', () => {
    const result = useCase.execute({
      transactions: [
        expense(-39.9, 'Netflix', '2024-01-08'),
        expense(-39.9, 'Netflix', '2024-02-08'),
        expense(-39.9, 'Netflix', '2024-03-08'),
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      merchant: 'Netflix',
      categoryId: 'subscriptions',
      occurrences: 3,
      cadence: 'Mensal',
      confidence: 'medium',
    });
    expect(result[0].monthlyEstimate).toBeCloseTo(39.9, 2);
  });

  it('não detecta valores muito instáveis', () => {
    const result = useCase.execute({
      transactions: [
        expense(-30, 'Mercado', '2024-01-01', 'groceries'),
        expense(-120, 'Mercado', '2024-02-01', 'groceries'),
        expense(-45, 'Mercado', '2024-03-01', 'groceries'),
      ],
    });

    expect(result).toEqual([]);
  });

  it('ignora transferências, estornos e saques', () => {
    const result = useCase.execute({
      transactions: [
        expense(-500, 'Transferência', '2024-01-01', 'transfer'),
        expense(-100, 'Saque', '2024-01-01', 'cash'),
        expense(-100, 'Saque', '2024-02-01', 'cash'),
      ],
    });

    expect(result).toEqual([]);
  });

  it('rejeita entrada inválida', () => {
    expect(() => useCase.execute({ transactions: null })).toThrow(ValidationError);
  });
});
