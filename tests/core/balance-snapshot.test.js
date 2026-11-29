import {
  BalanceSnapshot,
  calculateBalanceAt,
  reconcileLedgerBalance,
} from '../../src/core/domain/balance-snapshot.js';

describe('BalanceSnapshot', () => {
  it('normaliza data, valor e origem', () => {
    const snapshot = new BalanceSnapshot({
      accountId: 'acct-1',
      date: '2024-01-10T12:00:00.000Z',
      amount: '1.234,56',
      source: 'ofx-ledger',
      importId: 'imp-1',
    });

    expect(snapshot.date).toBe('2024-01-10');
    expect(snapshot.amount).toBe(1234.56);
    expect(snapshot.source).toBe('ofx-ledger');
    expect(snapshot.importId).toBe('imp-1');
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it('rejeita dados inválidos', () => {
    expect(() => new BalanceSnapshot({ accountId: '', date: '2024-01-01', amount: 1 })).toThrow(
      'conta',
    );
    expect(() => new BalanceSnapshot({ accountId: 'a', date: 'x', amount: 1 })).toThrow('data');
    expect(() => new BalanceSnapshot({ accountId: 'a', date: '2024-01-01', amount: 'x' })).toThrow(
      'saldo',
    );
  });
});

describe('calculateBalanceAt', () => {
  const snapshots = [
    { date: '2024-01-01', amount: 1000 },
    { date: '2024-02-01', amount: 1500 },
  ];
  const transactions = [
    { isoDate: '2024-01-02', amount: 100 },
    { isoDate: '2024-01-31', amount: -50 },
    { isoDate: '2024-02-01', amount: 200 },
    { isoDate: '2024-02-02', amount: -300 },
  ];

  it('usa o snapshot mais recente e soma apenas transações posteriores', () => {
    expect(calculateBalanceAt({ snapshots, transactions, date: '2024-01-02' }).amount).toBe(1100);
    expect(calculateBalanceAt({ snapshots, transactions, date: '2024-01-31' }).amount).toBe(1050);
    expect(calculateBalanceAt({ snapshots, transactions, date: '2024-02-02' }).amount).toBe(1200);
  });

  it('não inclui transações do mesmo dia do snapshot', () => {
    const result = calculateBalanceAt({ snapshots, transactions, date: '2024-02-01' });

    expect(result.amount).toBe(1500);
    expect(result.reconciled).toBe(true);
    expect(result.snapshot).toBe(snapshots[1]);
  });

  it('soma todas as transações quando não há snapshot', () => {
    const result = calculateBalanceAt({ transactions, date: '2024-01-31' });

    expect(result.amount).toBe(50);
    expect(result.reconciled).toBe(false);
    expect(result.snapshot).toBeNull();
  });

  it('considera todas as transações até a data quando o snapshot é posterior', () => {
    const result = calculateBalanceAt({
      snapshots: [{ date: '2024-03-01', amount: 100 }],
      transactions,
      date: '2024-01-31',
    });

    expect(result.amount).toBe(50);
  });

  it('usa a data mais recente do histórico quando nenhuma é informada', () => {
    const result = calculateBalanceAt({ snapshots, transactions });

    expect(result.date).toBe('2024-02-02');
    expect(result.amount).toBe(1200);
  });

  it('ignora snapshots e transações inválidos', () => {
    const result = calculateBalanceAt({
      snapshots: [
        { date: '', amount: 10 },
        { date: '2024-01-01', amount: 'x' },
      ],
      transactions: [
        { isoDate: 'x', amount: 50 },
        { isoDate: '2024-01-02', amount: 'x' },
      ],
      date: '2024-01-02',
    });

    expect(result.amount).toBe(0);
  });

  it('lida com listas vazias', () => {
    const result = calculateBalanceAt({ date: '2024-01-01' });

    expect(result.amount).toBe(0);
    expect(result.reconciled).toBe(false);
  });
});

describe('reconcileLedgerBalance', () => {
  it('calcula a divergência entre saldo calculado e informado', () => {
    const result = reconcileLedgerBalance({
      snapshots: [{ date: '2024-01-01', amount: 1000 }],
      transactions: [{ isoDate: '2024-01-02', amount: 100 }],
      ledgerBalance: 1110,
      ledgerDate: '2024-01-31',
    });

    expect(result.expected).toBe(1100);
    expect(result.reported).toBe(1110);
    expect(result.delta).toBe(10);
    expect(result.reconciled).toBe(false);
  });

  it('marca como conciliado quando a diferença é menor que um centavo', () => {
    const result = reconcileLedgerBalance({
      snapshots: [],
      transactions: [{ isoDate: '2024-01-02', amount: 100 }],
      ledgerBalance: 100,
      ledgerDate: '2024-01-31',
    });

    expect(result.delta).toBe(0);
    expect(result.reconciled).toBe(true);
  });
});
