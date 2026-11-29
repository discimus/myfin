import { LocalPreferencesRepository } from '../../src/infrastructure/storage/local-preferences-repository.js';

class MemoryStorage {
  #data = new Map();

  getItem(key) {
    return this.#data.get(key) ?? null;
  }

  setItem(key, value) {
    this.#data.set(key, String(value));
  }

  removeItem(key) {
    this.#data.delete(key);
  }
}

describe('LocalPreferencesRepository', () => {
  it('salva, mescla e remove overrides por transação', () => {
    const repository = new LocalPreferencesRepository({ storage: new MemoryStorage() });

    repository.saveOverride('tx:1', { categoryId: 'groceries' });
    repository.saveOverride('tx:1', { excluded: true });

    expect(repository.getOverrides()['tx:1']).toEqual({
      categoryId: 'groceries',
      excluded: true,
    });

    repository.deleteOverride('tx:1');
    expect(repository.getOverrides()).toEqual({});
  });

  it('substitui overrides em lote', () => {
    const repository = new LocalPreferencesRepository({ storage: new MemoryStorage() });

    repository.setOverrides({
      'tx:1': { categoryId: 'leisure' },
      'tx:2': { excluded: true },
    });

    expect(repository.getOverrides()).toEqual({
      'tx:1': { categoryId: 'leisure' },
      'tx:2': { excluded: true },
    });
  });

  it('normaliza, substitui e limita regras', () => {
    const repository = new LocalPreferencesRepository({ storage: new MemoryStorage() });

    repository.addRule({ keyword: 'Mercado do Bairro', categoryId: 'groceries' });
    repository.addRule({ keyword: 'mercado do bairro', categoryId: 'leisure' });

    expect(repository.getRules()).toEqual([
      { keyword: 'mercado do bairro', categoryId: 'leisure' },
    ]);
    expect(repository.addRule({ keyword: 'x', categoryId: 'inexistente' })).toHaveLength(1);
  });

  it('salva apenas orçamentos válidos e positivos', () => {
    const repository = new LocalPreferencesRepository({ storage: new MemoryStorage() });

    repository.setBudget('groceries', 500);
    repository.setBudget('leisure', 120.5);
    repository.setBudget('inexistente', 100);
    repository.setBudget('groceries', 0);

    expect(repository.getBudgets()).toEqual({ leisure: 120.5 });
  });

  it('registra e persiste a memória de comerciantes', () => {
    const storage = new MemoryStorage();
    const repository = new LocalPreferencesRepository({ storage });

    repository.recordMerchantCategory('Supermercado Extra', 'groceries');
    repository.recordMerchantCategory('SUPERMERCADO EXTRA', 'groceries');

    expect(repository.getMerchantMemory()['supermercado extra'].counts).toEqual({
      groceries: 2,
    });

    const reloaded = new LocalPreferencesRepository({ storage });
    expect(reloaded.getMerchantMemory()['supermercado extra'].counts).toEqual({
      groceries: 2,
    });

    reloaded.setMerchantMemory({
      mercado: { label: 'Mercado', counts: { groceries: 1 } },
    });
    expect(reloaded.getMerchantMemory()).toEqual({
      mercado: { label: 'Mercado', counts: { groceries: 1 } },
    });
  });

  it('limpa todas as preferências', () => {
    const repository = new LocalPreferencesRepository({ storage: new MemoryStorage() });
    repository.saveOverride('tx:1', { categoryId: 'leisure' });
    repository.addRule({ keyword: 'teste', categoryId: 'leisure' });
    repository.setBudget('leisure', 100);
    repository.recordMerchantCategory('Loja', 'shopping');

    repository.clear();

    expect(repository.getOverrides()).toEqual({});
    expect(repository.getRules()).toEqual([]);
    expect(repository.getBudgets()).toEqual({});
    expect(repository.getMerchantMemory()).toEqual({});
  });

  it('funciona em memória quando o armazenamento é indisponível', () => {
    const repository = new LocalPreferencesRepository({ storage: null });
    repository.saveOverride('tx:1', { categoryId: 'leisure' });

    expect(repository.getOverrides()['tx:1'].categoryId).toBe('leisure');
  });
});
