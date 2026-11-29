import { Transaction } from '../../src/core/domain/transaction.js';
import { transactionsToCsv } from '../../src/presentation/utils/csv.js';

describe('transactionsToCsv', () => {
  it('exporta cabeçalho, categoria e campos com escape RFC 4180', () => {
    const transaction = new Transaction({
      amount: -12.5,
      description: 'Mercado, "Centro"',
      postedAt: '2024-01-10',
      type: 'DEBIT',
      categoryId: 'groceries',
      merchant: 'Mercado Centro',
    });
    const csv = transactionsToCsv([transaction]);
    const [header, row] = csv.split('\r\n');

    expect(header).toBe(
      'Data,Descrição,Comerciante,Categoria,Tipo OFX,Valor,Transferência,Estorno,Investimento',
    );
    expect(row).toBe(
      '2024-01-10,"Mercado, ""Centro""",Mercado Centro,Mercado,DEBIT,-12.50,não,não,não',
    );
  });
});
