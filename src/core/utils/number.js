/** Utilitários numéricos e de formatação monetária. */

const formatterCache = new Map();

function getFormatter(locale, options) {
  const key = `${locale}:${JSON.stringify(options)}`;

  if (!formatterCache.has(key)) {
    formatterCache.set(key, new Intl.NumberFormat(locale, options));
  }

  return formatterCache.get(key);
}

/**
 * Valida e normaliza um código de moeda ISO 4217.
 *
 * @param {unknown} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function normalizeCurrency(value, fallback = 'BRL') {
  const currency = String(value ?? '')
    .trim()
    .toUpperCase();

  return /^[A-Z]{3}$/.test(currency) ? currency : fallback;
}

/**
 * Converte valores numéricos do OFX (que podem usar ponto ou vírgula)
 * em um número finito.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function parseDecimal(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : Number.NaN;
  }

  let normalized = String(value ?? '')
    .trim()
    .replace(/\s/g, '');

  if (!normalized) {
    return Number.NaN;
  }

  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }

  return Number(normalized);
}

/**
 * @param {unknown} value
 * @returns {number}
 */
export function toFiniteNumber(value) {
  const number = parseDecimal(value);

  return Number.isFinite(number) ? number : 0;
}

/**
 * @param {number} value
 * @param {string} [currency]
 * @param {string} [locale]
 * @returns {string}
 */
export function formatCurrency(value, currency = 'BRL', locale = 'pt-BR') {
  if (!Number.isFinite(value)) {
    return '—';
  }

  return getFormatter(locale, {
    style: 'currency',
    currency: normalizeCurrency(currency),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Formatação curta para eixos de gráficos (ex.: R$ 1,5 mil).
 *
 * @param {number} value
 * @param {string} [currency]
 * @param {string} [locale]
 * @returns {string}
 */
export function formatCompactCurrency(value, currency = 'BRL', locale = 'pt-BR') {
  if (!Number.isFinite(value)) {
    return '';
  }

  return getFormatter(locale, {
    style: 'currency',
    currency: normalizeCurrency(currency),
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * @param {number} value
 * @param {number} [digits]
 * @param {string} [locale]
 * @returns {string}
 */
export function formatPercent(value, digits = 0, locale = 'pt-BR') {
  if (!Number.isFinite(value)) {
    return '—';
  }

  return getFormatter(locale, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/**
 * @param {number} value
 * @param {string} [locale]
 * @returns {string}
 */
export function formatInteger(value, locale = 'pt-BR') {
  if (!Number.isFinite(value)) {
    return '0';
  }

  return getFormatter(locale, { maximumFractionDigits: 0 }).format(value);
}
