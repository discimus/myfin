import { addMonths } from '../../core/utils/period.js';
import { toDate } from '../../core/utils/date.js';

/**
 * Gera um extrato OFX de demonstração com três meses completos.
 * Os dados são determinísticos e servem para explorar a app sem um arquivo real.
 */
function createDemoOfx() {
  const today = new Date();
  const currentMonth = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const months = [
    addMonths(currentMonth, -1),
    addMonths(currentMonth, -2),
    addMonths(currentMonth, -3),
  ];
  const transactions = [];
  let sequence = 1;

  /**
   * @param {string} isoDate
   * @param {string} type
   * @param {number} amount
   * @param {string} description
   */
  const add = (isoDate, type, amount, description) => {
    transactions.push({
      date: isoDate,
      type,
      amount,
      description,
      id: `demo-${sequence++}`,
    });
  };

  months.forEach((month, monthIndex) => {
    const day = (value) => `${month.slice(0, 8)}${String(value).padStart(2, '0')}`;
    const variableFactor = [1, 1.12, 0.95][monthIndex] ?? 1;
    const scaled = (value) => Math.round(value * variableFactor * 100) / 100;

    add(day(5), 'CREDIT', 6200, 'Salário ACME');
    add(day(7), 'DEBIT', -1800, 'Aluguel imobiliária');
    add(day(6), 'DEBIT', -120, 'Internet Vivo');
    add(day(10), 'DEBIT', -185, 'Energia elétrica Cemig');

    add(day(3), 'DEBIT', scaled(-238.9), 'Supermercado Extra');
    add(day(11), 'DEBIT', scaled(-256.4), 'Supermercado Extra');
    add(day(19), 'DEBIT', scaled(-221.7), 'Supermercado Extra');
    add(day(26), 'DEBIT', scaled(-249.3), 'Supermercado Extra');

    add(day(8), 'DEBIT', -39.9, 'Netflix');
    add(day(12), 'DEBIT', -21.9, 'Spotify');
    add(day(15), 'DEBIT', -12.9, 'iCloud Apple');

    add(day(9), 'DEBIT', scaled(-48.5), 'Uber');
    add(day(11), 'DEBIT', scaled(-287.3), 'Posto Shell');
    add(day(12), 'DEBIT', -500, 'Aporte Tesouro Direto');
    add(day(18), 'DEBIT', scaled(-6.8), 'Metrô BH');
    add(day(14), 'DEBIT', scaled(-84.2), 'Drogaria São Paulo');
    add(day(19), 'DEBIT', scaled(-212.4), 'Amazon marketplace');
    add(day(20), 'DEBIT', scaled(-76.8), 'iFood');
    add(day(22), 'DEBIT', scaled(-128), 'Restaurante');
    add(day(25), 'DEBIT', scaled(-52), 'Cinema');

    add(day(27), 'TRANSFER', -500, 'Transferência para poupança');
    add(day(28), 'CREDIT', scaled(45.9), 'Estorno Supermercado Extra');
    add(day(30), 'DEBIT', -24.9, 'Tarifa pacote de serviços');
  });

  const rows = transactions
    .sort((first, second) => first.date.localeCompare(second.date))
    .map((transaction) => {
      const date = toDate(transaction.date);
      const amount = transaction.amount.toFixed(2);

      return `<STMTTRN>
<TRNTYPE>${transaction.type}
<DTPOSTED>${date.toISOString().slice(0, 10).replaceAll('-', '')}120000[-3:BRT]
<TRNAMT>${amount}
<FITID>${transaction.id}
<MEMO>${transaction.description}
</STMTTRN>`;
    })
    .join('\n');

  return `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>001
<BRANCHID>0001
<ACCTID>12345-6
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
${rows}
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;
}

export const DEMO_OFX = createDemoOfx();

export const DEMO_FILE = {
  name: 'exemplo.ofx',
  text: async () => DEMO_OFX,
};
