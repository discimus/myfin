import { ParseError } from '../../core/errors.js';
import { StatementParser } from '../../core/ports/parser.js';
import { normalizeCurrency, parseDecimal } from '../../core/utils/number.js';
import { decodeOfxBytes } from './ofx-encoding.js';
import { parseOfxDate } from './ofx-date.js';

const STMTTRN_PATTERN =
  /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/(?:BANKTRANLIST|STMTRS|STMTTRNRS|OFX)>|$)/gi;
const LEDGERBAL_PATTERN =
  /<LEDGERBAL>([\s\S]*?)(?=<\/LEDGERBAL>|<AVAILBAL>|<\/(?:STMTRS|STMTTRNRS|BANKMSGSRSV1|OFX)>|$)/i;

/**
 * Parser de extratos OFX (SGML e XML) independente do DOM.
 * Toda a leitura acontece por expressões regulares, o que permite testar
 * o parser em Node sem navegador.
 */
export class OfxParser extends StatementParser {
  /**
   * @param {string} fileName
   * @returns {boolean}
   */
  canParse(fileName) {
    return typeof fileName === 'string' && /\.(ofx|qfx)$/i.test(fileName.trim());
  }

  /**
   * @param {string|ArrayBuffer|ArrayBufferView} content
   * @returns {Promise<import('../../core/ports/parser.js').ParsedStatement>}
   */
  async parse(content) {
    const decoded = typeof content === 'string' ? null : decodeOfxBytes(content);
    const text = decoded?.text ?? content;

    if (!text.trim()) {
      throw new ParseError('O conteúdo do arquivo OFX está vazio.');
    }

    if (!/<OFX>/i.test(text)) {
      throw new ParseError('O arquivo não contém uma estrutura OFX válida.');
    }

    const blocks = this.#extractTransactionBlocks(text);

    if (blocks.length === 0) {
      throw new ParseError('Nenhuma transação (<STMTTRN>) foi encontrada no arquivo OFX.');
    }

    const records = [];
    const warnings = [];

    for (const block of blocks) {
      const rawDate = this.#field(block, 'DTPOSTED');
      const postedAt = rawDate ? await parseOfxDate(rawDate) : null;

      if (!postedAt) {
        const identifier = this.#field(block, 'FITID') || 'sem identificador';
        warnings.push(`Uma transação (${identifier}) foi ignorada por ter uma data inválida.`);
        continue;
      }

      records.push({
        amount: this.#field(block, 'TRNAMT') ?? '',
        description:
          this.#field(block, 'MEMO') ||
          this.#field(block, 'NAME') ||
          this.#field(block, 'PAYEE') ||
          '',
        postedAt,
        type: this.#field(block, 'TRNTYPE') || 'OTHER',
        id: this.#field(block, 'FITID'),
      });
    }

    const ledger = await this.#parseLedgerBalance(text);

    return {
      account: {
        currency: normalizeCurrency(this.#field(text, 'CURDEF'), 'BRL'),
        bankCode: this.#field(text, 'BANKID') || '',
        branch: this.#field(text, 'BRANCHID') || '',
        accountNumber: this.#field(text, 'ACCTID') || '',
        accountType: this.#field(text, 'ACCTTYPE') || '',
      },
      records,
      warnings,
      ledgerBalance: ledger?.amount ?? null,
      ledgerDate: ledger?.date ?? null,
      metadata: {
        ofxHeader: this.#parseHeader(text),
        charset: decoded?.charset ?? null,
        declaredCharset: decoded?.declaredCharset ?? null,
        charsetSource: decoded?.charsetSource ?? null,
        charsetFallback: decoded?.charsetFallback ?? false,
      },
    };
  }

  /**
   * Lê o saldo contábil (LEDGERBAL) quando o banco o envia. O saldo é
   * opcional: muitos extratos trazem apenas as transações.
   *
   * @param {string} content
   * @returns {Promise<{ amount: number, date: Date }|null>}
   */
  async #parseLedgerBalance(content) {
    const block = LEDGERBAL_PATTERN.exec(content)?.[1];

    if (!block) {
      return null;
    }

    const amount = parseDecimal(this.#field(block, 'BALAMT'));
    const rawDate = this.#field(block, 'DTASOF');
    const date = rawDate ? await parseOfxDate(rawDate) : null;

    if (!Number.isFinite(amount) || !date) {
      return null;
    }

    return { amount, date };
  }

  /**
   * @param {string} content
   * @returns {string[]}
   */
  #extractTransactionBlocks(content) {
    const blocks = [];
    const pattern = new RegExp(STMTTRN_PATTERN.source, STMTTRN_PATTERN.flags);
    let match;

    while ((match = pattern.exec(content)) !== null) {
      blocks.push(match[1]);

      if (pattern.lastIndex <= match.index) {
        pattern.lastIndex = match.index + 1;
      }
    }

    return blocks;
  }

  /**
   * @param {string} content
   * @param {string} tag
   * @returns {string|null}
   */
  #field(content, tag) {
    const pattern = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i');
    const match = pattern.exec(content);

    if (!match) {
      return null;
    }

    return decodeEntities(match[1].trim());
  }

  /**
   * @param {string} content
   * @returns {Record<string, string>}
   */
  #parseHeader(content) {
    const ofxStart = content.search(/<OFX>/i);
    const headerPart = ofxStart === -1 ? '' : content.slice(0, ofxStart);
    const header = {};

    for (const line of headerPart.split(/\r?\n/)) {
      const separator = line.indexOf(':');

      if (separator <= 0) {
        continue;
      }

      const key = line.slice(0, separator).trim().toUpperCase();
      const value = line.slice(separator + 1).trim();

      if (key) {
        header[key] = value;
      }
    }

    return header;
  }
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * Decodifica as entidades XML/HTML mais comuns encontradas em arquivos OFX.
 *
 * @param {string} value
 * @returns {string}
 */
function decodeEntities(value) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, code) => {
    if (code.startsWith('#')) {
      const isHex = code[1]?.toLowerCase() === 'x';
      const digits = isHex ? code.slice(2) : code.slice(1);
      const codePoint = Number.parseInt(digits, isHex ? 16 : 10);

      if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }

      return entity;
    }

    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}
