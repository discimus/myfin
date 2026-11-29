import { ValidationError } from '../../core/errors.js';
import { inferCategory, normalizeMerchant } from '../../core/domain/category.js';

/**
 * Aplica categorias, comerciantes normalizados e flags financeiras.
 * Overrides do usuário têm precedência sobre as regras automáticas.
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
   *   rules?: Array<{ keyword: string, categoryId: string }>
   * }} input
   * @returns {import('../../core/domain/transaction.js').Transaction[]}
   */
  execute({ transactions, overrides = {}, rules = [] } = {}) {
    if (!Array.isArray(transactions)) {
      throw new ValidationError('A lista de transações é inválida.');
    }

    const safeOverrides = overrides && typeof overrides === 'object' ? overrides : {};

    return transactions.map((transaction) => {
      const override = safeOverrides[transaction.key];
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
      const categoryId = hasCategoryOverride ? override.categoryId : inferred.categoryId;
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
        merchant: normalizeMerchant(transaction.description),
        isTransfer,
        isRefund,
        excluded,
      });
    });
  }
}
