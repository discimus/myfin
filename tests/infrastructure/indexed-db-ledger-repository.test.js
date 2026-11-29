import 'fake-indexeddb/auto';

import { Account } from '../../src/core/domain/account.js';
import { BalanceSnapshot } from '../../src/core/domain/balance-snapshot.js';
import { IndexedDbLedgerRepository } from '../../src/infrastructure/storage/indexed-db-ledger-repository.js';

let sequence = 0;

function createRepository() {
  sequence += 1;
  return new IndexedDbLedgerRepository({ name: `myfin-ledger-test-${sequence}` });
}

function accountRecord() {
  return new Account({
    id: 'acct-001-1234-1',
    nickname: 'Conta corrente',
    bankCode: '001',
    branch: '1234',
    accountNumber: '1',
  }).toJSON();
}

function importRecord(id = 'imp-1', accountId = 'acct-001-1234-1', fileHash = `hash-${id}`) {
  return {
    id,
    accountId,
    fileName: `${id}.ofx`,
    fileHash,
    importedAt: '2024-02-01T00:00:00.000Z',
    transactionCount: 1,
    duplicateCount: 0,
    currency: 'BRL',
    source: 'ofx',
  };
}

function transactionRecord(importId, id) {
  return {
    id: `${importId}:${id}`,
    importId,
    accountId: 'acct-001-1234-1',
    fitid: `fit-${id}`,
    postedAt: '2024-01-02T00:00:00.000Z',
    amount: 100,
    description: `Transação ${id}`,
    type: 'CREDIT',
    sequence: id,
  };
}

function snapshotRecord(id, importId = 'imp-1') {
  return new BalanceSnapshot({
    id,
    accountId: 'acct-001-1234-1',
    date: '2024-01-31',
    amount: 1000,
    source: 'ofx-ledger',
    importId,
  }).toJSON();
}

