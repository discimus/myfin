import {
  Account,
  accountFingerprint,
  accountTypeLabel,
  createAccountId,
  suggestedAccountName,
} from '../../src/core/domain/account.js';
import { BankAccount } from '../../src/core/domain/bank-account.js';

describe('Account', () => {
  it('cria uma conta com id determinístico a partir dos dados bancários', () => {
    const account = new Account({
      nickname: 'Conta corrente',
      bankCode: '001',
      branch: '1234',
      accountNumber: '12345-6',
    });

    expect(account.id).toBe('acct-001-1234-12345-6');
    expect(account.fingerprint).toBe('001|1234|12345-6');
    expect(account.displayLabel).toContain('Conta corrente');
    expect(account.displayLabel).toContain('Conta 12345-6');
    expect(Object.isFrozen(account)).toBe(true);
  });

  it('converte BankAccount e preserva o apelido', () => {
    const bankAccount = new BankAccount({
      currency: 'USD',
      bankCode: '341',
      accountNumber: '99',
      name: 'Reserva',
    });
    const account = Account.fromBankAccount(bankAccount, { nickname: 'Dólar' });

    expect(account.currency).toBe('USD');
    expect(account.nickname).toBe('Dólar');
    expect(account.accountNumber).toBe('99');
  });

  it('gera id aleatório quando não há número de conta', () => {
    const first = createAccountId({});
    const second = createAccountId({});

    expect(first).toMatch(/^acct-/);
    expect(first).not.toBe(second);
  });

  it('atualiza dados sem perder id e data de criação', () => {
    const account = new Account({ id: 'acct-1', nickname: 'Antiga', createdAt: '2024-01-01' });
    const updated = account.withChanges({ nickname: 'Nova' });

    expect(updated.id).toBe('acct-1');
    expect(updated.nickname).toBe('Nova');
    expect(updated.createdAt).toBe('2024-01-01');
    expect(updated.updatedAt).toBeTruthy();
  });

  it('rejeita moeda inválida', () => {
    expect(() => new Account({ currency: 'X' })).toThrow('moeda');
  });

  it('normaliza fingerprint de valores vazios', () => {
    expect(accountFingerprint({})).toBe('||');
  });

  it('sugere um apelido legível para contas novas', () => {
    expect(suggestedAccountName({ accountType: 'CHECKING' })).toBe('Conta corrente');
    expect(suggestedAccountName({ accountType: 'savings' })).toBe('Poupança');
    expect(suggestedAccountName({ accountNumber: '12345-6' })).toBe('Conta 12345-6');
    expect(suggestedAccountName({})).toBe('Conta principal');
  });

  it('traduz apenas tipos de conta conhecidos', () => {
    expect(accountTypeLabel('CD')).toBe('Certificado de depósito');
    expect(accountTypeLabel('OUTRO')).toBe('');
  });
});
