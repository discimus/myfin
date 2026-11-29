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
    expect(result.categorySource).toBe('user');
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
    expect(result.categorySource).toBe('rule');
  });

  it('usa a memória de comerciante quando a evidência chega a 95%', () => {
    const [result] = useCase.execute({
      transactions: [transaction({ amount: -250, description: 'SUPERMERCADO EXTRA LTDA' })],
      merchantMemory: {
        'supermercado extra': {
          label: 'Supermercado Extra',
          counts: { shopping: 18 },
        },
      },
    });

    expect(result.categoryId).toBe('shopping');
    expect(result.categorySource).toBe('memory');
    expect(result.categoryConfidence).toBe(0.95);
    expect(result.categoryEvidence).toBe('Supermercado Extra');
  });

  it('aplica provisoriamente uma memória abaixo de 95%', () => {
    const [result] = useCase.execute({
      transactions: [transaction({ amount: -250, description: 'SUPERMERCADO EXTRA LTDA' })],
      merchantMemory: {
        'supermercado extra': {
          label: 'Supermercado Extra',
          counts: { shopping: 3 },
        },
      },
    });

    expect(result.categoryId).toBe('shopping');
    expect(result.categorySource).toBe('suggestion');
    expect(result.categoryConfidence).toBe(0.8);
    expect(result.categoryEvidence).toBe('Supermercado Extra');
  });

  it('dá precedência à regra do usuário sobre a memória', () => {
    const [result] = useCase.execute({
      transactions: [transaction({ amount: -250, description: 'Supermercado Extra' })],
      rules: [{ keyword: 'supermercado extra', categoryId: 'leisure' }],
      merchantMemory: {
        'supermercado extra': {
          label: 'Supermercado Extra',
          counts: { shopping: 10 },
        },
      },
    });

    expect(result.categoryId).toBe('leisure');
    expect(result.categorySource).toBe('rule');
  });

  it('não usa memória incompatível com o sinal da transação', () => {
    const [result] = useCase.execute({
      transactions: [
        transaction({ amount: 100, description: 'Supermercado Extra', type: 'CREDIT' }),
      ],
      merchantMemory: {
        'supermercado extra': {
          label: 'Supermercado Extra',
          counts: { groceries: 10 },
        },
      },
    });

    expect(result.categoryId).toBe('other-income');
    expect(result.categorySource).toBe('fallback');
  });

  it('mantém estornos e transferências acima da memória', () => {
    const [refund, transfer] = useCase.execute({
      transactions: [
        transaction({ amount: 45, description: 'Estorno Supermercado Extra', type: 'CREDIT' }),
        transaction({ amount: -500, description: 'Transferência', type: 'TRANSFER' }),
      ],
      merchantMemory: {
        'supermercado extra': {
          label: 'Supermercado Extra',
          counts: { groceries: 10 },
        },
        transferencia: {
          label: 'Transferência',
          counts: { housing: 10 },
        },
      },
    });

    expect(refund.isRefund).toBe(true);
    expect(refund.categoryId).toBe('refund');
    expect(transfer.isTransfer).toBe(true);
    expect(transfer.categoryId).toBe('transfer');
  });

  it('classifica aportes e resgates como investimentos', () => {
    const [contribution, redemption] = useCase.execute({
      transactions: [
        transaction({ amount: -300, description: 'Aporte Tesouro Direto' }),
        transaction({ amount: 120, description: 'Resgate CDB', type: 'CREDIT' }),
      ],
    });

    expect(contribution.categoryId).toBe('investments');
    expect(contribution.isInvestment).toBe(true);
    expect(contribution.countsAsInvestment).toBe(true);
    expect(contribution.countsAsExpense).toBe(false);
    expect(redemption.categoryId).toBe('investments');
    expect(redemption.countsAsInvestment).toBe(true);
    expect(redemption.countsAsIncome).toBe(false);
  });

  describe('transferências com conta destino', () => {
    const destination = {
      id: 'acct-poupanca',
      nickname: 'Poupança',
      bankCode: '001',
      branch: '655',
      accountNumber: '35462431-8',
    };

    it('ignora automaticamente quando a conta destino está cadastrada', () => {
      const [result] = useCase.execute({
        transactions: [
          transaction({
            amount: -500,
            description: 'TED Agência: 655 Conta: 35462431-8',
            type: 'DEBIT',
          }),
        ],
        accounts: [destination],
      });

      expect(result.categoryId).toBe('transfer');
      expect(result.categorySource).toBe('account-transfer');
      expect(result.isTransfer).toBe(true);
      expect(result.excluded).toBe(true);
      expect(result.countsAsExpense).toBe(false);
      expect(result.transferAccountId).toBe('acct-poupanca');
      expect(result.transferAccountLabel).toBe('Poupança');
      expect(result.transferTarget).toMatchObject({
        branch: '655',
        accountNumber: '35462431-8',
      });
      expect(result.categoryEvidence).toContain('Poupança');
    });

    it('não ignora quando a conta destino não está cadastrada', () => {
      const [result] = useCase.execute({
        transactions: [
          transaction({
            amount: -500,
            description: 'TED Agência: 655 Conta: 35462431-8',
            type: 'DEBIT',
          }),
        ],
        accounts: [],
      });

      expect(result.categoryId).toBeNull();
      expect(result.isTransfer).toBe(false);
      expect(result.excluded).toBe(false);
      expect(result.transferAccountId).toBeNull();
      expect(result.transferTarget).not.toBeNull();
    });

    it('usa conta isolada como fallback em contexto de transferência', () => {
      const [result] = useCase.execute({
        transactions: [
          transaction({
            amount: -500,
            description: 'PIX para Conta: 35462431-8',
            type: 'DEBIT',
          }),
        ],
        accounts: [{ ...destination, branch: '' }],
      });

      expect(result.categorySource).toBe('account-transfer');
      expect(result.transferAccountId).toBe('acct-poupanca');
    });

    it('não usa conta isolada sem contexto de transferência', () => {
      const [result] = useCase.execute({
        transactions: [
          transaction({
            amount: -500,
            description: 'Pagamento Conta: 35462431-8',
            type: 'DEBIT',
          }),
        ],
        accounts: [destination],
      });

      expect(result.transferTarget).toBeNull();
      expect(result.categoryId).toBeNull();
      expect(result.excluded).toBe(false);
    });

    it('respeita o override manual acima do match automático', () => {
      const original = transaction({
        amount: -500,
        description: 'TED Agência: 655 Conta: 35462431-8',
        type: 'DEBIT',
      });
      const [result] = useCase.execute({
        transactions: [original],
        accounts: [destination],
        overrides: {
          [original.key]: {
            categoryId: 'leisure',
            isTransfer: false,
            excluded: false,
          },
        },
      });

      expect(result.categoryId).toBe('leisure');
      expect(result.categorySource).toBe('user');
      expect(result.isTransfer).toBe(false);
      expect(result.excluded).toBe(false);
      expect(result.transferAccountId).toBe('acct-poupanca');
    });

    it('não casa com a própria conta de origem', () => {
      const [result] = useCase.execute({
        transactions: [
          new Transaction({
            amount: -500,
            description: 'TED Agência: 655 Conta: 35462431-8',
            postedAt: '2024-01-10',
            type: 'DEBIT',
            accountId: 'acct-poupanca',
          }),
        ],
        accounts: [destination],
      });

      expect(result.categoryId).toBeNull();
      expect(result.excluded).toBe(false);
      expect(result.transferAccountId).toBeNull();
    });
  });
});
