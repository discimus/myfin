import { CATEGORY_BY_ID, normalizeText } from './category.js';

export const MERCHANT_MEMORY_LIMIT = 500;
const FUZZY_MIN_SIMILARITY = 0.82;
const MIN_FUZZY_LENGTH = 4;

/**
 * Memória local de comerciantes confirmados pelo usuário.
 * O formato persistido é `{ [chaveNormalizada]: { label, counts } }`.
 *
 * @typedef {{ label: string, counts: Record<string, number> }} MerchantMemoryEntry
 * @typedef {Record<string, MerchantMemoryEntry>} MerchantMemory
 */

/**
 * @param {string} value
 * @returns {string}
 */
export function normalizeMerchantMemoryKey(value) {
  return normalizeText(value);
}

/**
 * Valida e normaliza a memória lida do armazenamento local.
 *
 * @param {unknown} value
 * @returns {MerchantMemory}
 */
export function sanitizeMerchantMemory(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const memory = {};

  for (const [key, entry] of Object.entries(value)) {
    const normalizedKey = normalizeMerchantMemoryKey(key);

    if (!normalizedKey || !entry || typeof entry !== 'object') {
      continue;
    }

    const counts = {};

    for (const [categoryId, count] of Object.entries(entry.counts ?? {})) {
      if (CATEGORY_BY_ID.has(categoryId) && Number.isInteger(count) && count > 0) {
        counts[categoryId] = count;
      }
    }

    if (Object.keys(counts).length === 0) {
      continue;
    }

    const label = String(entry.label ?? key).trim() || key;
    memory[normalizedKey] = { label, counts };
  }

  return trimMemory(memory);
}

/**
 * Registra uma confirmação do usuário sem alterar o objeto original.
 *
 * @param {MerchantMemory} memory
 * @param {string} merchant
 * @param {string|null|undefined} categoryId
 * @returns {MerchantMemory}
 */
export function recordMerchantCategory(memory, merchant, categoryId) {
  const key = normalizeMerchantMemoryKey(merchant);

  if (!key || !categoryId || !CATEGORY_BY_ID.has(categoryId)) {
    return memory;
  }

  if (categoryId === 'transfer' || categoryId === 'refund' || categoryId === 'investments') {
    return memory;
  }

  const next = { ...memory };
  const current = next[key] ?? {
    label: String(merchant).trim() || key,
    counts: {},
  };

  next[key] = {
    label: current.label,
    counts: {
      ...current.counts,
      [categoryId]: (current.counts[categoryId] ?? 0) + 1,
    },
  };

  return trimMemory(next);
}

/**
 * Sugere categoria a partir de uma correspondência exata ou fuzzy.
 *
 * @param {MerchantMemory} memory
 * @param {string} merchant
 * @returns {{
 *   categoryId: string,
 *   confidence: number,
 *   evidence: string,
 *   occurrences: number,
 *   similarity: number
 * }|null}
 */
export function suggestMerchantCategory(memory, merchant) {
  const key = normalizeMerchantMemoryKey(merchant);

  if (!key) {
    return null;
  }

  if (memory?.[key]) {
    return buildSuggestion(memory[key], 1);
  }

  let best = null;

  for (const [candidateKey, entry] of Object.entries(memory ?? {})) {
    const similarity = similarityOf(key, candidateKey, MIN_FUZZY_LENGTH);

    if (similarity < FUZZY_MIN_SIMILARITY) {
      continue;
    }

    if (!best || similarity > best.similarity) {
      best = { entry, similarity };
    }
  }

  return best ? buildSuggestion(best.entry, best.similarity) : null;
}

/**
 * @param {MerchantMemoryEntry} entry
 * @param {number} similarity
 * @returns {{
 *   categoryId: string,
 *   confidence: number,
 *   evidence: string,
 *   occurrences: number,
 *   total: number,
 *   similarity: number
 * }|null}
 */
function buildSuggestion(entry, similarity) {
  const ranked = Object.entries(entry.counts).sort(([, first], [, second]) => second - first);
  const [categoryId, count] = ranked[0] ?? [];

  if (!categoryId || !count || (ranked[1] && ranked[1][1] === count)) {
    return null;
  }

  const total = ranked.reduce((accumulator, [, value]) => accumulator + value, 0);
  const base = (count + 1) / (total + 2);
  const confidence = similarity === 1 ? base : similarity * base;

  return {
    categoryId,
    confidence: roundConfidence(confidence),
    evidence: entry.label,
    occurrences: count,
    total,
    similarity: roundConfidence(similarity),
  };
}

/**
 * Coeficiente de Dice sobre bigramas, robusto a pequenas variações de
 * digitação e sufixos como "ltda".
 *
 * @param {string} first
 * @param {string} second
 * @param {number} [minLength]
 * @returns {number}
 */
function similarityOf(first, second, minLength = 1) {
  if (first === second) {
    return 1;
  }

  if (first.length < minLength || second.length < minLength) {
    return 0;
  }

  const firstPairs = bigrams(first);
  const secondPairs = bigrams(second);

  if (firstPairs.length === 0 || secondPairs.length === 0) {
    return 0;
  }

  const remaining = new Map();

  for (const pair of firstPairs) {
    remaining.set(pair, (remaining.get(pair) ?? 0) + 1);
  }

  let intersection = 0;

  for (const pair of secondPairs) {
    const count = remaining.get(pair) ?? 0;

    if (count > 0) {
      intersection += 1;
      remaining.set(pair, count - 1);
    }
  }

  return (2 * intersection) / (firstPairs.length + secondPairs.length);
}

/**
 * @param {string} value
 * @returns {string[]}
 */
function bigrams(value) {
  const pairs = [];

  for (let index = 0; index < value.length - 1; index += 1) {
    pairs.push(value.slice(index, index + 2));
  }

  return pairs;
}

/**
 * Mantém apenas os comerciantes com mais confirmações.
 *
 * @param {MerchantMemory} memory
 * @returns {MerchantMemory}
 */
function trimMemory(memory) {
  const entries = Object.entries(memory);

  if (entries.length <= MERCHANT_MEMORY_LIMIT) {
    return memory;
  }

  entries.sort(([, first], [, second]) => totalCount(second) - totalCount(first));

  return Object.fromEntries(entries.slice(0, MERCHANT_MEMORY_LIMIT));
}

/**
 * @param {MerchantMemoryEntry} entry
 * @returns {number}
 */
function totalCount(entry) {
  return Object.values(entry.counts).reduce((accumulator, count) => accumulator + count, 0);
}

/**
 * @param {number} value
 * @returns {number}
 */
function roundConfidence(value) {
  return Math.round(value * 1000) / 1000;
}
