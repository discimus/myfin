import { InMemoryLedgerRepository } from '../../src/infrastructure/repositories/in-memory-ledger-repository.js';

function account(id = 'acct-1') {
  return { id, nickname: 'Conta', bankCode: '001', branch: '1', accountNumber: '2' };
}

function importRecord(id = 'imp-1', fileHash = 'hash-1') {
  return {
    id,
    accountId: 'acct-1',
    fileName: 'extrato.ofx',
    fileHash,
    importedAt: '2024-01-01T00:00:00.000Z',
    transactionCount: 1,
  };
}

describe('InMemoryLedgerRepository', () => {
  it('salva, carrega e mantém idempotência por arquivo e conta', async () => {
    const repository = new InMemoryLedgerRepository();
    const first = await repository.saveImport({
      account: account(),
      importRecord: importRecord(),
      transactions: [
        {
          id: 'imp-1:0',
          importId: 'imp-1',
          accountId: 'acct-1',
          fitid: 'fit-1',
          postedAt: '2024-01-02T00:00:00.000Z',
          amount: 10,
        },
      ],
      snapshots: [
        {
          id: 'snap-1',
          accountId: 'acct-1',
          date: '2024-01-01',
          amount: 0,
          importId: 'imp-1',
        },
      ],
      logRecord: { id: 'log-1', status: 'success', createdAt: '2024-01-01T00:00:00.000Z' },
    });
    const second = await repository.saveImport({
      account: account(),
      importRecord: importRecord('imp-2', 'hash-1'),
      transactions: [],
    });
    const data = await repository.load();

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(data.accounts).toHaveLength(1);
    expect(data.imports).toHaveLength(1);
    expect(data.importTransactions).toHaveLength(1);
    expect(data.snapshots).toHaveLength(1);
    expect(data.importLogs).toHaveLength(1);
  });

  it('gerencia contas, snapshots, logs e exclusões', async () => {
    const repository = new InMemoryLedgerRepository();
    await repository.saveAccount(account());
    await repository.saveSnapshot({ id: 'snap-1', accountId: 'acct-1', date: '2024-01-01' });
    await repository.saveImportLog({ id: 'log-1', status: 'failed' });

    expect((await repository.load()).snapshots).toHaveLength(1);
    expect((await repository.load()).importLogs).toHaveLength(1);

    await repository.deleteSnapshot('snap-1');
    await repository.deleteImportLog('log-1');
    await repository.deleteAccount('acct-1');

    expect(await repository.load()).toEqual({
      accounts: [],
      imports: [],
      importTransactions: [],
      snapshots: [],
      importLogs: [],
    });
  });

  it('limpa todos os dados', async () => {
    const repository = new InMemoryLedgerRepository();
    await repository.saveImport({
      account: account(),
      importRecord: importRecord(),
      transactions: [],
    });
    await repository.clear();

    expect(await repository.load()).toEqual({
      accounts: [],
      imports: [],
      importTransactions: [],
      snapshots: [],
      importLogs: [],
    });
  });
});
