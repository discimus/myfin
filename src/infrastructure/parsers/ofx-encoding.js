const DEFAULT_CHARSET = 'utf-8';
const FALLBACK_CHARSET = 'windows-1252';
const PROBE_BYTES = 4096;

/**
 * Decodifica os bytes de um arquivo OFX usando o charset declarado no
 * cabeçalho SGML (CHARSET/ENCODING) ou na declaração XML. Quando não há
 * declaração, tenta UTF-8 estrito e recorre a Windows-1252 — comum em
 * extratos de bancos brasileiros.
 *
 * @param {ArrayBuffer|ArrayBufferView} input
 * @returns {string}
 */
export function decodeOfxBuffer(input) {
  const bytes = toBytes(input);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, PROBE_BYTES));
  const declared = detectDeclaredCharset(head);

  if (declared) {
    return tryDecode(bytes, declared) ?? tryDecode(bytes, DEFAULT_CHARSET) ?? decodeFallback(bytes);
  }

  const utf8 = tryDecode(bytes, DEFAULT_CHARSET, true);

  return utf8 ?? tryDecode(bytes, FALLBACK_CHARSET) ?? decodeFallback(bytes);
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
 * @param {string} head
 * @returns {string|null}
 */
function detectDeclaredCharset(head) {
  const xml = head.match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i);

  if (xml) {
    return normalizeCharset(xml[1]);
  }

  const charset = head.match(/\bCHARSET\s*:\s*([A-Za-z0-9_-]+)/i);

  if (charset) {
    return normalizeCharset(charset[1]);
  }

  const encoding = head.match(/\bENCODING\s*:\s*([A-Za-z0-9_-]+)/i);

  return encoding ? normalizeCharset(encoding[1]) : null;
}

/**
 * @param {string} value
 * @returns {string|null}
 */
function normalizeCharset(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const aliases = {
    1252: FALLBACK_CHARSET,
    cp1252: FALLBACK_CHARSET,
    windows1252: FALLBACK_CHARSET,
    88591: FALLBACK_CHARSET,
    iso88591: FALLBACK_CHARSET,
    latin1: FALLBACK_CHARSET,
    usascii: FALLBACK_CHARSET,
    ascii: FALLBACK_CHARSET,
    utf8: DEFAULT_CHARSET,
  };

  if (aliases[normalized]) {
    return aliases[normalized];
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
 * @param {Uint8Array} bytes
 * @param {string} label
 * @param {boolean} [fatal]
 * @returns {string|null}
 */
function tryDecode(bytes, label, fatal = false) {
  try {
    return new TextDecoder(label, { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function decodeFallback(bytes) {
  return new TextDecoder(FALLBACK_CHARSET).decode(bytes);
}
