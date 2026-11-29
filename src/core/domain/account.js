import { ValidationError } from '../errors.js';
import { normalizeCurrency } from '../utils/number.js';

/**
 * Conta persistida pelo usuário. Diferente de `BankAccount`, que representa
 * apenas os metadados de um extrato OFX, a conta tem identidade estável,
 * apelido e pode receber várias importações ao longo do tempo.
 */
export class Account {
  /**
   * @param {{
   *   id?: string,
   *   nickname?: string,
   *   currency?: string,
   *   bankCode?: string,
   *   branch?: string,
   *   accountNumber?: string,
   *   accountType?: string,
   *   archived?: boolean,
   *   createdAt?: string,
   *   updatedAt?: string
   * }} [input]
   */
  constructor({
    id,
    nickname = '',
    currency = 'BRL',
    bankCode = '',
    branch = '',
    accountNumber = '',
    accountType = '',
    archived = false,
    createdAt,
    updatedAt,
  } = {}) {
    const normalizedCurrency = normalizeCurrency(currency, '');

    if (!normalizedCurrency) {
      throw new ValidationError('A moeda da conta é inválida.');
    }

    const now = new Date().toISOString();

    this.id = String(id ?? createAccountId({ bankCode, branch, accountNumber })).trim();
    this.nickname = String(nickname ?? '').trim();
    this.currency = normalizedCurrency;
    this.bankCode = String(bankCode ?? '').trim();
    this.branch = String(branch ?? '').trim();
    this.accountNumber = String(accountNumber ?? '').trim();
    this.accountType = String(accountType ?? '').trim();
    this.archived = Boolean(archived);
    this.createdAt = createdAt ?? now;
    this.updatedAt = updatedAt ?? now;

    if (!this.id) {
      throw new ValidationError('A conta precisa de um identificador.');
    }

    Object.freeze(this);
  }

  /**
   * @param {import('./bank-account.js').BankAccount} bankAccount
   * @param {{ id?: string, nickname?: string }} [options]
   * @returns {Account}
   */
  static fromBankAccount(bankAccount, { id, nickname } = {}) {
    return new Account({
      id,
      nickname: nickname ?? bankAccount?.name ?? '',
      currency: bankAccount?.currency ?? 'BRL',
      bankCode: bankAccount?.bankCode ?? '',
      branch: bankAccount?.branch ?? '',
      accountNumber: bankAccount?.accountNumber ?? '',
      accountType: bankAccount?.accountType ?? '',
    });
  }

  /** Identidade usada para reconhecer a mesma conta em novos extratos. */
  get fingerprint() {
    return accountFingerprint(this);
  }

  get displayLabel() {
    const parts = [];

    if (this.nickname) {
      parts.push(this.nickname);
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

  /**
   * @param {Partial<Account>} patch
   * @returns {Account}
   */
  withChanges(patch) {
    return new Account({
      ...this.toJSON(),
      ...patch,
      createdAt: this.createdAt,
      updatedAt: new Date().toISOString(),
    });
  }

  toJSON() {
    return {
      id: this.id,
      nickname: this.nickname,
      currency: this.currency,
      bankCode: this.bankCode,
      branch: this.branch,
      accountNumber: this.accountNumber,
      accountType: this.accountType,
      archived: this.archived,
      fingerprint: this.fingerprint,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

/**
 * Fingerprint sem dados pessoais, usado só para correlacionar extratos.
 *
 * @param {{ bankCode?: string, branch?: string, accountNumber?: string }} account
 * @returns {string}
 */
export function accountFingerprint(account) {
  return [
    normalizePart(account?.bankCode),
    normalizePart(account?.branch),
    normalizePart(account?.accountNumber),
  ].join('|');
}

/**
 * Sugere um apelido legível para uma conta recém-importada.
 *
 * @param {{ accountType?: string, accountNumber?: string }} account
 * @returns {string}
 */
export function suggestedAccountName(account) {
  return (
    accountTypeLabel(account?.accountType) ||
    (account?.accountNumber ? `Conta ${account.accountNumber}` : 'Conta principal')
  );
}

/**
 * @param {string} type
 * @returns {string}
 */
export function accountTypeLabel(type) {
  const labels = {
    CHECKING: 'Conta corrente',
    SAVINGS: 'Poupança',
    MONEYMRKT: 'Conta remunerada',
    CREDITLINE: 'Limite de crédito',
    CD: 'Certificado de depósito',
  };

  return labels[String(type ?? '').toUpperCase()] ?? '';
}

/**
 * Gera um id determinístico quando há número de conta; caso contrário usa
 * UUID para permitir contas manuais.
 *
 * @param {{ bankCode?: string, branch?: string, accountNumber?: string }} account
 * @returns {string}
 */
export function createAccountId(account) {
  const fingerprint = accountFingerprint(account);

  if (fingerprint.replace(/\|/g, '')) {
    return `acct-${slug(fingerprint)}`;
  }

  return `acct-${randomId()}`;
}

/**
 * @param {string} value
 * @returns {string}
 */
function normalizePart(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * @param {string} value
 * @returns {string}
 */
function slug(value) {
  return normalizePart(value).replace(/-+/g, '-') || randomId();
}

function randomId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
