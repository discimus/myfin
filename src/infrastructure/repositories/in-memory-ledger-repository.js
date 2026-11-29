import { LedgerRepository } from '../../core/ports/ledger-repository.js';

/**
 * Ledger descartável usado pelo modo demonstração. Nada é persistido:
 * contas, importações, transações, snapshots e logs vivem apenas em memória.
 */
export class InMemoryLedgerRepository extends LedgerRepository {
  #accounts = [];
  #imports = [];
  #importTransactions = [];
  #snapshots = [];
  #importLogs = [];

  async load() {
    return {
      accounts: sortAccounts(this.#accounts),
      imports: sortImports(this.#imports),
      importTransactions: clone(this.#importTransactions),
      snapshots: sortSnapshots(this.#snapshots),
      importLogs: sortLogs(this.#importLogs),
    };
  }

  async saveImport({ account, importRecord, transactions, snapshots = [], logRecord = null }) {
    const existing =
      importRecord.fileHash &&
      this.#imports.find(
        (record) =>
          record.accountId === importRecord.accountId && record.fileHash === importRecord.fileHash,
      );

    if (existing) {
      return { created: false, import: clone(existing) };
    }

    upsert(this.#accounts, account);
    upsert(this.#imports, importRecord);

    for (const record of transactions) {
      upsert(this.#importTransactions, record);
    }

    for (const snapshot of snapshots) {
      upsert(this.#snapshots, snapshot);
    }

    if (logRecord) {
      upsert(this.#importLogs, logRecord);
    }

    return { created: true, import: clone(importRecord) };
  }

  async saveImportLog(log) {
    upsert(this.#importLogs, log);
  }

  async saveAccount(account) {
    upsert(this.#accounts, account);
  }

  async saveSnapshot(snapshot) {
    upsert(this.#snapshots, snapshot);
  }

  async deleteSnapshot(snapshotId) {
    this.#snapshots = this.#snapshots.filter((snapshot) => snapshot.id !== snapshotId);
  }

  async deleteImport(importId) {
    this.#imports = this.#imports.filter((record) => record.id !== importId);
    this.#importTransactions = this.#importTransactions.filter(
      (record) => record.importId !== importId,
    );
    this.#snapshots = this.#snapshots.filter((snapshot) => snapshot.importId !== importId);
  }

  async deleteImportLog(logId) {
    this.#importLogs = this.#importLogs.filter((log) => log.id !== logId);
  }

  async deleteAccount(accountId) {
    this.#accounts = this.#accounts.filter((account) => account.id !== accountId);
    this.#imports = this.#imports.filter((record) => record.accountId !== accountId);
    this.#importTransactions = this.#importTransactions.filter(
      (record) => record.accountId !== accountId,
    );
    this.#snapshots = this.#snapshots.filter((snapshot) => snapshot.accountId !== accountId);
  }

  async clear() {
    this.#accounts = [];
    this.#imports = [];
    this.#importTransactions = [];
    this.#snapshots = [];
    this.#importLogs = [];
  }
}

/**
 * @param {Array} collection
 * @param {Object} record
 */
function upsert(collection, record) {
  const index = collection.findIndex((candidate) => candidate.id === record.id);

  if (index === -1) {
    collection.push(clone(record));
  } else {
    collection[index] = clone(record);
  }
}

function sortAccounts(records) {
  return [...records]
    .sort((first, second) => String(first.createdAt).localeCompare(String(second.createdAt)))
    .map(clone);
}

function sortImports(records) {
  return [...records]
    .sort((first, second) => String(second.importedAt).localeCompare(String(first.importedAt)))
    .map(clone);
}

function sortSnapshots(records) {
  return [...records]
    .sort((first, second) => String(first.date).localeCompare(String(second.date)))
    .map(clone);
}

function sortLogs(records) {
  return [...records]
    .sort((first, second) => String(second.createdAt).localeCompare(String(first.createdAt)))
    .map(clone);
}

function clone(value) {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}
