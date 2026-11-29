import { buildBalanceSeries, combineBalanceSeries } from '../../src/core/domain/balance-series.js';

const snapshots = [{ date: '2024-01-01', amount: 1000 }];
const transactions = [
  { isoDate: '2024-01-02', amount: 100 },
  { isoDate: '2024-01-10', amount: -50 },
  { isoDate: '2024-02-05', amount: 200 },
  { isoDate: '2024-03-01', amount: -100 },
];

describe('buildBalanceSeries', () => {
  it('gera pontos diários para períodos curtos', () => {
    const series = buildBalanceSeries({
      snapshots,
      transactions,
      period: { from: '2024-01-01', to: '2024-01-03' },
    });

    expect(series.granularity).toBe('day');
    expect(series.labels).toEqual(['2024-01-01', '2024-01-02', '2024-01-03']);
    expect(series.balances).toEqual([1000, 1100, 1100]);
  });

  it('gera pontos mensais para períodos longos', () => {
    const series = buildBalanceSeries({
      snapshots,
      transactions,
      period: { from: '2024-01-01', to: '2024-09-30' },
    });

    expect(series.granularity).toBe('month');
    expect(series.labels[0]).toBe('2024-01-01');
    expect(series.labels[1]).toBe('2024-01-31');
    expect(series.labels.at(-1)).toBe('2024-09-30');
    expect(series.labels).toHaveLength(10);
    expect(series.balances[0]).toBe(1000);
    expect(series.balances[1]).toBe(1050);
    expect(series.balances[2]).toBe(1250);
    expect(series.balances[3]).toBe(1150);
    expect(series.balances.at(-1)).toBe(1150);
  });

  it('inclui o início e o fim do período mesmo em datas parciais', () => {
    const series = buildBalanceSeries({
      snapshots: [],
      transactions: [{ isoDate: '2024-01-10', amount: 50 }],
      period: { from: '2024-01-15', to: '2024-04-10' },
    });

    expect(series.labels[0]).toBe('2024-01-15');
    expect(series.labels.at(-1)).toBe('2024-04-10');
  });

  it('retorna série vazia para período inválido', () => {
    expect(buildBalanceSeries({ period: { from: '2024-02-01', to: '2024-01-01' } })).toEqual({
      labels: [],
      balances: [],
      granularity: 'day',
    });
    expect(buildBalanceSeries({ period: null })).toEqual({
      labels: [],
      balances: [],
      granularity: 'day',
    });
  });
});

describe('combineBalanceSeries', () => {
  it('soma séries com os mesmos rótulos', () => {
    const combined = combineBalanceSeries([
      { labels: ['2024-01-01', '2024-01-02'], balances: [100, 150], granularity: 'day' },
      { labels: ['2024-01-01', '2024-01-02'], balances: [50, -20], granularity: 'day' },
    ]);

    expect(combined.labels).toEqual(['2024-01-01', '2024-01-02']);
    expect(combined.balances).toEqual([150, 130]);
  });

  it('lida com lista vazia', () => {
    expect(combineBalanceSeries([])).toEqual({
      labels: [],
      balances: [],
      granularity: 'day',
    });
  });
});
