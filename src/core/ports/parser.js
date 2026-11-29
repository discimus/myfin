/**
 * Porta de entrada para parsers de extrato.
 * Implementações vivem em `src/infrastructure/parsers`.
 *
 * @typedef {Object} ParsedRecord
 * @property {number|string} amount
 * @property {string} description
 * @property {Date|string} postedAt
 * @property {string} [type]
 * @property {string|null} [id]
 *
 * @typedef {Object} ParsedStatement
 * @property {Object} account
 * @property {ParsedRecord[]} records
 * @property {Object} [metadata]
 * @property {string[]} [warnings]
 */
export class StatementParser {
  /**
   * @param {string} _fileName
   * @returns {boolean}
   */
  canParse(_fileName) {
    throw new Error('StatementParser.canParse não implementado.');
  }

  /**
   * @param {string|ArrayBuffer|ArrayBufferView} _content Texto já decodificado
   * ou bytes crus para que a implementação detecte o charset.
   * @returns {Promise<ParsedStatement>}
   */
  async parse(_content) {
    throw new Error('StatementParser.parse não implementado.');
  }
}
