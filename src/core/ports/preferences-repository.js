/**
 * Porta de preferências locais: overrides por transação, regras de
 * categorização e orçamentos mensais por categoria.
 */
export class PreferencesRepository {
  getOverrides() {
    throw new Error('PreferencesRepository.getOverrides não implementado.');
  }

  saveOverride(_key, _override) {
    throw new Error('PreferencesRepository.saveOverride não implementado.');
  }

  deleteOverride(_key) {
    throw new Error('PreferencesRepository.deleteOverride não implementado.');
  }

  /**
   * @param {Record<string, Object>} _overrides
   * @returns {Record<string, Object>}
   */
  setOverrides(_overrides) {
    throw new Error('PreferencesRepository.setOverrides não implementado.');
  }

  getRules() {
    throw new Error('PreferencesRepository.getRules não implementado.');
  }

  addRule(_rule) {
    throw new Error('PreferencesRepository.addRule não implementado.');
  }

  getBudgets() {
    throw new Error('PreferencesRepository.getBudgets não implementado.');
  }

  setBudget(_categoryId, _value) {
    throw new Error('PreferencesRepository.setBudget não implementado.');
  }

  /**
   * @returns {import('../domain/merchant-memory.js').MerchantMemory}
   */
  getMerchantMemory() {
    throw new Error('PreferencesRepository.getMerchantMemory não implementado.');
  }

  /**
   * @param {string} _merchant
   * @param {string} _categoryId
   * @returns {import('../domain/merchant-memory.js').MerchantMemory}
   */
  recordMerchantCategory(_merchant, _categoryId) {
    throw new Error('PreferencesRepository.recordMerchantCategory não implementado.');
  }

  /**
   * @param {import('../domain/merchant-memory.js').MerchantMemory} _memory
   * @returns {import('../domain/merchant-memory.js').MerchantMemory}
   */
  setMerchantMemory(_memory) {
    throw new Error('PreferencesRepository.setMerchantMemory não implementado.');
  }

  clear() {
    throw new Error('PreferencesRepository.clear não implementado.');
  }
}
