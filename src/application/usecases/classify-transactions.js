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
import {
  extractTransferTarget,
  formatTarget,
  isTransferCandidate,
  matchesRegisteredAccount,
} from '../../core/domain/transfer-target.js';

/**
 * Aplica categorias, comerciantes normalizados e flags financeiras.
 * Precedência: override do usuário > conta destino cadastrada > regra do
 * usuário > memória de comerciante > regra padrão > fallback de sinal.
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
   *   merchantMemory?: import('../../core/domain/merchant-memory.js').MerchantMemory,
   *   accounts?: Array<{
   *     id?: string,
   *     nickname?: string,
   *     displayLabel?: string,
   *     bankCode?: string,
   *     branch?: string,
   *     accountNumber?: string
   *   }>
   * }} input
   * @returns {import('../../core/domain/transaction.js').Transaction[]}
   */
  execute({ transactions, overrides = {}, rules = [], merchantMemory = {}, accounts = [] } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    const safeOverrides = overrides && typeof overrides === 'object' ? overrides : {};
    const safeAccounts = Array.isArray(accounts) ? accounts : [];
    const memory = sanitizeMerchantMemory(merchantMemory);

    return transactions.map((transaction) => {
      const override = safeOverrides[transaction.scopedKey] ?? safeOverrides[transaction.key];
      const hasUserOverride = Boolean(override && Object.keys(override).length > 0);
      const transferTarget = isTransferCandidate(transaction)
        ? extractTransferTarget(transaction.description)
        : null;
      const matchedAccount = transferTarget
        ? matchesRegisteredAccount(transferTarget, safeAccounts, {
            sourceAccountId: transaction.accountId,
          })
        : null;
      const autoTransfer = Boolean(matchedAccount && !hasUserOverride);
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
      const skipMemory = Boolean(hasCategoryOverride || autoTransfer);
      const memorySuggestion =
        !skipMemory &&
        inferred.source !== 'refund' &&
        inferred.source !== 'transfer' &&
        inferred.source !== 'custom-rule'
          ? suggestMerchantCategory(memory, transaction.merchant || normalizedMerchant)
          : null;
      const memoryCandidate =
        !skipMemory &&
        inferred.source !== 'refund' &&
        inferred.source !== 'transfer' &&
        inferred.source !== 'custom-rule' &&
        isCategoryCompatible(memorySuggestion?.categoryId, transaction.amount)
          ? memorySuggestion
          : null;
      const useMemory =
        memoryCandidate && memoryCandidate.categoryId !== inferred.categoryId
          ? memoryCandidate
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
      } else if (autoTransfer) {
        const accountLabel =
          matchedAccount.nickname || matchedAccount.displayLabel || matchedAccount.id;
        categoryId = 'transfer';
        categorySource = 'account-transfer';
        categoryConfidence = 1;
        categoryEvidence = `${accountLabel} · ${formatTarget(transferTarget)}`;
      } else if (useMemory && isAutoMemory(useMemory)) {
        categoryId = useMemory.categoryId;
        categorySource = 'memory';
        categoryConfidence = useMemory.confidence;
        categoryEvidence = useMemory.evidence;
      } else if (useMemory && useMemory.confidence >= 0.6) {
        categoryId = useMemory.categoryId;
        categorySource = 'suggestion';
        categoryConfidence = useMemory.confidence;
        categoryEvidence = useMemory.evidence;
      }

      const isInvestment = categoryId === 'investments';
      const isTransfer =
        override && Object.prototype.hasOwnProperty.call(override, 'isTransfer')
          ? Boolean(override.isTransfer)
          : autoTransfer || inferred.isTransfer || categoryId === 'transfer';
      const isRefund =
        override && Object.prototype.hasOwnProperty.call(override, 'isRefund')
          ? Boolean(override.isRefund)
          : inferred.isRefund || (categoryId === 'refund' && transaction.amount > 0);
      const excluded =
        override && Object.prototype.hasOwnProperty.call(override, 'excluded')
          ? Boolean(override.excluded)
          : autoTransfer || isTransfer;

      return transaction.withClassification({
        categoryId,
        merchant: normalizedMerchant,
        isTransfer,
        isRefund,
        isInvestment,
        excluded,
        categorySource,
        categoryConfidence,
        categoryEvidence,
        transferTarget,
        transferAccountId: matchedAccount?.id ?? null,
        transferAccountLabel: matchedAccount
          ? matchedAccount.nickname || matchedAccount.displayLabel || matchedAccount.id
          : null,
      });
    });
  }
}

/**
 * @param {string|null} source
 * @returns {'user'|'rule'|'memory'|'suggestion'|'fallback'|'refund'|'transfer'|'account-transfer'|null}
 */
function normalizeSource(source) {
  if (source === 'custom-rule' || source === 'default-rule') {
    return 'rule';
  }

  if (
    source === 'refund' ||
    source === 'transfer' ||
    source === 'account-transfer' ||
    source === 'fallback'
  ) {
    return source;
  }

  return null;
}

/**
 * Auto-aplicação só com evidência estatística forte.
 *
 * @param {{ confidence: number, total: number, similarity: number }} suggestion
 * @returns {boolean}
 */
function isAutoMemory(suggestion) {
  const minimumSample = suggestion.similarity === 1 ? 5 : 8;

  return suggestion.confidence >= 0.95 && suggestion.total >= minimumSample;
}
