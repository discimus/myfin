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
      categoryId: null,
      merchant: null,
      isTransfer: false,
      isRefund: false,
      excluded: false,
    });
  });

  it('guarda a proveniência da classificação sem serializá-la', () => {
    const transaction = new Transaction({
      amount: -50,
      description: 'Mercado',
      postedAt: '2024-01-01',
      categoryId: 'groceries',
      categorySource: 'memory',
      categoryConfidence: 0.87,
      categoryEvidence: 'Supermercado Extra',
    });

    expect(transaction.categorySource).toBe('memory');
    expect(transaction.categoryConfidence).toBe(0.87);
    expect(transaction.categoryEvidence).toBe('Supermercado Extra');
    expect(transaction.toJSON()).not.toHaveProperty('categorySource');

    const reclassified = transaction.withClassification({ categoryId: 'leisure' });
    expect(reclassified.categorySource).toBe('memory');
  });

  it('trata investimentos fora de receitas e despesas', () => {
    const contribution = new Transaction({
      amount: -300,
      description: 'Aporte',
      postedAt: '2024-01-01',
      categoryId: 'investments',
    });
    const redemption = new Transaction({
      amount: 50,
      description: 'Resgate',
      postedAt: '2024-01-02',
      categoryId: 'investments',
    });

    expect(contribution.isInvestment).toBe(true);
    expect(contribution.countsAsInvestment).toBe(true);
    expect(contribution.countsAsExpense).toBe(false);
    expect(contribution.countsAsIncome).toBe(false);
    expect(redemption.countsAsInvestment).toBe(true);
    expect(redemption.countsAsIncome).toBe(false);

    const reclassified = contribution.withClassification({ categoryId: 'leisure' });
    expect(reclassified.isInvestment).toBe(false);
    expect(reclassified.countsAsExpense).toBe(true);
  });

  it('respeita transferências internas, transferências externas, estornos e exclusões', () => {
    const internalTransfer = new Transaction({
      amount: -500,
      description: 'Transferência para poupança',
      postedAt: '2024-01-01',
      type: 'TRANSFER',
      categoryId: 'transfer',
      excluded: true,
    });
    const externalExpense = new Transaction({
      amount: -300,
      description: 'Transferência para conta externa',
      postedAt: '2024-01-02',
      type: 'TRANSFER',
      categoryId: 'transfer',
    });
    const externalIncome = new Transaction({
      amount: 200,
      description: 'Transferência recebida de conta externa',
      postedAt: '2024-01-03',
      type: 'TRANSFER',
      categoryId: 'transfer',
    });
    const refund = new Transaction({
      amount: 45.9,
      description: 'Estorno mercado',
      postedAt: '2024-01-02',
      categoryId: 'refund',
      isRefund: true,
    });
    const excluded = new Transaction({
      amount: -20,
      description: 'Ajuste interno',
      postedAt: '2024-01-03',
      excluded: true,
    });

    expect(internalTransfer.isTransfer).toBe(true);
    expect(internalTransfer.excluded).toBe(true);
    expect(internalTransfer.countsAsExpense).toBe(false);
    expect(externalExpense.isTransfer).toBe(true);
    expect(externalExpense.excluded).toBe(false);
    expect(externalExpense.countsAsExpense).toBe(true);
    expect(externalIncome.countsAsIncome).toBe(true);
    expect(refund.countsAsRefund).toBe(true);
    expect(refund.countsAsIncome).toBe(false);
    expect(excluded.countsAsExpense).toBe(false);
  });

  it('cria uma chave estável com FITID ou dados da transação', () => {
    const withId = new Transaction({
      amount: 10,
      description: 'A',
      postedAt: '2024-01-01',
      id: 'abc',
    });
    const withoutId = new Transaction({
      amount: 10,
      description: 'A',
      postedAt: '2024-01-01',
    });

    expect(withId.key).toBe('id:abc');
    expect(withoutId.key).toBe('tx:2024-01-01:10.00:A');
  });

  it('namespaces a chave por conta sem alterar a serialização', () => {
    const transaction = new Transaction({
      amount: 10,
      description: 'A',
      postedAt: '2024-01-01',
      id: 'abc',
      accountId: 'acct-1',
      accountLabel: 'Conta corrente',
    });

    expect(transaction.key).toBe('id:abc');
    expect(transaction.scopedKey).toBe('acct:acct-1|id:abc');
    expect(transaction.accountLabel).toBe('Conta corrente');
    expect(transaction.toJSON()).not.toHaveProperty('accountId');
    expect(transaction.toJSON()).not.toHaveProperty('accountLabel');
    expect(transaction.withClassification({ categoryId: 'leisure' }).accountId).toBe('acct-1');
  });

  it('guarda metadados de transferência apenas em runtime', () => {
    const transaction = new Transaction({
      amount: -500,
      description: 'TED Agência: 655 Conta: 35462431-8',
      postedAt: '2024-01-01',
      transferTarget: { branch: '655', accountNumber: '35462431-8' },
      transferAccountId: 'acct-2',
      transferAccountLabel: 'Poupança',
    });

    expect(transaction.transferTarget).toEqual({ branch: '655', accountNumber: '35462431-8' });
    expect(transaction.transferAccountLabel).toBe('Poupança');
    expect(transaction.toJSON()).not.toHaveProperty('transferTarget');
    expect(transaction.toJSON()).not.toHaveProperty('transferAccountId');
    expect(transaction.withClassification({ categoryId: 'transfer' }).transferAccountId).toBe(
      'acct-2',
    );
  });
});
