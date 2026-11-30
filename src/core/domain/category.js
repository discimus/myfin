/**
 * Catálogo de categorias e heurísticas de comerciante/categoria.
 * Tudo é determinístico e local: nenhuma chamada de rede ou modelo externo.
 */

export const CATEGORY_KIND = Object.freeze({
  income: 'income',
  expense: 'expense',
  investment: 'investment',
  transfer: 'transfer',
  refund: 'refund',
});

export const CATEGORIES = Object.freeze([
  { id: 'salary', label: 'Salário', kind: CATEGORY_KIND.income },
  { id: 'freelance', label: 'Freelance', kind: CATEGORY_KIND.income },
  { id: 'investment-income', label: 'Rendimentos', kind: CATEGORY_KIND.income },
  { id: 'other-income', label: 'Outras receitas', kind: CATEGORY_KIND.income },
  { id: 'groceries', label: 'Mercado', kind: CATEGORY_KIND.expense },
  { id: 'housing', label: 'Moradia', kind: CATEGORY_KIND.expense },
  { id: 'utilities', label: 'Contas e serviços', kind: CATEGORY_KIND.expense },
  { id: 'transport', label: 'Transporte', kind: CATEGORY_KIND.expense },
  { id: 'health', label: 'Saúde', kind: CATEGORY_KIND.expense },
  { id: 'leisure', label: 'Lazer', kind: CATEGORY_KIND.expense },
  { id: 'subscriptions', label: 'Assinaturas', kind: CATEGORY_KIND.expense },
  { id: 'education', label: 'Educação', kind: CATEGORY_KIND.expense },
  { id: 'fees', label: 'Tarifas e juros', kind: CATEGORY_KIND.expense },
  { id: 'cash', label: 'Saques', kind: CATEGORY_KIND.expense },
  { id: 'credit-card', label: 'Cartão de crédito', kind: CATEGORY_KIND.expense },
  { id: 'shopping', label: 'Compras', kind: CATEGORY_KIND.expense },
  { id: 'investments', label: 'Investimentos', kind: CATEGORY_KIND.investment },
  { id: 'refund', label: 'Estornos', kind: CATEGORY_KIND.refund },
  { id: 'transfer', label: 'Transferências', kind: CATEGORY_KIND.transfer },
]);

export const CATEGORY_BY_ID = new Map(CATEGORIES.map((category) => [category.id, category]));

export const INCOME_CATEGORIES = Object.freeze(
  CATEGORIES.filter((category) => category.kind === CATEGORY_KIND.income),
);

export const EXPENSE_CATEGORIES = Object.freeze(
  CATEGORIES.filter((category) => category.kind === CATEGORY_KIND.expense),
);

export const UNCATEGORIZED_LABEL = 'Sem categoria';

/**
 * @param {string|null|undefined} categoryId
 * @returns {{ id: string, label: string, kind: string }}
 */
export function getCategory(categoryId) {
  return (
    CATEGORY_BY_ID.get(categoryId) ?? {
      id: 'uncategorized',
      label: UNCATEGORIZED_LABEL,
      kind: CATEGORY_KIND.expense,
    }
  );
}

/**
 * @param {string|null|undefined} categoryId
 * @returns {string}
 */
export function getCategoryLabel(categoryId) {
  return getCategory(categoryId).label;
}

/**
 * Remove acentos, pontuação e diferenças de caixa para comparações.
 *
 * @param {string|null|undefined} value
 * @returns {string}
 */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SMALL_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const MERCHANT_NOISE =
  /\b(ltda|me|epp|sa|s a|comercio|com|pagamento|compra|debito|credito|pix|ted|doc|parcela|parcelado)\b/gi;
const MERCHANT_PREFIX =
  /^\s*(?:mp|pag|pagseguro|ifd|stone|cielo|rede|getnet|ebanx|paypal|picpay|mercado\s*pago)\s*\*+\s*/i;
const CNPJ_PATTERN = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
const INSTALLMENT_PATTERN =
  /\b(?:parcela|parcelado|parc|pc)\.?\s*\d{1,2}\s*(?:\/|de)\s*\d{1,2}\b/gi;

/**
 * Normaliza a descrição bruta do OFX em um nome de comerciante legível.
 *
 * @param {string|null|undefined} description
 * @returns {string}
 */
