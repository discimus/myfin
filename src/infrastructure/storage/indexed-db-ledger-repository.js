import { LedgerRepository } from '../../core/ports/ledger-repository.js';

const DB_NAME = 'myfin-ledger';
const DB_VERSION = 3;
const STORES = Object.freeze({
  accounts: 'accounts',
  snapshots: 'balanceSnapshots',
  imports: 'imports',
  importTransactions: 'importTransactions',
  importLogs: 'importLogs',
});

/**
 * Ledger local em IndexedDB. Um único banco guarda todas as contas, suas
 * importações e snapshots. A gravação de uma importação acontece em uma
 * transação IndexedDB: conta, importação, extrato e saldos entram juntos.
 */
export class IndexedDbLedgerRepository extends LedgerRepository {
  #dbPromise = null;
  #name;
  #version;

  /**
   * @param {{ name?: string, version?: number }} [options]
   */
  constructor({ name = DB_NAME, version = DB_VERSION } = {}) {
    super();
    this.#name = name;
    this.#version = version;
  }

  async load() {
    const db = await this.#open();
    const transaction = db.transaction(Object.values(STORES), 'readonly');
    const done = transactionDone(transaction);
    const [accounts, imports, importTransactions, snapshots, importLogs] = await Promise.all([
      readAll(transaction.objectStore(STORES.accounts)),
      readAll(transaction.objectStore(STORES.imports)),
      readAll(transaction.objectStore(STORES.importTransactions)),
      readAll(transaction.objectStore(STORES.snapshots)),
      readAll(transaction.objectStore(STORES.importLogs)),
    ]);
    await done;

    return {
      accounts: accounts.sort((first, second) =>
        String(first.createdAt).localeCompare(String(second.createdAt)),
      ),
      imports: imports.sort((first, second) =>
        String(second.importedAt).localeCompare(String(first.importedAt)),
      ),
      importTransactions,
      snapshots: snapshots.sort((first, second) => first.date.localeCompare(second.date)),
      importLogs: importLogs.sort((first, second) =>
        String(second.createdAt).localeCompare(String(first.createdAt)),
      ),
    };
  }

  async saveImport({ account, importRecord, transactions, snapshots = [], logRecord = null }) {
    const db = await this.#open();
    const transaction = db.transaction(Object.values(STORES), 'readwrite');
    const done = transactionDone(transaction);
    const importsStore = transaction.objectStore(STORES.imports);
    let existingImport = null;

    const writeImport = () => {
      transaction.objectStore(STORES.accounts).put(account);
      importsStore.put(importRecord);

      const records = transaction.objectStore(STORES.importTransactions);

      for (const record of transactions) {
        records.put(record);
      }

      const snapshotStore = transaction.objectStore(STORES.snapshots);

      for (const snapshot of snapshots) {
        snapshotStore.put(snapshot);
      }

      if (logRecord) {
        transaction.objectStore(STORES.importLogs).put(logRecord);
      }
    };

    if (importRecord.fileHash && importsStore.indexNames.contains('accountFileHash')) {
      const request = importsStore
        .index('accountFileHash')
        .get([importRecord.accountId, importRecord.fileHash]);

      request.onsuccess = () => {
        existingImport = request.result ?? null;

        if (!existingImport) {
          writeImport();
        }
      };
      request.onerror = () => transaction.abort();
    } else {
      writeImport();
    }

    await done;

    return {
      created: !existingImport,
      import: existingImport ?? importRecord,
    };
  }

  async saveImportLog(log) {
    const db = await this.#open();
    const transaction = db.transaction(STORES.importLogs, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.importLogs).put(log);
    await done;
  }

  async deleteImportLog(logId) {
    const db = await this.#open();
    const transaction = db.transaction(STORES.importLogs, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.importLogs).delete(logId);
    await done;
  }

  async saveAccount(account) {
    const db = await this.#open();
    const transaction = db.transaction(STORES.accounts, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.accounts).put(account);
    await done;
  }

  async saveSnapshot(snapshot) {
    const db = await this.#open();
    const transaction = db.transaction(STORES.snapshots, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.snapshots).put(snapshot);
    await done;
  }

  async deleteSnapshot(snapshotId) {
    const db = await this.#open();
    const transaction = db.transaction(STORES.snapshots, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.snapshots).delete(snapshotId);
    await done;
  }

