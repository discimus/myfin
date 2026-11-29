import { ValidationError } from '../errors.js';
import { normalizeCurrency } from '../utils/number.js';

/**
 * Entidade de domínio que representa a conta bancária de origem do extrato.
 */
export class BankAccount {
  /**
   * @param {{
   *   currency?: string,
   *   bankCode?: string,
   *   branch?: string,
   *   accountNumber?: string,
   *   accountType?: string,
   *   name?: string
   * }} [input]
   */
  constructor({
    currency = 'BRL',
    bankCode = '',
    branch = '',
    accountNumber = '',
    accountType = '',
    name = '',
  } = {}) {
    const normalizedCurrency = normalizeCurrency(currency, '');

    if (!normalizedCurrency) {
      throw new ValidationError('A moeda da conta é inválida.');
    }

    this.currency = normalizedCurrency;
    this.bankCode = String(bankCode ?? '').trim();
    this.branch = String(branch ?? '').trim();
    this.accountNumber = String(accountNumber ?? '').trim();
    this.accountType = String(accountType ?? '').trim();
    this.name = String(name ?? '').trim();

    Object.freeze(this);
  }

  /** Resumo seguro para exibição, sem expor campos vazios. */
  get displayLabel() {
    const parts = [];

    if (this.name) {
      parts.push(this.name);
    }

    if (this.bankCode) {
      parts.push(`Banco ${this.bankCode}`);
    }

    if (this.branch) {
      parts.push(`Ag. ${this.branch}`);
    }

    if (this.accountNumber) {
      parts.push(`Conta ${this.accountNumber}`);
    }

    parts.push(this.currency);

    return parts.join(' · ');
  }

  toJSON() {
    return {
      currency: this.currency,
      bankCode: this.bankCode,
      branch: this.branch,
      accountNumber: this.accountNumber,
      accountType: this.accountType,
      name: this.name,
    };
  }
}
