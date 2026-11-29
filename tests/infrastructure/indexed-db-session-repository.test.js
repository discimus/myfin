import 'fake-indexeddb/auto';

import { BankAccount } from '../../src/core/domain/bank-account.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { IndexedDbSessionRepository } from '../../src/infrastructure/storage/indexed-db-session-repository.js';

const account = new BankAccount({ currency: 'BRL', bankCode: '001' });
const transactions = [
  new Transaction({
    amount: -100,
    description: 'Mercado',
    postedAt: '2024-01-01',
    type: 'DEBIT',
    id: 'tx-1',
  }),
];

describe('IndexedDbSessionRepository', () => {
  const repository = new IndexedDbSessionRepository();

  beforeEach(async () => {
    await repository.clear();
  });

  afterAll(async () => {
    await repository.clear();
  });

  it('salva e recupera a última sessão', async () => {
    const saved = await repository.save({ account, transactions });
    const loaded = await repository.load();

    expect(saved.savedAt).toBeTruthy();
    expect(loaded).not.toBeNull();
    expect(loaded.account.currency).toBe('BRL');
    expect(loaded.transactions).toHaveLength(1);
    expect(loaded.transactions[0].description).toBe('Mercado');
    expect(loaded.savedAt).toBe(saved.savedAt);
  });

  it('retorna null quando não há sessão e apaga ao limpar', async () => {
    await repository.clear();
    expect(await repository.load()).toBeNull();

    await repository.save({ account, transactions });
    await repository.clear();

    expect(await repository.load()).toBeNull();
  });
});
