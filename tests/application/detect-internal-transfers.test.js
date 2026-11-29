import { DetectInternalTransfers } from '../../src/application/usecases/detect-internal-transfers.js';
import { Transaction } from '../../src/core/domain/transaction.js';

const checking = {
  id: 'acct-checking',
  nickname: 'Conta corrente',
  currency: 'BRL',
  bankCode: '001',
  branch: '1234',
  accountNumber: '12345-6',
};

const savings = {
  id: 'acct-savings',
  nickname: 'Poupança',
  currency: 'BRL',
  bankCode: '001',
  branch: '655',
  accountNumber: '35462431-8',
};

function transaction({
  id,
  amount,
  accountId,
  description,
  postedAt = '2024-01-20',
  type = 'DEBIT',
}) {
  return new Transaction({
    id,
    amount,
    accountId,
    description,
    postedAt,
    type,
  });
}

function debit(overrides = {}) {
  return transaction({
    id: 'debit-1',
    amount: -500,
    accountId: checking.id,
    description: 'TED Agência: 655 Conta: 35462431-8',
    ...overrides,
  });
}

function credit(overrides = {}) {
  return transaction({
    id: 'credit-1',
    amount: 500,
    accountId: savings.id,
    description: 'Transferência recebida',
    type: 'CREDIT',
    ...overrides,
  });
}

describe('DetectInternalTransfers', () => {
  it('pareia débito e crédito entre contas cadastradas', () => {
    const debitTransaction = debit();
    const creditTransaction = credit();
    const matches = new DetectInternalTransfers().execute({
      transactions: [debitTransaction, creditTransaction],
      accounts: [checking, savings],
    });

    expect(matches.size).toBe(2);
    expect(matches.get(debitTransaction.scopedKey)).toMatchObject({
      counterpartKey: creditTransaction.scopedKey,
      counterpartAccountId: savings.id,
      counterpartAccountLabel: 'Poupança',
    });
    expect(matches.get(debitTransaction.scopedKey).counterpartTarget).toMatchObject({
      bankCode: '001',
      branch: '655',
      accountNumber: '35462431-8',
    });
    expect(matches.get(debitTransaction.scopedKey).evidence).toContain('Poupança');
    expect(matches.get(creditTransaction.scopedKey)).toMatchObject({
      counterpartKey: debitTransaction.scopedKey,
      counterpartAccountId: checking.id,
      counterpartAccountLabel: 'Conta corrente',
    });
  });

  it('exige o mesmo valor absoluto', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ amount: 499.99 })],
      accounts: [checking, savings],
    });

    expect(matches.size).toBe(0);
  });

  it('aceita até três dias de diferença e rejeita acima disso', () => {
    const within = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ postedAt: '2024-01-23' })],
      accounts: [checking, savings],
    });
    const outside = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ postedAt: '2024-01-24' })],
      accounts: [checking, savings],
    });

    expect(within.size).toBe(2);
    expect(outside.size).toBe(0);
  });

  it('exige contexto de transferência nos dois lados', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ description: 'Depósito comum' })],
      accounts: [checking, savings],
    });

    expect(matches.size).toBe(0);
  });

  it('não pareia transações da mesma conta', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ accountId: checking.id, description: 'TED recebida' })],
      accounts: [checking, savings],
    });

    expect(matches.size).toBe(0);
  });

  it('ignora contas não cadastradas', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit()],
      accounts: [checking],
    });

    expect(matches.size).toBe(0);
  });

  it('não pareia contas com moedas diferentes', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit()],
      accounts: [checking, { ...savings, currency: 'USD' }],
    });

    expect(matches.size).toBe(0);
  });

  it('escolhe o candidato com a data mais próxima', () => {
    const debitTransaction = debit();
    const exact = credit({ id: 'credit-exact', postedAt: '2024-01-20' });
    const later = credit({ id: 'credit-later', postedAt: '2024-01-21' });
    const matches = new DetectInternalTransfers().execute({
      transactions: [debitTransaction, exact, later],
      accounts: [checking, savings],
    });

    expect(matches.get(debitTransaction.scopedKey).counterpartKey).toBe(exact.scopedKey);
    expect(matches.has(later.scopedKey)).toBe(false);
  });

  it('usa cada transação em no máximo um par', () => {
    const debitTransaction = debit();
    const first = credit({ id: 'credit-a' });
    const second = credit({ id: 'credit-b' });
    const matches = new DetectInternalTransfers().execute({
      transactions: [debitTransaction, first, second],
      accounts: [checking, savings],
    });

    expect(matches.size).toBe(2);
    expect(matches.has(debitTransaction.scopedKey)).toBe(true);
    expect(
      [matches.has(first.scopedKey), matches.has(second.scopedKey)].filter(Boolean),
    ).toHaveLength(1);
  });

  it('respeita tolerância personalizada', () => {
    const matches = new DetectInternalTransfers().execute({
      transactions: [debit(), credit({ postedAt: '2024-01-21' })],
      accounts: [checking, savings],
      toleranceDays: 0,
    });

    expect(matches.size).toBe(0);
  });
});
