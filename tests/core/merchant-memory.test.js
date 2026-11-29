import {
  MERCHANT_MEMORY_LIMIT,
  recordMerchantCategory,
  sanitizeMerchantMemory,
  suggestMerchantCategory,
} from '../../src/core/domain/merchant-memory.js';

const merchant = 'Supermercado Extra';

function memoryWith(categoryId, times = 1) {
  let memory = {};

  for (let index = 0; index < times; index += 1) {
    memory = recordMerchantCategory(memory, merchant, categoryId);
  }

  return memory;
}

describe('merchant-memory', () => {
  it('registra confirmações sem alterar a memória original', () => {
    const first = recordMerchantCategory({}, merchant, 'groceries');
    const second = recordMerchantCategory(first, merchant, 'groceries');

    expect(first['supermercado extra'].counts).toEqual({ groceries: 1 });
    expect(second['supermercado extra'].counts).toEqual({ groceries: 2 });
  });

  it('sugere a categoria majoritária com confiança', () => {
    const memory = memoryWith('groceries', 3);
    const suggestion = suggestMerchantCategory(memory, 'SUPERMERCADO EXTRA');

    expect(suggestion).toMatchObject({
      categoryId: 'groceries',
      evidence: 'Supermercado Extra',
      occurrences: 3,
      total: 3,
      similarity: 1,
    });
    expect(suggestion.confidence).toBe(0.8);
  });

  it('chega a 95% com evidência suficiente', () => {
    const memory = memoryWith('groceries', 18);
    const suggestion = suggestMerchantCategory(memory, 'Supermercado Extra');

    expect(suggestion.confidence).toBe(0.95);
    expect(suggestion.total).toBe(18);
  });

  it('usa similaridade para variações de nome', () => {
    const memory = memoryWith('groceries', 18);
    const suggestion = suggestMerchantCategory(memory, 'Supermercado Extra Centro');

    expect(suggestion?.categoryId).toBe('groceries');
    expect(suggestion.similarity).toBeLessThan(1);
    expect(suggestion.confidence).toBeGreaterThan(0.7);
  });

  it('não escolhe categoria em caso de empate', () => {
    let memory = recordMerchantCategory({}, merchant, 'groceries');
    memory = recordMerchantCategory(memory, merchant, 'shopping');

    expect(suggestMerchantCategory(memory, merchant)).toBeNull();
  });

  it('ignora transferências, estornos, investimentos e categorias desconhecidas', () => {
    expect(recordMerchantCategory({}, merchant, 'transfer')).toEqual({});
    expect(recordMerchantCategory({}, merchant, 'refund')).toEqual({});
    expect(recordMerchantCategory({}, merchant, 'investments')).toEqual({});
    expect(recordMerchantCategory({}, merchant, 'inexistente')).toEqual({});
  });

  it('sanitiza valores inválidos vindos do armazenamento', () => {
    const memory = sanitizeMerchantMemory({
      'Supermercado Extra': {
        label: 'Supermercado Extra',
        counts: { groceries: 2, inexistente: 9, leisure: 0 },
      },
      '': { counts: { groceries: 1 } },
      invalid: null,
      'Loja X': { label: 'Loja X', counts: { shopping: 1.5 } },
    });

    expect(memory).toEqual({
      'supermercado extra': {
        label: 'Supermercado Extra',
        counts: { groceries: 2 },
      },
    });
  });

  it('limita o número de comerciantes mantendo os mais frequentes', () => {
    let memory = {};

    for (let index = 0; index <= MERCHANT_MEMORY_LIMIT; index += 1) {
      memory = recordMerchantCategory(memory, `Comerciante ${index}`, 'shopping');
    }

    expect(Object.keys(memory)).toHaveLength(MERCHANT_MEMORY_LIMIT);
  });

  it('retorna null para comerciante vazio ou memória vazia', () => {
    expect(suggestMerchantCategory({}, '')).toBeNull();
    expect(suggestMerchantCategory({}, merchant)).toBeNull();
  });
});
