import { SessionRepository } from '../../core/ports/session-repository.js';
import { deserializeSession, serializeSession } from './session-serializer.js';

const DB_NAME = 'myfin';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
const LAST_SESSION_ID = 'last';

/**
 * Persiste a última sessão no IndexedDB. IndexedDB é usado no lugar do
 * localStorage porque extratos OFX podem ultrapassar o limite de alguns MB.
 */
export class IndexedDbSessionRepository extends SessionRepository {
  #dbPromise = null;

  async save({ account, transactions }) {
    const record = serializeSession({ account, transactions });
    const db = await this.#open();
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORE_NAME).put(record);
    await done;

    return { savedAt: record.savedAt };
  }

  async load() {
    const db = await this.#open();
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const done = transactionDone(transaction);
    const request = transaction.objectStore(STORE_NAME).get(LAST_SESSION_ID);
    const [record] = await Promise.all([requestDone(request), done]);

    return deserializeSession(record);
  }

  async clear() {
    const db = await this.#open();
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORE_NAME).delete(LAST_SESSION_ID);
    await done;
  }

  /**
   * @returns {Promise<IDBDatabase>}
   */
  #open() {
    if (this.#dbPromise) {
      return this.#dbPromise;
    }

    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB não está disponível neste navegador.'));
    }

    this.#dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Falha ao abrir o IndexedDB.'));
      request.onblocked = () => reject(new Error('O IndexedDB está bloqueado por outra aba.'));
    }).catch((error) => {
      this.#dbPromise = null;
      throw error;
    });

    return this.#dbPromise;
  }
}

/**
 * @param {IDBRequest} request
 * @returns {Promise<any>}
 */
function requestDone(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha no IndexedDB.'));
  });
}

/**
 * @param {IDBTransaction} transaction
 * @returns {Promise<void>}
 */
function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Falha na transação do IndexedDB.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Transação do IndexedDB cancelada.'));
  });
}
