import {
  getCategoryLabel,
  inferCategory,
  normalizeMerchant,
  normalizeText,
} from '../../src/core/domain/category.js';

describe('category helpers', () => {
  it('normaliza texto e comerciantes', () => {
    expect(normalizeText('  Supermercado São Paulo LTDA 1234 ')).toBe(
      'supermercado sao paulo ltda 1234',
    );
    expect(normalizeMerchant('SUPERMERCADO EXTRA LTDA 1234')).toBe('Supermercado Extra');
    expect(normalizeMerchant('PIX JOAO DA SILVA')).toBe('Joao da Silva');
    expect(normalizeMerchant('')).toBe('Sem descrição');
  });

  it('infere categorias por descrição, tipo e sinal', () => {
    expect(
      inferCategory({ description: 'Salário ACME', amount: 6200, type: 'CREDIT' }).categoryId,
    ).toBe('salary');
    expect(
      inferCategory({ description: 'Supermercado Extra', amount: -250, type: 'DEBIT' }).categoryId,
    ).toBe('groceries');
    expect(
      inferCategory({ description: 'NETFLIX.COM', amount: -39.9, type: 'DEBIT' }).categoryId,
    ).toBe('subscriptions');
    expect(
      inferCategory({ description: 'Estorno Supermercado', amount: 45.9, type: 'CREDIT' }).isRefund,
    ).toBe(true);
    expect(
      inferCategory({ description: 'Transferência para poupança', amount: -500, type: 'TRANSFER' })
        .isTransfer,
    ).toBe(true);
    expect(
      inferCategory({ description: 'Comerciante XYZ', amount: -100, type: 'DEBIT' }).categoryId,
    ).toBeNull();
    expect(
      inferCategory({ description: 'Compra foi aprovada', amount: -10, type: 'DEBIT' }).categoryId,
    ).toBeNull();
    expect(
      inferCategory({ description: 'Pedido 199', amount: -10, type: 'DEBIT' }).categoryId,
    ).toBeNull();
  });

  it('aplica regras personalizadas antes das regras padrão', () => {
    const result = inferCategory({ description: 'Mercado do bairro', amount: -50, type: 'DEBIT' }, [
      { keyword: 'mercado do bairro', categoryId: 'leisure' },
    ]);

    expect(result.categoryId).toBe('leisure');
  });

  it('retorna rótulo seguro para categoria desconhecida', () => {
    expect(getCategoryLabel(null)).toBe('Sem categoria');
    expect(getCategoryLabel('inexistente')).toBe('Sem categoria');
  });
});
