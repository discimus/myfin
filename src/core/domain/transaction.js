import { ValidationError } from '../errors.js';
import { toDate, toIsoDate } from '../utils/date.js';
import { parseDecimal } from '../utils/number.js';

/** @typedef {'income'|'expense'|'neutral'} TransactionDirection */

/**
 * Entidade de domínio que representa uma transação bancária.
 * Não depende de DOM, Alpine, Chart.js ou de qualquer detalhe de apresentação.
 */
export class Transaction {
  /**
   * @param {{
   *   amount: number|string,
   *   description?: string,
   *   postedAt: Date|string|number,
   *   type?: string,
   *   id?: string|null
   * }} input
   */
  constructor({ amount, description, postedAt, type, id } = {}) {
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

  get absoluteAmount() {
    return Math.abs(this.amount);
  }

  get isoDate() {
    return toIsoDate(this.postedAt);
  }

  toJSON() {
    return {
      amount: this.amount,
      description: this.description,
      postedAt: this.postedAt.toISOString(),
      type: this.type,
      id: this.id,
    };
  }
}