  async deleteImport(importId) {
    const db = await this.#open();
    const transaction = db.transaction(
      [STORES.imports, STORES.importTransactions, STORES.snapshots],
      'readwrite',
    );
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.imports).delete(importId);
    await deleteByIndex(transaction.objectStore(STORES.importTransactions), 'importId', importId);
    await deleteByIndex(transaction.objectStore(STORES.snapshots), 'importId', importId);
    await done;
  }

  async deleteAccount(accountId) {
    const db = await this.#open();
    const transaction = db.transaction(Object.values(STORES), 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORES.accounts).delete(accountId);
    await deleteByIndex(transaction.objectStore(STORES.imports), 'accountId', accountId);
    await deleteByIndex(transaction.objectStore(STORES.importTransactions), 'accountId', accountId);
    await deleteByIndex(transaction.objectStore(STORES.snapshots), 'accountId', accountId);
    await done;
  }

  async clear() {
    const db = await this.#open();
    const transaction = db.transaction(Object.values(STORES), 'readwrite');
    const done = transactionDone(transaction);

    for (const storeName of Object.values(STORES)) {
      transaction.objectStore(storeName).clear();
    }

    await done;
  }

  async #open() {
    if (!this.#dbPromise) {
      this.#dbPromise = new Promise((resolve, reject) => {
        let settled = false;
        let blockedTimer = null;
        const request = indexedDB.open(this.#name, this.#version);

        const fail = (error) => {
          if (settled) {
            return;
          }

          settled = true;

          if (blockedTimer) {
            clearTimeout(blockedTimer);
            blockedTimer = null;
          }

          this.#dbPromise = null;
          reject(error);
        };

        request.onupgradeneeded = () => {
          const db = request.result;
          const accounts = db.objectStoreNames.contains(STORES.accounts)
            ? request.transaction.objectStore(STORES.accounts)
            : db.createObjectStore(STORES.accounts, { keyPath: 'id' });

          if (!accounts.indexNames.contains('fingerprint')) {
            accounts.createIndex('fingerprint', 'fingerprint', { unique: false });
          }

          if (!db.objectStoreNames.contains(STORES.snapshots)) {
            const snapshots = db.createObjectStore(STORES.snapshots, { keyPath: 'id' });
            snapshots.createIndex('accountId', 'accountId', { unique: false });
            snapshots.createIndex('importId', 'importId', { unique: false });
          }

          if (!db.objectStoreNames.contains(STORES.imports)) {
            const imports = db.createObjectStore(STORES.imports, { keyPath: 'id' });
            imports.createIndex('accountId', 'accountId', { unique: false });
            imports.createIndex('fileHash', 'fileHash', { unique: false });
            imports.createIndex('accountFileHash', ['accountId', 'fileHash'], { unique: false });
          } else {
            const imports = request.transaction.objectStore(STORES.imports);

            if (!imports.indexNames.contains('accountFileHash')) {
              imports.createIndex('accountFileHash', ['accountId', 'fileHash'], { unique: false });
            }
          }

          if (!db.objectStoreNames.contains(STORES.importTransactions)) {
            const records = db.createObjectStore(STORES.importTransactions, { keyPath: 'id' });
            records.createIndex('accountId', 'accountId', { unique: false });
            records.createIndex('importId', 'importId', { unique: false });
            records.createIndex('fitid', 'fitid', { unique: false });
          }

          if (!db.objectStoreNames.contains(STORES.importLogs)) {
            const logs = db.createObjectStore(STORES.importLogs, { keyPath: 'id' });
            logs.createIndex('createdAt', 'createdAt', { unique: false });
            logs.createIndex('status', 'status', { unique: false });
            logs.createIndex('accountId', 'accountId', { unique: false });
            logs.createIndex('importId', 'importId', { unique: false });
          }
        };

        request.onsuccess = () => {
          const db = request.result;

          if (settled) {
            db.close();
            return;
          }

          settled = true;

          if (blockedTimer) {
            clearTimeout(blockedTimer);
            blockedTimer = null;
          }

          const missingStores = Object.values(STORES).filter(
            (storeName) => !db.objectStoreNames.contains(storeName),
          );

          if (missingStores.length > 0) {
            db.close();
            this.#dbPromise = null;
            reject(
              new Error(
                `O banco local est? incompat?vel. Stores ausentes: ${missingStores.join(', ')}.`,
              ),
            );
            return;
          }

          db.onversionchange = () => {
            db.close();
            this.#dbPromise = null;
          };
          resolve(db);
        };

        request.onerror = () => fail(request.error ?? new Error('Falha ao abrir o banco local.'));

        request.onblocked = () => {
          if (blockedTimer) {
            return;
          }

          blockedTimer = setTimeout(() => {
            const error = new Error(
              'O banco local est? aberto em outra aba. Feche as outras abas do MyFin e tente novamente.',
            );
            error.name = 'StorageBlockedError';
            error.code = 'STORAGE_BLOCKED';
            fail(error);
          }, 10_000);
        };
      });
    }

    return this.#dbPromise;
  }
}

/**
 * @param {IDBObjectStore} store
 * @returns {Promise<Array>}
 */
function readAll(store) {
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = () => reject(request.error);
  });
}

/**
 * @param {IDBObjectStore} store
 * @param {string} indexName
 * @param {IDBValidKey} key
 * @returns {Promise<void>}
 */
function deleteByIndex(store, indexName, key) {
  return new Promise((resolve, reject) => {
    if (!store.indexNames.contains(indexName)) {
      resolve();
      return;
    }

    const request = store.index(indexName).openKeyCursor(IDBKeyRange.only(key));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;

      if (!cursor) {
        resolve();
        return;
      }

      const deletion = store.delete(cursor.primaryKey);
      deletion.onerror = () => reject(deletion.error);
      deletion.onsuccess = () => cursor.continue();
    };
  });
}

/**
 * @param {IDBTransaction} transaction
 * @returns {Promise<void>}
 */
function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transação cancelada.'));
  });
}
