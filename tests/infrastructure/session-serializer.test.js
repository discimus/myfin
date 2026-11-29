import { BankAccount } from '../../src/core/domain/bank-account.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import {
  deserializeSession,
  serializeSession,
  SESSION_VERSION,
} from '../../src/infrastructure/storage/session-serializer.js';

const account = new BankAccount({
  currency: 'BRL',
  bankCode: '001',
  branch: '1234',
  accountNumber: '56789-0',
});
const transactions = [
  new Transaction({
    amount: -100,
    description: 'Mercado',
    postedAt: '2024-01-01',
    type: 'DEBIT',
    id: 'tx-1',
    categoryId: 'groceries',
    merchant: 'Mercado',
    excluded: false,
  }),
];

describe('session serializer', () => {
  it('serializa apenas os campos base do OFX', () => {
    const record = serializeSession({ account, transactions });

    expect(record).toMatchObject({
      id: 'last',
      version: SESSION_VERSION,
      account: { currency: 'BRL', bankCode: '001' },
    });
    expect(record.transactions[0]).toEqual({
      amount: -100,
      description: 'Mercado',
      postedAt: '2024-01-01T00:00:00.000Z',
      type: 'DEBIT',
      id: 'tx-1',
    });
  });

  it('reconstrói entidades de domínio', () => {
    const record = serializeSession({ account, transactions });
    const restored = deserializeSession(record);

    expect(restored.account.currency).toBe('BRL');
    expect(restored.transactions).toHaveLength(1);
    expect(restored.transactions[0].categoryId).toBeNull();
    expect(restored.savedAt).toBe(record.savedAt);
  });

  it('rejeita registros inválidos ou de versão desconhecida', () => {
    expect(deserializeSession(null)).toBeNull();
    expect(deserializeSession({ version: 999, account: {}, transactions: [] })).toBeNull();
    expect(
      deserializeSession({
        version: SESSION_VERSION,
        account: {},
        transactions: [{ amount: 'x' }],
      }),
    ).toBeNull();
  });
});