export function normalizeMerchant(description) {
  const original = String(description ?? '').trim();

  if (!original) {
    return 'Sem descrição';
  }

  const cleaned = original
    .replace(CNPJ_PATTERN, ' ')
    .replace(INSTALLMENT_PATTERN, ' ')
    .replace(MERCHANT_PREFIX, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(MERCHANT_NOISE, ' ')
    .replace(/[^\p{L}\p{N}\s.&-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return original;
  }

  return cleaned
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();

      if (index > 0 && SMALL_WORDS.has(lower)) {
        return lower;
      }

      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * @typedef {{ categoryId: string, keywords: string[] }} CategoryRule
 */

/**
 * @param {string} categoryId
 * @param {string[]} keywords
 * @returns {CategoryRule}
 */
function rule(categoryId, keywords) {
  return { categoryId, keywords };
}

const REFUND_KEYWORDS = ['estorno', 'reembolso', 'devolucao', 'cancelamento', 'chargeback'];

export const DEFAULT_RULES = Object.freeze([
  rule('salary', ['salario', 'folha de pagamento', 'proventos', 'pagamento salario']),
  rule('investment-income', [
    'rendimento',
    'dividendo',
    'juros sobre capital',
    'rendimento cdb',
    'rendimento tesouro',
    'poupanca',
    'cupom',
  ]),
  rule('freelance', ['freela', 'freelance', 'honorario', 'servico prestado']),
  rule('subscriptions', [
    'netflix',
    'spotify',
    'disney',
    'hbo',
    'prime video',
    'youtube premium',
    'apple tv',
    'google one',
    'icloud',
    'adobe',
    'assinatura',
    'plano premium',
  ]),
  rule('groceries', [
    'supermercado',
    'hipermercado',
    'mercado',
    'atacadao',
    'assai',
    'carrefour',
    'pao de acucar',
    'zaffari',
    'big',
    'hortifruti',
    'padaria',
    'acougue',
    'mercearia',
  ]),
  rule('housing', ['aluguel', 'condominio', 'iptu', 'imobiliaria', 'luz do aluguel']),
  rule('utilities', [
    'energia',
    'cemig',
    'enel',
    'cpfl',
    'sabesp',
    'copasa',
    'agua',
    'gas',
    'internet',
    'vivo',
    'claro',
    'tim',
    'oi',
    'telefone',
    'celular',
    'conta de luz',
  ]),
  rule('transport', [
    'uber',
    '99app',
    '99 app',
    '99pop',
    '99 pop',
    'cabify',
    'posto',
    'combustivel',
    'gasolina',
    'etanol',
    'metro',
    'onibus',
    'passagem',
    'estacionamento',
    'pedagio',
    'sem parar',
    'veloe',
  ]),
  rule('health', [
    'farmacia',
    'drogaria',
    'droga',
    'clinica',
    'hospital',
    'laboratorio',
    'plano de saude',
    'unimed',
    'amil',
    'dentista',
    'academia',
  ]),
  rule('fees', ['tarifa', 'taxa', 'juros', 'iof', 'anuidade', 'multa', 'encargo']),
  rule('cash', ['saque', 'atm', 'banco24horas', 'banco 24 horas']),
  rule('credit-card', ['pagamento fatura', 'pagar fatura', 'fatura cartao', 'cartao de credito']),
  rule('shopping', [
    'amazon',
    'mercado livre',
    'shopee',
    'magazine',
    'americanas',
    'casas bahia',
    'loja',
    'roupas',
    'calcados',
    'eletronicos',
  ]),
  rule('leisure', [
    'cinema',
    'show',
    'bar',
    'restaurante',
    'ifood',
    'rappi',
    'lanchonete',
    'viagem',
    'hotel',
    'passeio',
    'ingresso',
  ]),
  rule('investments', [
    'aporte',
    'aplicacao',
    'investimento',
    'corretora',
    'xp investimentos',
    'nuinvest',
    'rico investimentos',
    'tesouro direto',
    'cdb',
    'lci',
    'lca',
    'fundo de investimento',
    'previdencia',
    'resgate',
  ]),
]);

/**
 * @param {Array<{ keyword?: string, categoryId?: string }>} customRules
 * @returns {Array<{ keyword: string, categoryId: string }>}
 */
function normalizeCustomRules(customRules) {
  if (!Array.isArray(customRules)) {
    return [];
  }

  return customRules
    .map((customRule) => ({
      keyword: normalizeText(customRule.keyword),
      categoryId: String(customRule.categoryId ?? ''),
    }))
    .filter((customRule) => customRule.keyword && CATEGORY_BY_ID.has(customRule.categoryId));
}

/**
 * Verifica se a categoria faz sentido para o sinal da transação.
 * Transferências e estornos são válidos nos dois sentidos; receitas só em
 * entradas e despesas só em saídas.
 *
 * @param {string} categoryId
 * @param {number} amount
 * @returns {boolean}
 */
export function isCategoryCompatible(categoryId, amount) {
  const category = CATEGORY_BY_ID.get(categoryId);

  if (!category) {
    return false;
  }

  if (category.kind === CATEGORY_KIND.transfer || category.kind === CATEGORY_KIND.investment) {
    return true;
  }

  if (category.kind === CATEGORY_KIND.refund) {
    return amount > 0;
  }

  if (amount > 0) {
    return category.kind === CATEGORY_KIND.income;
  }

  if (amount < 0) {
    return category.kind === CATEGORY_KIND.expense;
  }

  return true;
}

/**
 * @param {string} categoryId
 * @param {number} amount
 * @param {string} source
 * @param {number} [confidence]
 * @param {string|null} [evidence]
 * @returns {{
 *   categoryId: string|null,
 *   isTransfer: boolean,
 *   isRefund: boolean,
 *   source: string|null,
 *   confidence: number,
 *   evidence: string|null
 * }}
 */
function resultFor(categoryId, amount, source, confidence = 1, evidence = null) {
  return {
    categoryId,
    isTransfer: categoryId === 'transfer',
    isRefund: categoryId === 'refund' && amount > 0,
    source,
    confidence,
    evidence,
  };
}

/**
 * Infere categoria e flags financeiras a partir da descrição, tipo e sinal.
 *
 * @param {{
 *   description: string,
 *   merchant?: string|null,
 *   amount: number,
 *   type?: string
 * }} transaction
 * @param {Array<{ keyword: string, categoryId: string }>} [customRules]
 * @returns {{
 *   categoryId: string|null,
 *   isTransfer: boolean,
 *   isRefund: boolean,
 *   source: string|null,
 *   confidence: number,
 *   evidence: string|null
 * }}
 */
export function inferCategory(transaction, customRules = []) {
  const text = normalizeText(`${transaction.description} ${transaction.merchant ?? ''}`);
  const isRefundText = REFUND_KEYWORDS.some((keyword) => containsKeyword(text, keyword));

  if (transaction.amount > 0 && isRefundText) {
    return resultFor('refund', transaction.amount, 'refund', 1);
  }

  if (['TRANSFER', 'XFER'].includes(String(transaction.type ?? '').toUpperCase())) {
    return resultFor('transfer', transaction.amount, 'transfer', 1);
  }

  const customMatch = normalizeCustomRules(customRules).find(
    (customRule) =>
      containsKeyword(text, customRule.keyword) &&
      isCategoryCompatible(customRule.categoryId, transaction.amount),
  );

  if (customMatch) {
    return resultFor(
      customMatch.categoryId,
      transaction.amount,
      'custom-rule',
      0.95,
      customMatch.keyword,
    );
  }

  const defaultMatch = DEFAULT_RULES.find(
    (candidate) =>
      isCategoryCompatible(candidate.categoryId, transaction.amount) &&
      candidate.keywords.some((keyword) => containsKeyword(text, keyword)),
  );

  if (defaultMatch) {
    const keyword = defaultMatch.keywords.find((candidate) => containsKeyword(text, candidate));

    return resultFor(
      defaultMatch.categoryId,
      transaction.amount,
      'default-rule',
      0.8,
      keyword ?? null,
    );
  }

  if (transaction.amount > 0) {
    return resultFor('other-income', transaction.amount, 'fallback', 0.5);
  }

  return {
    categoryId: null,
    isTransfer: false,
    isRefund: false,
    source: null,
    confidence: 0,
    evidence: null,
  };
}

/**
 * Compara palavras/frases inteiras para evitar falsos positivos em
 * substrings curtas (por exemplo, "oi" dentro de "foi").
 *
 * @param {string} text
 * @param {string} keyword
 * @returns {boolean}
 */
function containsKeyword(text, keyword) {
  const normalizedKeyword = normalizeText(keyword);

  if (!normalizedKeyword) {
    return false;
  }

  const escaped = normalizedKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(text);
}
