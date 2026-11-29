import { PreferencesRepository } from '../../core/ports/preferences-repository.js';
import { CATEGORY_BY_ID, normalizeText } from '../../core/domain/category.js';
import {
  recordMerchantCategory,
  sanitizeMerchantMemory,
} from '../../core/domain/merchant-memory.js';

const KEYS = Object.freeze({
  overrides: 'myfin:overrides',
  rules: 'myfin:rules',
  budgets: 'myfin:budgets',
  merchantMemory: 'myfin:merchant-memory',
});

/**
 * Preferências pequenas e locais (categorias, regras e orçamentos).
 * OFX e transações não passam por aqui; eles usam IndexedDB.
 */
export class LocalPreferencesRepository extends PreferencesRepository {
  #storage = null;
  #memory = new Map();

  /**
   * @param {{ storage?: Storage|null }} [options]
   */
  constructor({ storage } = {}) {
    super();

    if (storage !== undefined) {
      this.#storage = storage;
      return;
    }

    try {
      this.#storage = globalThis.localStorage ?? null;
    } catch {
      this.#storage = null;
    }
  }

  getOverrides() {
    const value = this.#read(KEYS.overrides, {});

    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  /**
   * @param {string} key
   * @param {{ categoryId?: string|null, isTransfer?: boolean, isRefund?: boolean, excluded?: boolean }} override
   */
  saveOverride(key, override) {
    if (!key || !override || typeof override !== 'object') {
      return this.getOverrides();
    }

    const overrides = this.getOverrides();
    overrides[String(key)] = {
      ...(overrides[String(key)] ?? {}),
      ...override,
    };
    this.#write(KEYS.overrides, overrides);

    return overrides;
  }

  /**
   * @param {string} key
   */
  deleteOverride(key) {
    const overrides = this.getOverrides();
    delete overrides[String(key)];
    this.#write(KEYS.overrides, overrides);

    return overrides;
  }

  /**
   * @param {Record<string, Object>} overrides
   * @returns {Record<string, Object>}
   */
  setOverrides(overrides) {
    const safe =
      overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {};
    this.#write(KEYS.overrides, safe);

    return safe;
  }

  getRules() {
    const value = this.#read(KEYS.rules, []);

    if (!Array.isArray(value)) {
      return [];
    }

    return value.filter(
      (rule) =>
        rule &&
        typeof rule.keyword === 'string' &&
        rule.keyword.trim() &&
        CATEGORY_BY_ID.has(rule.categoryId),
    );
  }

  /**
   * @param {{ keyword: string, categoryId: string }} rule
   */
  addRule(rule) {
    const keyword = normalizeText(rule?.keyword);

    if (!keyword || !CATEGORY_BY_ID.has(rule?.categoryId)) {
      return this.getRules();
    }

    const rules = this.getRules().filter((candidate) => candidate.keyword !== keyword);
    rules.unshift({ keyword, categoryId: rule.categoryId });
    this.#write(KEYS.rules, rules.slice(0, 200));

    return rules;
  }

  getBudgets() {
    const value = this.#read(KEYS.budgets, {});

    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(value)
        .map(([categoryId, amount]) => [categoryId, Number(amount)])
        .filter(
          ([categoryId, amount]) =>
            CATEGORY_BY_ID.has(categoryId) && Number.isFinite(amount) && amount > 0,
        ),
    );
  }

  /**
   * @param {string} categoryId
   * @param {number} value
   */
  setBudget(categoryId, value) {
    if (!CATEGORY_BY_ID.has(categoryId)) {
      return this.getBudgets();
    }

    const budgets = this.getBudgets();
    const amount = Number(value);

    if (Number.isFinite(amount) && amount > 0) {
      budgets[categoryId] = Math.round(amount * 100) / 100;
    } else {
      delete budgets[categoryId];
    }

    this.#write(KEYS.budgets, budgets);

    return budgets;
  }

  /**
   * @returns {import('../../core/domain/merchant-memory.js').MerchantMemory}
   */
  getMerchantMemory() {
    return sanitizeMerchantMemory(this.#read(KEYS.merchantMemory, {}));
  }

  /**
   * @param {string} merchant
   * @param {string} categoryId
   * @returns {import('../../core/domain/merchant-memory.js').MerchantMemory}
   */
  recordMerchantCategory(merchant, categoryId) {
    const memory = recordMerchantCategory(this.getMerchantMemory(), merchant, categoryId);
    this.#write(KEYS.merchantMemory, memory);

    return memory;
  }

  /**
   * @param {import('../../core/domain/merchant-memory.js').MerchantMemory} memory
   * @returns {import('../../core/domain/merchant-memory.js').MerchantMemory}
   */
  setMerchantMemory(memory) {
    const sanitized = sanitizeMerchantMemory(memory);
    this.#write(KEYS.merchantMemory, sanitized);

    return sanitized;
  }

  clear() {
    for (const key of Object.values(KEYS)) {
      this.#remove(key);
    }

    this.#memory.clear();
  }

  /**
   * @param {string} key
   * @param {unknown} fallback
   * @returns {any}
   */
  #read(key, fallback) {
    try {
      const raw = this.#storage ? this.#storage.getItem(key) : this.#memory.get(key);

      if (raw === null || raw === undefined) {
        return fallback;
      }

      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  /**
   * @param {string} key
   * @param {unknown} value
   */
  #write(key, value) {
    const serialized = JSON.stringify(value);

    if (this.#storage) {
      try {
        this.#storage.setItem(key, serialized);
      } catch {
        this.#memory.set(key, serialized);
      }
    } else {
      this.#memory.set(key, serialized);
    }
  }

  /**
   * @param {string} key
   */
  #remove(key) {
    this.#memory.delete(key);

    if (this.#storage) {
      try {
        this.#storage.removeItem(key);
      } catch {
        // Sem armazenamento persistente disponível.
      }
    }
  }
}
