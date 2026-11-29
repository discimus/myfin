import {
  addMonths,
  daysInRange,
  endOfMonth,
  previousRange,
  startOfMonth,
} from '../../src/core/utils/period.js';

describe('period utils', () => {
  it('calcula início, fim e deslocamento de meses', () => {
    expect(startOfMonth('2024-02-15')).toBe('2024-02-01');
    expect(endOfMonth('2024-02-15')).toBe('2024-02-29');
    expect(addMonths('2024-01-01', -1)).toBe('2023-12-01');
    expect(addMonths('2024-01-01', 2)).toBe('2024-03-01');
  });

  it('calcula a janela anterior com a mesma duração', () => {
    expect(previousRange({ from: '2024-03-01', to: '2024-03-31' })).toEqual({
      from: '2024-01-30',
      to: '2024-02-29',
    });
    expect(daysInRange('2024-01-01', '2024-01-31')).toBe(31);
    expect(daysInRange('2024-02-01', '2024-02-29')).toBe(29);
  });
});
