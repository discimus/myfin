import { PurgeDemoData } from '../../src/application/usecases/purge-demo-data.js';

function repositoryWith({
  imports = [],
  accounts,
  snapshots = [],
  importTransactions = [],
  importLogs = [],
}) {
  const state = {
    imports: [...imports],
    accounts: [...(accounts ?? [])],
    snapshots: [...snapshots],
    importTransactions: [...importTransactions],
    importLogs: [...importLogs],
  };
  const deletedImports = [];
  const deletedAccounts = [];
  const deletedLogs = [];

  return {
    deletedImports,
    deletedAccounts,
    deletedLogs,
    async load() {
      return {
        imports: state.imports,
        accounts: state.accounts,
        snapshots: state.snapshots,
        importTransactions: state.importTransactions,
        importLogs: state.importLogs,
      };
    },
    async deleteImport(id) {
      deletedImports.push(id);
      state.imports = state.imports.filter((record) => record.id !== id);
      state.snapshots = state.snapshots.filter((snapshot) => snapshot.importId !== id);
      state.importTransactions = state.importTransactions.filter(
        (record) => record.importId !== id,
      );
    },
    async deleteImportLog(id) {
      deletedLogs.push(id);
      state.importLogs = state.importLogs.filter((log) => log.id !== id);
    },
    async deleteAccount(id) {
      deletedAccounts.push(id);
      state.accounts = state.accounts.filter((account) => account.id !== id);
    },
  };
}

describe('PurgeDemoData', () => {
  it('remove importações demo, logs e contas órfãs', async () => {
    const repository = repositoryWith({
      imports: [
        { id: 'demo-1', accountId: 'acct-demo', source: 'demo' },
        { id: 'real-1', accountId: 'acct-real', source: 'ofx' },
      ],
      accounts: [{ id: 'acct-demo' }, { id: 'acct-real' }],
      importTransactions: [
        { id: 'demo-1:0', importId: 'demo-1', accountId: 'acct-demo' },
        { id: 'real-1:0', importId: 'real-1', accountId: 'acct-real' },
      ],
      importLogs: [
        { id: 'log-demo', source: 'demo', importId: 'demo-1' },
        { id: 'log-real', source: 'ofx', importId: 'real-1' },
      ],
    });

    const result = await new PurgeDemoData({ repository }).execute();

    expect(result).toEqual({
      removedImports: 1,
      removedAccounts: 1,
      removedLogs: 1,
      removedAccountIds: ['acct-demo'],
    });
    expect(repository.deletedImports).toEqual(['demo-1']);
    expect(repository.deletedLogs).toEqual(['log-demo']);
    expect(repository.deletedAccounts).toEqual(['acct-demo']);
  });

  it('preserva conta que também tem importação real', async () => {
    const repository = repositoryWith({
      imports: [
        { id: 'demo-1', accountId: 'acct-1', source: 'demo' },
        { id: 'real-1', accountId: 'acct-1', source: 'ofx' },
      ],
      accounts: [{ id: 'acct-1' }],
    });

    const result = await new PurgeDemoData({ repository }).execute();

    expect(result.removedImports).toBe(1);
    expect(result.removedAccounts).toBe(0);
    expect(repository.deletedAccounts).toEqual([]);
  });

  it('preserva conta com snapshot manual', async () => {
    const repository = repositoryWith({
      imports: [{ id: 'demo-1', accountId: 'acct-1', source: 'demo' }],
      accounts: [{ id: 'acct-1' }],
      snapshots: [{ id: 'snap-manual', accountId: 'acct-1', source: 'manual' }],
    });

    const result = await new PurgeDemoData({ repository }).execute();

    expect(result.removedAccounts).toBe(0);
    expect(repository.deletedAccounts).toEqual([]);
  });

  it('reconhece demo legado pelo nome e pela conta de exemplo', async () => {
    const repository = repositoryWith({
      imports: [
        {
          id: 'legacy-demo',
          accountId: 'acct-demo-legacy',
          source: 'ofx',
          fileName: 'exemplo.ofx',
        },
      ],
      accounts: [
        {
          id: 'acct-demo-legacy',
          bankCode: '001',
          branch: '0001',
          accountNumber: '12345-6',
        },
      ],
    });

    const result = await new PurgeDemoData({ repository }).execute();

    expect(result.removedImports).toBe(1);
    expect(repository.deletedImports).toEqual(['legacy-demo']);
  });

  it('não remove exemplo.ofx de outra conta e não faz nada sem demo', async () => {
    const repository = repositoryWith({
      imports: [
        {
          id: 'real-exemplo',
          accountId: 'acct-real',
          source: 'ofx',
          fileName: 'exemplo.ofx',
        },
      ],
      accounts: [
        {
          id: 'acct-real',
          bankCode: '001',
          branch: '1234',
          accountNumber: '12345-6',
        },
      ],
    });

    const result = await new PurgeDemoData({ repository }).execute();

    expect(result).toEqual({
      removedImports: 0,
      removedAccounts: 0,
      removedLogs: 0,
      removedAccountIds: [],
    });
    expect(repository.deletedImports).toEqual([]);
    expect(repository.deletedAccounts).toEqual([]);
  });
});
