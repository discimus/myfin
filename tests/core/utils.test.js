import { BankAccount } from '../../src/core/domain/bank-account.js';
import { ValidationError } from '../../src/core/errors.js';
import {
  compareDates,
  formatDate,
  formatDayMonth,
  toDate,
  toIsoDate,
} from '../../src/core/utils/date.js';
import { formatCurrency, parseDecimal } from '../../src/core/utils/number.js';
import { pastelFromIndex, rgbToHex } from '../../src/core/utils/color.js';

describe('BankAccount', () => {
  it('normaliza a moeda e monta um rótulo legível', () => {
    const account = new BankAccount({
      currency: 'brl',
      bankCode: '001',
      branch: '1234',
      accountNumber: '56789-0',
    });

    expect(account.currency).toBe('BRL');
    expect(account.displayLabel).toBe('Banco 001 · Ag. 1234 · Conta 56789-0 · BRL');
  });

  it('rejeita moeda inválida', () => {
    expect(() => new BankAccount({ currency: 'R$' })).toThrow(ValidationError);
  });
});

describe('date utils', () => {
  it('converte datas e mantém o dia em UTC', () => {
    expect(toIsoDate('2024-01-15T23:30:00.000Z')).toBe('2024-01-15');
    expect(toDate('invalida')).toBeNull();
    expect(formatDate('2024-01-15T00:00:00.000Z')).toBe('15/01/2024');
    expect(formatDayMonth('2024-01-15T00:00:00.000Z')).toContain('15');
  });

  it('compara datas de forma estável', () => {
    expect(compareDates('2024-01-01', '2024-01-02')).toBeLessThan(0);
    expect(compareDates('2024-01-02', '2024-01-02')).toBe(0);
    expect(compareDates(null, '2024-01-01')).toBeGreaterThan(0);
  });
});

describe('number utils', () => {
  it('interpreta formatos decimais brasileiros e internacionais', () => {
    expect(parseDecimal('1.234,56')).toBe(1234.56);
    expect(parseDecimal('1234.56')).toBe(1234.56);
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal('')).toBeNaN();
  });

  it('formata moeda', () => {
    expect(formatCurrency(1234.5, 'BRL')).toContain('1.234,50');
    expect(formatCurrency(Number.NaN, 'BRL')).toBe('—');
  });
});

describe('color utils', () => {
  it('gera cores hexadecimais determinísticas', () => {
    const first = pastelFromIndex(3);
    const second = pastelFromIndex(3);

    expect(first).toBe(second);
    expect(first).toMatch(/^#[0-9a-f]{6}$/);
    expect(rgbToHex(255, 0, 16)).toBe('#ff0010');
  });
});
