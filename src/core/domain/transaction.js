import { ValidationError } from '../errors.js';
import { toDate, toIsoDate } from '../utils/date.js';
import { parseDecimal } from '../utils/number.js';

const CLASSIFICATION_SOURCES = new Set([
  'user',
  'rule',
  'memory',
  'suggestion',
  'fallback',
  'refund',
  'transfer',
  'account-transfer',
  'account-transfer-pair',
]);

/** @typedef {'income'|'expense'|'neutral'} TransactionDirection */

/**
 * Entidade de domínio que representa uma transação bancária.
 * Não depende de DOM, Chart.js ou de qualquer detalhe de apresentação.
 */
export class Transaction {
  /**
   * @param {{
   *   amount: number|string,
   *   description?: string,
   *   postedAt: Date|string|number,
   *   type?: string,
   *   id?: string|null,
   *   categoryId?: string|null,
   *   merchant?: string|null,
   *   isTransfer?: boolean,
   *   isRefund?: boolean,
   *   isInvestment?: boolean,
   *   excluded?: boolean,
   *   categorySource?: string|null,
   *   categoryConfidence?: number|null,
   *   categoryEvidence?: string|null,
   *   accountId?: string|null,
   *   accountLabel?: string|null,
   *   transferTarget?: Object|null,
   *   transferAccountId?: string|null,
   *   transferAccountLabel?: string|null
   * }} input
   */
  constructor({
    amount,
    description,
    postedAt,
    type,
    id,
    categoryId = null,
    merchant = null,
    isTransfer = false,
    isRefund = false,
    isInvestment = false,
    excluded = false,
    categorySource = null,
    categoryConfidence = null,
    categoryEvidence = null,
    accountId = null,
    accountLabel = null,
    transferTarget = null,
    transferAccountId = null,
    transferAccountLabel = null,
  } = {}) {
    const parsedAmount = parseDecimal(amount);

    if (!Number.isFinite(parsedAmount)) {
      throw new ValidationError('A transação possui um valor inválido.');
    }

    const parsedDate = toDate(postedAt);

    if (!parsedDate) {
      throw new ValidationError('A transação possui uma data inválida.');
    }

    const normalizedDescription = String(description ?? '')
      .replace(/\s+/g, ' ')
      .trim();

    this.amount = parsedAmount;
    this.description = normalizedDescription || 'Sem descrição';
    this.postedAt = parsedDate;
    this.type =
      String(type ?? '')
        .trim()
        .toUpperCase() || 'OTHER';
    this.id = id === null || id === undefined || id === '' ? null : String(id);
    this.categoryId =
      categoryId === null || categoryId === undefined || categoryId === ''
        ? null
        : String(categoryId);
    this.merchant =
      merchant === null || merchant === undefined || merchant === '' ? null : String(merchant);
    this.isTransfer = Boolean(isTransfer) || this.categoryId === 'transfer';
    this.isRefund = Boolean(isRefund);
    this.isInvestment = Boolean(isInvestment) || this.categoryId === 'investments';
    this.excluded = Boolean(excluded) || this.isTransfer;
    this.categorySource = CLASSIFICATION_SOURCES.has(categorySource) ? categorySource : null;
    this.categoryConfidence = Number.isFinite(categoryConfidence)
      ? Math.min(1, Math.max(0, Number(categoryConfidence)))
      : null;
    this.categoryEvidence =
      categoryEvidence === null || categoryEvidence === undefined || categoryEvidence === ''
        ? null
        : String(categoryEvidence);
    this.accountId =
      accountId === null || accountId === undefined || accountId === '' ? null : String(accountId);
    this.accountLabel =
      accountLabel === null || accountLabel === undefined || accountLabel === ''
        ? null
        : String(accountLabel);
    this.transferTarget =
      transferTarget && transferTarget.accountNumber ? Object.freeze({ ...transferTarget }) : null;
    this.transferAccountId =
      transferAccountId === null || transferAccountId === undefined || transferAccountId === ''
        ? null
        : String(transferAccountId);
    this.transferAccountLabel =
      transferAccountLabel === null ||
      transferAccountLabel === undefined ||
      transferAccountLabel === ''
        ? null
        : String(transferAccountLabel);

    Object.freeze(this);
  }

  /** @returns {TransactionDirection} */
  get direction() {
    if (this.amount > 0) {
      return 'income';
    }

    if (this.amount < 0) {
      return 'expense';
    }

    return 'neutral';
  }

  get isIncome() {
    return this.direction === 'income';
  }

  get isExpense() {
    return this.direction === 'expense';
  }

  get countsAsIncome() {
    return (
      this.amount > 0 && !this.isTransfer && !this.isRefund && !this.isInvestment && !this.excluded
    );
  }

  get countsAsExpense() {
    return this.amount < 0 && !this.isTransfer && !this.isInvestment && !this.excluded;
  }

  get countsAsRefund() {
    return this.amount > 0 && this.isRefund && !this.isTransfer && !this.excluded;
  }

  get countsAsInvestment() {
    return this.isInvestment && !this.isTransfer && !this.excluded;
  }

  get absoluteAmount() {
    return Math.abs(this.amount);
  }

  get isoDate() {
    return toIsoDate(this.postedAt);
  }

  /** Chave estável para overrides locais. */
  get key() {
    if (this.id) {
      return `id:${this.id}`;
    }

    return `tx:${this.isoDate}:${this.amount.toFixed(2)}:${this.description}`;
  }

  /**
   * Chave de override com namespace de conta. FITIDs podem se repetir em
   * contas diferentes, então a chave global precisa incluir a conta.
   */
  get scopedKey() {
    return this.accountId ? `acct:${this.accountId}|${this.key}` : this.key;
  }

  /**
   * Cria uma nova transação imutável com a classificação aplicada.
   *
   * @param {{
   *   categoryId?: string|null,
   *   merchant?: string|null,
   *   isTransfer?: boolean,
   *   isRefund?: boolean,
   *   isInvestment?: boolean,
   *   excluded?: boolean,
   *   categorySource?: string|null,
   *   categoryConfidence?: number|null,
   *   categoryEvidence?: string|null,
   *   accountId?: string|null,
   *   accountLabel?: string|null,
   *   transferTarget?: Object|null,
   *   transferAccountId?: string|null,
   *   transferAccountLabel?: string|null
   * }} classification
   * @returns {Transaction}
   */
  withClassification(classification) {
    return new Transaction({
      ...this.toJSON(),
      categorySource: this.categorySource,
      categoryConfidence: this.categoryConfidence,
      categoryEvidence: this.categoryEvidence,
      accountId: this.accountId,
      accountLabel: this.accountLabel,
      transferTarget: this.transferTarget,
      transferAccountId: this.transferAccountId,
      transferAccountLabel: this.transferAccountLabel,
      ...classification,
    });
  }

  toJSON() {
    return {
      amount: this.amount,
      description: this.description,
      postedAt: this.postedAt.toISOString(),
      type: this.type,
      id: this.id,
      categoryId: this.categoryId,
      merchant: this.merchant,
      isTransfer: this.isTransfer,
      isRefund: this.isRefund,
      excluded: this.excluded,
    };
  }
}
