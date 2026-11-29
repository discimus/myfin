import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

describe('Transaction', () => {
  it('cria uma transação válida e classifica a direção pelo sinal', () => {
    const transaction = new Transaction({
      amount: '1500.50',
      description: '  Salário   de janeiro ',
      postedAt: '2024-01-15T15:00:00.000Z',
      type: 'credit',
      id: 'tx-1',
    });

    expect(transaction.amount).toBe(1500.5);
    expect(transaction.description).toBe('Salário de janeiro');
    expect(transaction.type).toBe('CREDIT');
    expect(transaction.isIncome).toBe(true);
    expect(transaction.isExpense).toBe(false);
    expect(transaction.isoDate).toBe('2024-01-15');
    expect(transaction.id).toBe('tx-1');
    expect(Object.isFrozen(transaction)).toBe(true);
  });

  it('aceita valores com vírgula decimal', () => {
    const transaction = new Transaction({
      amount: '-1.234,56',
      description: 'Compra',
      postedAt: '2024-01-20',
    });

    expect(transaction.amount).toBe(-1234.56);
    expect(transaction.isExpense).toBe(true);
    expect(transaction.absoluteAmount).toBe(1234.56);
  });

  it('usa uma descrição padrão quando o campo está vazio', () => {
    const transaction = new Transaction({ amount: 10, description: '   ', postedAt: '2024-01-01' });

    expect(transaction.description).toBe('Sem descrição');
  });

  it('rejeita valores não numéricos', () => {
    expect(
      () => new Transaction({ amount: 'abc', description: 'X', postedAt: '2024-01-01' }),
    ).toThrow(ValidationError);
  });

  it('rejeita datas inválidas', () => {
    expect(() => new Transaction({ amount: 10, description: 'X', postedAt: 'ontem' })).toThrow(
      ValidationError,
    );
  });

  it('serializa os dados principais', () => {
    const transaction = new Transaction({
      amount: 10,
      description: 'Teste',
      postedAt: '2024-01-01T00:00:00.000Z',
      type: 'DEP',
    });

    expect(transaction.toJSON()).toEqual({
      amount: 10,
      description: 'Teste',
      postedAt: '2024-01-01T00:00:00.000Z',
      type: 'DEP',
      id: null,
    });
  });
});
