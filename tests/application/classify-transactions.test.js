import { ClassifyTransactions } from '../../src/application/usecases/classify-transactions.js';
import { Transaction } from '../../src/core/domain/transaction.js';

function transaction(input) {
  return new Transaction({
    postedAt: '2024-01-10',
    type: 'DEBIT',
    ...input,
  });
}

describe('ClassifyTransactions', () => {
  const useCase = new ClassifyTransactions();

  it('categoriza, normaliza o comerciante e aplica flags', () => {
    const [result] = useCase.execute({
      transactions: [transaction({ amount: -250, description: 'SUPERMERCADO EXTRA LTDA' })],
    });

    expect(result.categoryId).toBe('groceries');
    expect(result.merchant).toBe('Supermercado Extra');
    expect(result.countsAsExpense).toBe(true);
  });

  it('dá precedência a overrides do usuário', () => {
    const original = transaction({ amount: -50, description: 'Mercado' });
    const [result] = useCase.execute({
      transactions: [original],
      overrides: {
        [original.key]: { categoryId: 'leisure', excluded: false },
      },
    });

    expect(result.categoryId).toBe('leisure');
    expect(result.countsAsExpense).toBe(true);
  });

  it('permite reclassificar uma transferência como despesa', () => {
    const original = transaction({
      amount: -500,
      description: 'Transferência',
      type: 'TRANSFER',
    });
    const [result] = useCase.execute({
      transactions: [original],
      overrides: {
        [original.key]: {
          categoryId: 'housing',
          isTransfer: false,
          excluded: false,
        },
      },
    });

    expect(result.isTransfer).toBe(false);
    expect(result.excluded).toBe(false);
    expect(result.categoryId).toBe('housing');
    expect(result.countsAsExpense).toBe(true);
  });

  it('marca estornos e transferências automaticamente', () => {
    const [refund, transfer] = useCase.execute({
      transactions: [
        transaction({ amount: 45, description: 'Estorno Supermercado', type: 'CREDIT' }),
        transaction({ amount: -500, description: 'Transferência', type: 'TRANSFER' }),
      ],
    });

    expect(refund.isRefund).toBe(true);
    expect(refund.countsAsRefund).toBe(true);
    expect(transfer.isTransfer).toBe(true);
    expect(transfer.excluded).toBe(true);
    expect(transfer.countsAsExpense).toBe(false);
  });

  it('aplica regras personalizadas', () => {
    const [result] = useCase.execute({
      transactions: [transaction({ amount: -80, description: 'Cantina da esquina' })],
      rules: [{ keyword: 'cantina da esquina', categoryId: 'leisure' }],
    });

    expect(result.categoryId).toBe('leisure');
  });
});
