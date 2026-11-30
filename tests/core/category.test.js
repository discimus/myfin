import {
  getCategoryLabel,
  inferCategory,
  isCategoryCompatible,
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
    expect(normalizeMerchant('MP*SUPERMERCADO EXTRA')).toBe('Supermercado Extra');
    expect(normalizeMerchant('PAG*PADARIA')).toBe('Padaria');
    expect(normalizeMerchant('PAYPAL *SPOTIFY')).toBe('Spotify');
    expect(normalizeMerchant('LOJA 12.345.678/0001-90')).toBe('Loja');
    expect(normalizeMerchant('SUPERMERCADO PARCELA 03/12')).toBe('Supermercado');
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

  it('não cruza categorias de receita e despesa', () => {
    expect(
      inferCategory({ description: 'Supermercado Extra', amount: 100, type: 'CREDIT' }).categoryId,
    ).toBe('other-income');
    expect(
      inferCategory({ description: 'Salário ACME', amount: -100, type: 'DEBIT' }).categoryId,
    ).toBeNull();
    expect(isCategoryCompatible('refund', -10)).toBe(false);
    expect(isCategoryCompatible('refund', 10)).toBe(true);
    expect(isCategoryCompatible('investments', -10)).toBe(true);
    expect(isCategoryCompatible('investments', 10)).toBe(true);
  });

  it('ignora regra personalizada incompatível com o sinal', () => {
    const result = inferCategory({ description: 'Bônus', amount: -10, type: 'DEBIT' }, [
      { keyword: 'bonus', categoryId: 'other-income' },
    ]);

    expect(result.categoryId).toBeNull();
  });

  it('informa a origem e a confiança da inferência', () => {
    const rule = inferCategory({ description: 'Salário ACME', amount: 6200, type: 'CREDIT' });
    const fallback = inferCategory({ description: 'Crédito desconhecido', amount: 20 });

    expect(rule).toMatchObject({ source: 'default-rule', confidence: 0.8 });
    expect(fallback).toMatchObject({ source: 'fallback', confidence: 0.5 });
  });

  it('reconhece aportes e resgates de investimentos nos dois sentidos', () => {
    expect(
      inferCategory({ description: 'Aporte Tesouro Direto', amount: -500, type: 'DEBIT' })
        .categoryId,
    ).toBe('investments');
    expect(
      inferCategory({ description: 'Resgate CDB', amount: 120, type: 'CREDIT' }).categoryId,
    ).toBe('investments');
    expect(
      inferCategory({ description: 'Rendimento CDB', amount: 12, type: 'CREDIT' }).categoryId,
    ).toBe('investment-income');
  });

  it('retorna rótulo seguro para categoria desconhecida', () => {
    expect(getCategoryLabel(null)).toBe('Sem categoria');
    expect(getCategoryLabel('inexistente')).toBe('Sem categoria');
  });
});
