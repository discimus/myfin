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

  clear() {
    throw new Error('PreferencesRepository.clear não implementado.');
  }
}
