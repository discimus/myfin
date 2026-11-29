const DEFAULT_CHARSET = 'utf-8';
const FALLBACK_CHARSET = 'windows-1252';
const PROBE_BYTES = 4096;

/**
 * Decodifica os bytes de um arquivo OFX usando o charset declarado no
 * cabeçalho SGML (CHARSET/ENCODING), na declaração XML ou no BOM. O header
 * é a primeira fonte de verdade, mas os bytes são validados para corrigir
 * arquivos mal identificados por alguns bancos.
 *
 * @param {ArrayBuffer|ArrayBufferView} input
 * @returns {string}
 */
export function decodeOfxBuffer(input) {
  return decodeOfxBytes(input).text;
}

/**
 * @param {ArrayBuffer|ArrayBufferView} input
 * @returns {{
 *   text: string,
 *   charset: string,
 *   declaredCharset: string|null,
 *   charsetSource: 'BOM'|'XML'|'CHARSET'|'ENCODING'|null,
 *   charsetFallback: boolean
 * }}
 */
export function decodeOfxBytes(input) {
  const bytes = toBytes(input);

  if (bytes.length === 0) {
    return result('', DEFAULT_CHARSET, null, null, false);
  }

  const bom = detectBom(bytes);

  if (bom) {
    return {
      text: decodeWith(bom.charset, bytes),
      charset: bom.charset,
      declaredCharset: bom.charset,
      charsetSource: 'BOM',
      charsetFallback: false,
    };
  }

  const head = new TextDecoder('latin1').decode(bytes.subarray(0, PROBE_BYTES));
  const declared = detectDeclaredCharset(head);
  const utf8 = tryDecodeUtf8Strict(bytes);
  const hasHighBytes = bytes.some((byte) => byte > 0x7f);

  if (!declared) {
    return utf8 !== null
      ? result(utf8, DEFAULT_CHARSET, null, null, false)
      : result(decodeFallback(bytes), FALLBACK_CHARSET, null, null, true);
  }

  if (declared.charset === 'utf-8') {
    return utf8 !== null
      ? result(utf8, DEFAULT_CHARSET, declared.label, declared.source, false)
      : result(decodeFallback(bytes), FALLBACK_CHARSET, declared.label, declared.source, true);
  }

  if (isSingleByteCharset(declared.charset)) {
    if (!hasHighBytes) {
      return result(
        decodeWith(declared.charset, bytes),
        declared.charset,
        declared.label,
        declared.source,
        false,
      );
    }

    // Muitos bancos declaram 1252/Latin-1, mas entregam UTF-8. Se os bytes
    // formarem UTF-8 válido com caracteres multibyte, priorizamos UTF-8.
    if (utf8 !== null) {
      return result(utf8, DEFAULT_CHARSET, declared.label, declared.source, true);
    }

    if (declared.charset === 'us-ascii') {
      return result(decodeFallback(bytes), FALLBACK_CHARSET, declared.label, declared.source, true);
    }

    return result(
      decodeWith(declared.charset, bytes),
      declared.charset,
      declared.label,
      declared.source,
      false,
    );
  }

  const decoded = tryDecode(declared.charset, bytes);

  if (decoded !== null) {
    return result(decoded, declared.charset, declared.label, declared.source, false);
  }

  return utf8 !== null
    ? result(utf8, DEFAULT_CHARSET, declared.label, declared.source, true)
    : result(decodeFallback(bytes), FALLBACK_CHARSET, declared.label, declared.source, true);
}

/**
 * @param {ArrayBuffer|ArrayBufferView} input
 * @returns {Uint8Array}
 */
function toBytes(input) {
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }

  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }

  throw new TypeError('O conteúdo OFX deve ser um ArrayBuffer.');
}

/**
 * @param {Uint8Array} bytes
 * @returns {{ charset: string }|null}
 */
function detectBom(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { charset: 'utf-8' };
  }

  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { charset: 'utf-16le' };
  }

  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { charset: 'utf-16be' };
  }

  return null;
}

/**
 * @param {string} head
 * @returns {{
 *   charset: string,
 *   label: string,
 *   source: 'XML'|'CHARSET'|'ENCODING'
 * }|null}
 */
function detectDeclaredCharset(head) {
  const xml = head.match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i);

  if (xml) {
    const charset = normalizeCharset(xml[1]);

    if (charset) {
      return { charset, label: xml[1], source: 'XML' };
    }
  }

  const charset = head.match(/\bCHARSET\s*:\s*([A-Za-z0-9_-]+)/i);

  if (charset) {
    const normalized = normalizeCharset(charset[1]);

    if (normalized) {
      return { charset: normalized, label: charset[1], source: 'CHARSET' };
    }
  }

  const encoding = head.match(/\bENCODING\s*:\s*([A-Za-z0-9_-]+)/i);

  if (encoding) {
    const normalized = normalizeCharset(encoding[1]);

    if (normalized) {
      return { charset: normalized, label: encoding[1], source: 'ENCODING' };
    }
  }

  return null;
}

/**
 * @param {string} value
 * @returns {string|null}
 */
function normalizeCharset(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');

  if (normalized === 'utf8') {
    return 'utf-8';
  }

  if (
    normalized === '1252' ||
    normalized === 'cp1252' ||
    normalized === 'windows1252' ||
    normalized === '88591' ||
    normalized === 'iso88591' ||
    normalized === 'latin1'
  ) {
    return FALLBACK_CHARSET;
  }

  if (normalized === 'usascii' || normalized === 'ascii') {
    return 'us-ascii';
  }

  const windowsCodePage = normalized.match(/^125(\d)$/);

  if (windowsCodePage) {
    return `windows-125${windowsCodePage[1]}`;
  }

  const isoCodePage = normalized.match(/^8859(\d+)$/);

  if (isoCodePage) {
    return `iso-8859-${isoCodePage[1]}`;
  }

  return null;
}

/**
 * @param {string} charset
 * @returns {boolean}
 */
function isSingleByteCharset(charset) {
  return charset === FALLBACK_CHARSET || charset === 'iso-8859-1' || charset === 'us-ascii';
}

/**
 * @param {Uint8Array} bytes
 * @returns {string|null}
 */
function tryDecodeUtf8Strict(bytes) {
  try {
    return new TextDecoder(DEFAULT_CHARSET, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * @param {string} label
 * @param {Uint8Array} bytes
 * @returns {string|null}
 */
function tryDecode(label, bytes) {
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * @param {string} label
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function decodeWith(label, bytes) {
  return tryDecode(label === 'us-ascii' ? DEFAULT_CHARSET : label, bytes) ?? decodeFallback(bytes);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function decodeFallback(bytes) {
  return new TextDecoder(FALLBACK_CHARSET).decode(bytes);
}

/**
 * @param {string} text
 * @param {string} charset
 * @param {string|null} declaredCharset
 * @param {'XML'|'CHARSET'|'ENCODING'|null} charsetSource
 * @param {boolean} charsetFallback
 * @returns {{
 *   text: string,
 *   charset: string,
 *   declaredCharset: string|null,
 *   charsetSource: 'XML'|'CHARSET'|'ENCODING'|null,
 *   charsetFallback: boolean
 * }}
 */
function result(text, charset, declaredCharset, charsetSource, charsetFallback) {
  return { text, charset, declaredCharset, charsetSource, charsetFallback };
}
