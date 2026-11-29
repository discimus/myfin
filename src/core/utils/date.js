/** Utilitários de data que não dependem de DOM nem de bibliotecas externas. */

const formatterCache = new Map();

function getFormatter(locale, options) {
  const key = `${locale}:${JSON.stringify(options)}`;

  if (!formatterCache.has(key)) {
    formatterCache.set(key, new Intl.DateTimeFormat(locale, options));
  }

  return formatterCache.get(key);
}

/**
 * Converte um valor em uma data válida.
 *
 * @param {Date|string|number|null|undefined} value
 * @returns {Date|null}
 */
export function toDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formata uma data no padrão ISO (YYYY-MM-DD), sempre em UTC para que a
 * data exibida não mude conforme o fuso horário do navegador.
 *
 * @param {Date|string|number|null|undefined} value
 * @returns {string}
 */
export function toIsoDate(value) {
  const date = toDate(value);

  if (!date) {
    return '';
  }

  return date.toISOString().slice(0, 10);
}

/**
 * @param {Date|string|number|null|undefined} value
 * @param {string} [locale]
 * @returns {string}
 */
export function formatDate(value, locale = 'pt-BR') {
  const date = toDate(value);

  if (!date) {
    return '—';
  }

  return getFormatter(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * @param {Date|string|number|null|undefined} value
 * @param {string} [locale]
 * @returns {string}
 */
export function formatDayMonth(value, locale = 'pt-BR') {
  const date = toDate(value);

  if (!date) {
    return '—';
  }

  return getFormatter(locale, {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * @param {Date|string|number|null|undefined} value
 * @param {string} [locale]
 * @returns {string}
 */
export function formatDateLong(value, locale = 'pt-BR') {
  const date = toDate(value);

  if (!date) {
    return 'Data inválida';
  }

  return getFormatter(locale, {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * @param {Date|string|number|null|undefined} value
 * @param {string} [locale]
 * @returns {string}
 */
export function formatMonth(value, locale = 'pt-BR') {
  const date = toDate(value);

  if (!date) {
    return '—';
  }

  return getFormatter(locale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Compara duas datas de forma estável.
 *
 * @param {Date|string|number} a
 * @param {Date|string|number} b
 * @returns {number}
 */
export function compareDates(a, b) {
  const first = toDate(a);
  const second = toDate(b);

  if (!first && !second) {
    return 0;
  }

  if (!first) {
    return 1;
  }

  if (!second) {
    return -1;
  }

  return first.getTime() - second.getTime();
}
