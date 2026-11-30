import { Transaction } from '../../src/core/domain/transaction.js';
import {
  buildSearchHaystack,
  buildSearchIndex,
  filterTransactions,
} from '../../src/presentation/utils/transaction-filter.js';

const transactions = [
  new Transaction({
    amount: 1000,
    description: 'Salário ACME',
    postedAt: '2024-01-05',
    categoryId: 'salary',
  }),
  new Transaction({
    amount: -50,
    description: 'Mercado',
    postedAt: '2024-01-03',
    categoryId: 'groceries',
    merchant: 'Carrefour',
  }),
  new Transaction({
    amount: -200,
    description: 'Aluguel',
    postedAt: '2024-01-10',
    categoryId: 'housing',
  }),
  new Transaction({
    amount: -30,
    description: 'Pix enviado',
    postedAt: '2024-01-07',
    categoryId: 'transfer',
    isTransfer: true,
  }),
  new Transaction({
    amount: 20,
    description: 'Estorno',
    postedAt: '2024-01-08',
    categoryId: 'refund',
    isRefund: true,
  }),
  new Transaction({
    amount: -10,
    description: 'Sem categoria',
    postedAt: '2024-01-02',
  }),
];

const baseFilters = { query: '', category: 'all', type: 'all', sort: 'date-desc' };

function descriptions(filters, index = null) {
  return filterTransactions(transactions, { ...baseFilters, ...filters }, index).map(
    (transaction) => transaction.description,
  );
}

describe('transaction-filter', () => {
  it('busca por descrição, comerciante e categoria sem diferenciar acentos', () => {
    expect(descriptions({ query: 'salario' })).toEqual(['Salário ACME']);
    expect(descriptions({ query: 'carrefour' })).toEqual(['Mercado']);
    expect(descriptions({ query: 'moradia' })).toEqual(['Aluguel']);
  });

  it('filtra categorias sem categoria', () => {
    expect(descriptions({ category: 'uncategorized' })).toEqual(['Sem categoria']);
  });

  it('filtra por tipo financeiro', () => {
    expect(descriptions({ type: 'income' })).toEqual(['Salário ACME']);
    expect(descriptions({ type: 'expense' })).toEqual([
      'Aluguel',
      'Pix enviado',
      'Mercado',
      'Sem categoria',
    ]);
    expect(descriptions({ type: 'transfer' })).toEqual(['Pix enviado']);
    expect(descriptions({ type: 'refund' })).toEqual(['Estorno']);
  });

  it('ordena por data e por valor absoluto', () => {
    expect(descriptions({ sort: 'date-asc' })).toEqual([
      'Sem categoria',
      'Mercado',
      'Salário ACME',
      'Pix enviado',
      'Estorno',
      'Aluguel',
    ]);
    expect(descriptions({ sort: 'amount-desc' }).slice(0, 3)).toEqual([
      'Salário ACME',
      'Aluguel',
      'Mercado',
    ]);
  });

  it('ordena por descrição e categoria', () => {
    expect(descriptions({ sort: 'description-asc' })[0]).toBe('Aluguel');
    expect(descriptions({ sort: 'description-desc' })[0]).toBe('Sem categoria');
    expect(descriptions({ sort: 'category-asc' })[0]).toBe('Estorno');
  });

  it('reaproveita o índice de busca', () => {
    const index = buildSearchIndex(transactions);

    expect(descriptions({ query: 'mercado' }, index)).toEqual(['Mercado']);
    expect(buildSearchHaystack(transactions[0])).toContain('salario');
  });

  it('filtra investimentos sem misturar com despesas', () => {
    const list = [
      new Transaction({
        amount: -300,
        description: 'Aporte Tesouro Direto',
        postedAt: '2024-01-10',
        categoryId: 'investments',
      }),
      new Transaction({
        amount: -50,
        description: 'Mercado',
        postedAt: '2024-01-11',
        categoryId: 'groceries',
      }),
    ];

    expect(
      filterTransactions(list, { ...baseFilters, type: 'investment' }).map(
        (transaction) => transaction.description,
      ),
    ).toEqual(['Aporte Tesouro Direto']);
    expect(
      filterTransactions(list, { ...baseFilters, type: 'expense' }).map(
        (transaction) => transaction.description,
      ),
    ).toEqual(['Mercado']);
  });
});
