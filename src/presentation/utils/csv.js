import { getCategoryLabel } from '../../core/domain/category.js';
import { toIsoDate } from '../../core/utils/date.js';

/**
 * @param {string|number} value
 * @returns {string}
 */
function escapeCsv(value) {
  const text = String(value ?? '');

  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @returns {string}
 */
export function transactionsToCsv(transactions) {
  const header = [
    'Data',
    'Descrição',
    'Comerciante',
    'Categoria',
    'Tipo OFX',
    'Valor',
    'Transferência',
    'Estorno',
    'Investimento',
  ];
  const rows = transactions.map((transaction) => [
    transaction.isoDate,
    transaction.description,
    transaction.merchant ?? '',
    getCategoryLabel(transaction.categoryId),
    transaction.type,
    transaction.amount.toFixed(2),
    transaction.isTransfer ? 'sim' : 'não',
    transaction.isRefund ? 'sim' : 'não',
    transaction.isInvestment ? 'sim' : 'não',
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
 * @param {string} [fileName]
 */
export function downloadTransactionsCsv(
  transactions,
  fileName = `myfin-transacoes-${toIsoDate(new Date())}.csv`,
) {
  const content = `\uFEFF${transactionsToCsv(transactions)}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
