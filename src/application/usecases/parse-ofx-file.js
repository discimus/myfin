import { AppError, ParseError, UnsupportedFileError, ValidationError } from '../../core/errors.js';
import { BankAccount } from '../../core/domain/bank-account.js';
import { FinancialSummary } from '../../core/domain/financial-summary.js';
import { Transaction } from '../../core/domain/transaction.js';

/**
 * Caso de uso: valida um arquivo, delega o parsing para a porta de parser,
 * converte os registros em entidades de domínio e guarda o resultado no
 * repositório configurado.
 */
export class ParseOfxFile {
  /**
   * @param {{
   *   parser: import('../../core/ports/parser.js').StatementParser,
   *   repository?: import('../../core/ports/transaction-repository.js').TransactionRepository
   * }} dependencies
   */
  constructor({ parser, repository = null }) {
    if (!parser || typeof parser.canParse !== 'function' || typeof parser.parse !== 'function') {
      throw new ValidationError('Um parser válido é obrigatório.');
    }

    this.parser = parser;
    this.repository = repository;
  }

  /**
   * @param {{ name: string, text: () => Promise<string> }} file
   * @returns {Promise<{
   *   account: BankAccount,
   *   transactions: Transaction[],
   *   summary: FinancialSummary,
   *   warnings: string[],
   *   duplicates: number,
   *   metadata: Object
   * }>}
   */
  async execute(file) {
    if (!file || typeof file.text !== 'function' || typeof file.name !== 'string') {
      throw new ValidationError('Selecione um arquivo OFX para continuar.');
    }

    if (!this.parser.canParse(file.name)) {
      throw new UnsupportedFileError(
        `"${file.name}" não é um arquivo OFX. Selecione um arquivo com a extensão .ofx.`,
      );
    }

    let content;

    try {
      content = await file.text();
    } catch (cause) {
      throw new ParseError('Não foi possível ler o arquivo selecionado.', { cause });
    }

    if (!content || !content.trim()) {
      throw new ParseError('O arquivo OFX está vazio.');
    }

    let parsed;

    try {
      parsed = await this.parser.parse(content);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new ParseError('Não foi possível interpretar o arquivo OFX.', { cause: error });
    }

    const account = new BankAccount(parsed.account ?? {});
    const transactions = [];
    const warnings = [...(parsed.warnings ?? [])];
    const seenKeys = new Set();
    let duplicates = 0;

    for (const record of parsed.records ?? []) {
      try {
        const transaction = new Transaction(record);
        // Só deduplica quando há FITID. Sem ele, duas compras iguais no
        // mesmo dia podem ser legítimas e não devem ser descartadas.
        const dedupeKey = transaction.id ? `id:${transaction.id}` : null;

        if (dedupeKey && seenKeys.has(dedupeKey)) {
          duplicates += 1;
          continue;
        }

        if (dedupeKey) {
          seenKeys.add(dedupeKey);
        }

        transactions.push(transaction);
      } catch (error) {
        warnings.push(error.message);
      }
    }

    if (transactions.length === 0) {
      throw new ParseError('Nenhuma transação válida foi encontrada no arquivo OFX.');
    }

    const summary = FinancialSummary.fromTransactions(transactions, {
      currency: account.currency,
    });

    this.repository?.replaceAll(transactions);

    return {
      account,
      transactions,
      summary,
      warnings,
      duplicates,
      metadata: parsed.metadata ?? {},
    };
  }
}