describe('IndexedDbLedgerRepository', () => {
  it('salva importação completa e carrega os dados ordenados', async () => {
    const repository = createRepository();
    const account = accountRecord();
    const snapshot = snapshotRecord('snap-1');
    const secondImport = { ...importRecord('imp-2'), importedAt: '2024-03-01T00:00:00.000Z' };

    await repository.saveImport({
      account,
      importRecord: importRecord(),
      transactions: [transactionRecord('imp-1', 1)],
      snapshots: [snapshot],
    });
    await repository.saveImport({
      account,
      importRecord: secondImport,
      transactions: [transactionRecord('imp-2', 2)],
    });

    const data = await repository.load();

    expect(data.accounts).toHaveLength(1);
    expect(data.imports).toHaveLength(2);
    expect(data.imports[0].id).toBe('imp-2');
    expect(data.importTransactions).toHaveLength(2);
    expect(data.snapshots[0].id).toBe('snap-1');
  });

  it('não duplica importação para o mesmo arquivo e conta', async () => {
    const repository = createRepository();
    const account = accountRecord();
    const first = await repository.saveImport({
      account,
      importRecord: importRecord('imp-1', account.id, 'same-hash'),
      transactions: [transactionRecord('imp-1', 1)],
      snapshots: [snapshotRecord('snap-1', 'imp-1')],
      logRecord: {
        id: 'log-imp-1',
        createdAt: '2024-02-01T00:00:00.000Z',
        status: 'success',
        importId: 'imp-1',
      },
    });
    const second = await repository.saveImport({
      account,
      importRecord: importRecord('imp-2', account.id, 'same-hash'),
      transactions: [transactionRecord('imp-2', 2)],
      snapshots: [snapshotRecord('snap-2', 'imp-2')],
      logRecord: {
        id: 'log-imp-2',
        createdAt: '2024-02-02T00:00:00.000Z',
        status: 'success',
        importId: 'imp-2',
      },
    });
    const data = await repository.load();

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.import.id).toBe('imp-1');
    expect(data.imports).toHaveLength(1);
    expect(data.importTransactions).toHaveLength(1);
    expect(data.snapshots).toHaveLength(1);
    expect(data.importLogs.map((log) => log.id)).toEqual(['log-imp-1']);
  });

  it('permite o mesmo arquivo em contas diferentes e grava logs avulsos', async () => {
    const repository = createRepository();
    const account = accountRecord();

    await repository.saveImport({
      account,
      importRecord: importRecord('imp-1', account.id, 'shared-hash'),
      transactions: [transactionRecord('imp-1', 1)],
    });
    await repository.saveImport({
      account,
      importRecord: importRecord('imp-2', 'acct-other', 'shared-hash'),
      transactions: [transactionRecord('imp-2', 2)],
    });
    await repository.saveImportLog({
      id: 'log-fail',
      createdAt: '2024-02-03T00:00:00.000Z',
      status: 'failed',
    });

    const data = await repository.load();

    expect(data.imports).toHaveLength(2);
    expect(data.importLogs.map((log) => log.id)).toEqual(['log-fail']);
  });

  it('gerencia contas e snapshots individualmente', async () => {
    const repository = createRepository();
    const account = accountRecord();

    await repository.saveAccount(account);
    await repository.saveSnapshot(snapshotRecord('snap-1'));
    expect((await repository.load()).snapshots).toHaveLength(1);

    await repository.deleteSnapshot('snap-1');
    expect((await repository.load()).snapshots).toHaveLength(0);
  });

  it('exclui uma importação e seus registros exclusivos', async () => {
    const repository = createRepository();
    const account = accountRecord();

    await repository.saveImport({
      account,
      importRecord: importRecord('imp-1'),
      transactions: [transactionRecord('imp-1', 1)],
      snapshots: [snapshotRecord('snap-1', 'imp-1')],
    });
    await repository.saveImport({
      account,
      importRecord: importRecord('imp-2'),
      transactions: [transactionRecord('imp-2', 2)],
      snapshots: [snapshotRecord('snap-2', 'imp-2')],
    });

    await repository.deleteImport('imp-1');
    const data = await repository.load();

    expect(data.imports.map((record) => record.id)).toEqual(['imp-2']);
    expect(data.importTransactions).toHaveLength(1);
    expect(data.importTransactions[0].importId).toBe('imp-2');
    expect(data.snapshots.map((record) => record.id)).toEqual(['snap-2']);
  });

  it('exclui uma conta com importações, transações e snapshots', async () => {
    const repository = createRepository();

    await repository.saveImport({
      account: accountRecord(),
      importRecord: importRecord('imp-1'),
      transactions: [transactionRecord('imp-1', 1)],
      snapshots: [snapshotRecord('snap-1')],
    });

    await repository.deleteAccount('acct-001-1234-1');
    const data = await repository.load();

    expect(data.accounts).toHaveLength(0);
    expect(data.imports).toHaveLength(0);
    expect(data.importTransactions).toHaveLength(0);
    expect(data.snapshots).toHaveLength(0);
  });

  it('migra o banco v1 e cria o índice de idempotência', async () => {
    sequence += 1;
    const name = `myfin-ledger-migration-${sequence}`;

    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);

      request.onupgradeneeded = () => {
        const db = request.result;
        const accounts = db.createObjectStore('accounts', { keyPath: 'id' });
        accounts.createIndex('fingerprint', 'fingerprint', { unique: false });
        const snapshots = db.createObjectStore('balanceSnapshots', { keyPath: 'id' });
        snapshots.createIndex('accountId', 'accountId', { unique: false });
        snapshots.createIndex('importId', 'importId', { unique: false });
        const imports = db.createObjectStore('imports', { keyPath: 'id' });
        imports.createIndex('accountId', 'accountId', { unique: false });
        imports.createIndex('fileHash', 'fileHash', { unique: false });
        const records = db.createObjectStore('importTransactions', { keyPath: 'id' });
        records.createIndex('accountId', 'accountId', { unique: false });
        records.createIndex('importId', 'importId', { unique: false });
        records.createIndex('fitid', 'fitid', { unique: false });
        const transaction = request.transaction;
        transaction.objectStore('accounts').put(accountRecord());
        transaction.objectStore('imports').put(importRecord('imp-old'));
        transaction.objectStore('importTransactions').put(transactionRecord('imp-old', 1));
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });

    const repository = new IndexedDbLedgerRepository({ name });
    const data = await repository.load();

    expect(data.imports).toHaveLength(1);
    expect(data.importLogs).toEqual([]);

    const duplicate = await repository.saveImport({
      account: accountRecord(),
      importRecord: importRecord('imp-new', 'acct-001-1234-1', 'hash-imp-old'),
      transactions: [],
    });

    expect(duplicate.created).toBe(false);
    expect(duplicate.import.id).toBe('imp-old');
  });

  it('repara banco v2 sem importLogs ao migrar para v3', async () => {
    sequence += 1;
    const name = `myfin-ledger-v2-broken-${sequence}`;

    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 2);

      request.onupgradeneeded = () => {
        const db = request.result;
        const accounts = db.createObjectStore('accounts', { keyPath: 'id' });
        accounts.createIndex('fingerprint', 'fingerprint', { unique: false });
        const snapshots = db.createObjectStore('balanceSnapshots', { keyPath: 'id' });
        snapshots.createIndex('accountId', 'accountId', { unique: false });
        snapshots.createIndex('importId', 'importId', { unique: false });
        const imports = db.createObjectStore('imports', { keyPath: 'id' });
        imports.createIndex('accountId', 'accountId', { unique: false });
        imports.createIndex('fileHash', 'fileHash', { unique: false });
        const records = db.createObjectStore('importTransactions', { keyPath: 'id' });
        records.createIndex('accountId', 'accountId', { unique: false });
        records.createIndex('importId', 'importId', { unique: false });
        records.createIndex('fitid', 'fitid', { unique: false });
        const transaction = request.transaction;
        transaction.objectStore('accounts').put(accountRecord());
        transaction.objectStore('imports').put(importRecord('imp-old'));
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });

    const repository = new IndexedDbLedgerRepository({ name });
    const data = await repository.load();
    await repository.saveImportLog({ id: 'log-1', createdAt: '2024-01-01', status: 'success' });
    const after = await repository.load();

    expect(data.imports).toHaveLength(1);
    expect(data.importLogs).toEqual([]);
    expect(after.importLogs.map((log) => log.id)).toEqual(['log-1']);
  });

  it('limpa todo o ledger', async () => {
    const repository = createRepository();

    await repository.saveImport({
      account: accountRecord(),
      importRecord: importRecord('imp-1'),
      transactions: [transactionRecord('imp-1', 1)],
      snapshots: [snapshotRecord('snap-1')],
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
