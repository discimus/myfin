import { ValidationError } from '../../core/errors.js';
import {
  inferCategory,
  isCategoryCompatible,
  normalizeMerchant,
} from '../../core/domain/category.js';
import {
  sanitizeMerchantMemory,
  suggestMerchantCategory,
} from '../../core/domain/merchant-memory.js';

/**
 * Aplica categorias, comerciantes normalizados e flags financeiras.
 * Precedência: override do usuário > regra do usuário > memória de
 * comerciante > regra padrão > fallback de sinal.
 */
export class ClassifyTransactions {
  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   overrides?: Record<string, {
   *     categoryId?: string|null,
   *     isTransfer?: boolean,
   *     isRefund?: boolean,
   *     excluded?: boolean
   *   }>,
   *   rules?: Array<{ keyword: string, categoryId: string }>,
   *   merchantMemory?: import('../../core/domain/merchant-memory.js').MerchantMemory
   * }} input
   * @returns {import('../../core/domain/transaction.js').Transaction[]}
   */
  execute({ transactions, overrides = {}, rules = [], merchantMemory = {} } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    const safeOverrides = overrides && typeof overrides === 'object' ? overrides : {};
    const memory = sanitizeMerchantMemory(merchantMemory);

    return transactions.map((transaction) => {
      const override = safeOverrides[transaction.key];
      const normalizedMerchant = normalizeMerchant(transaction.description);
      const inferred = inferCategory(
        {
          description: transaction.description,
          merchant: transaction.merchant,
          amount: transaction.amount,
          type: transaction.type,
        },
        rules,
      );

      const hasCategoryOverride =
        override && Object.prototype.hasOwnProperty.call(override, 'categoryId');
      const memorySuggestion =
        !hasCategoryOverride &&
        inferred.source !== 'refund' &&
        inferred.source !== 'transfer' &&
        inferred.source !== 'custom-rule'
          ? suggestMerchantCategory(memory, transaction.merchant || normalizedMerchant)
          : null;

      let categoryId = inferred.categoryId;
      let categorySource = normalizeSource(inferred.source);
      let categoryConfidence = inferred.confidence;
      let categoryEvidence = inferred.evidence;

      if (hasCategoryOverride) {
        categoryId = override.categoryId;
        categorySource = 'user';
        categoryConfidence = 1;
        categoryEvidence = null;
      } else if (
        memorySuggestion &&
        isCategoryCompatible(memorySuggestion.categoryId, transaction.amount)
      ) {
        categoryId = memorySuggestion.categoryId;
        categorySource = 'memory';
        categoryConfidence = memorySuggestion.confidence;
        categoryEvidence = memorySuggestion.evidence;
      }

      const isTransfer =
        override && Object.prototype.hasOwnProperty.call(override, 'isTransfer')
          ? Boolean(override.isTransfer)
          : inferred.isTransfer || categoryId === 'transfer';
      const isRefund =
        override && Object.prototype.hasOwnProperty.call(override, 'isRefund')
          ? Boolean(override.isRefund)
          : inferred.isRefund || (categoryId === 'refund' && transaction.amount > 0);
      const excluded =
        override && Object.prototype.hasOwnProperty.call(override, 'excluded')
          ? Boolean(override.excluded)
          : isTransfer;

      return transaction.withClassification({
        categoryId,
        merchant: normalizedMerchant,
        isTransfer,
        isRefund,
        excluded,
        categorySource,
        categoryConfidence,
        categoryEvidence,
      });
    });
  }
}

/**
 * @param {string|null} source
 * @returns {'user'|'rule'|'memory'|'fallback'|'refund'|'transfer'|null}
 */
function normalizeSource(source) {
  if (source === 'custom-rule' || source === 'default-rule') {
    return 'rule';
  }

  if (source === 'refund' || source === 'transfer' || source === 'fallback') {
    return source;
  }

  return null;
}
