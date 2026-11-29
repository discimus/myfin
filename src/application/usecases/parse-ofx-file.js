import { AppError, ParseError, UnsupportedFileError, ValidationError } from '../../core/errors.js';
import { BankAccount } from '../../core/domain/bank-account.js';
import { FinancialSummary } from '../../core/domain/financial-summary.js';
import { Transaction } from '../../core/domain/transaction.js';

export const MAX_OFX_FILE_BYTES = 20 * 1024 * 1024;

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
   * Lê o arquivo respeitando o limite de tamanho. Quando o navegador oferece
   * `arrayBuffer`, entrega os bytes crus ao parser para que ele detecte o
   * charset declarado no OFX (UTF-8, Windows-1252 etc.).
   *
   * @param {{
   *   name: string,
   *   size?: number,
   *   text: () => Promise<string>,
   *   arrayBuffer?: () => Promise<ArrayBuffer>
   * }} file
   * @returns {Promise<string|ArrayBuffer>}
   */
  async #readContent(file) {
    if (Number.isFinite(file.size) && file.size > MAX_OFX_FILE_BYTES) {
      throw new ParseError(
        `O arquivo tem ${formatMegabytes(file.size)} e excede o limite de ${formatMegabytes(
          MAX_OFX_FILE_BYTES,
        )}.`,
      );
    }

    if (typeof file.arrayBuffer === 'function') {
      const buffer = await file.arrayBuffer();

      if (buffer.byteLength === 0) {
        throw new ParseError('O arquivo OFX está vazio.');
      }

      if (buffer.byteLength > MAX_OFX_FILE_BYTES) {
        throw new ParseError(
          `O arquivo excede o limite de ${formatMegabytes(MAX_OFX_FILE_BYTES)}.`,
        );
      }

      return buffer;
    }

    return file.text();
  }

  /**
   * @param {{
   *   name: string,
   *   size?: number,
   *   text: () => Promise<string>,
   *   arrayBuffer?: () => Promise<ArrayBuffer>
   * }} file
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
    const canRead = typeof file?.text === 'function' || typeof file?.arrayBuffer === 'function';

    if (!file || typeof file.name !== 'string' || !canRead) {
      throw new ValidationError('Selecione um arquivo OFX para continuar.');
    }

    if (!this.parser.canParse(file.name)) {
      throw new UnsupportedFileError(
        `"${file.name}" não é um arquivo OFX. Selecione um arquivo com a extensão .ofx ou .qfx.`,
      );
    }

    let content;

    try {
      content = await this.#readContent(file);
    } catch (cause) {
      if (cause instanceof AppError) {
        throw cause;
      }

      throw new ParseError('Não foi possível ler o arquivo selecionado.', { cause });
    }

    if (typeof content === 'string' && !content.trim()) {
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

/**
 * @param {number} bytes
 * @returns {string}
 */
function formatMegabytes(bytes) {
  const megabytes = Math.round((bytes / (1024 * 1024)) * 10) / 10;

  return `${megabytes} MB`;
}
