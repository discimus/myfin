import { GenerateReports } from '../../src/application/usecases/generate-reports.js';
import { BankAccount } from '../../src/core/domain/bank-account.js';
import { Transaction } from '../../src/core/domain/transaction.js';
import { ValidationError } from '../../src/core/errors.js';

function transaction(amount, description, date, type = 'OTHER', categoryId = null) {
  return new Transaction({ amount, description, postedAt: date, type, categoryId });
}

const transactions = [
  transaction(100, 'Salário', '2024-01-02T00:00:00.000Z', 'CREDIT', 'salary'),
  transaction(50, 'Freela', '2024-01-01T00:00:00.000Z', 'CREDIT', 'freelance'),
  transaction(25, 'Salário', '2024-01-01T00:00:00.000Z', 'CREDIT', 'salary'),
  transaction(-10, 'Mercado', '2024-01-02T00:00:00.000Z', 'DEBIT', 'groceries'),
  transaction(-20, 'Mercado', '2024-01-03T00:00:00.000Z', 'DEBIT', 'groceries'),
  transaction(-5, 'Farmácia', '2024-01-03T00:00:00.000Z', 'DEBIT', 'health'),
];

describe('GenerateReports', () => {
  it('agrupa receitas e despesas por dia em ordem cronológica', () => {
    const account = new BankAccount({ currency: 'BRL' });
    const report = new GenerateReports().execute({ transactions, account });

    expect(report.currency).toBe('BRL');
    expect(report.summary.balance).toBe(140);
    expect(report.charts.flowByDay).toEqual({
      labels: ['2024-01-01', '2024-01-02', '2024-01-03'],
      incomes: [75, 100, 0],
      expenses: [0, 10, 25],
      incomeCounts: [2, 1, 0],
      expenseCounts: [0, 1, 2],
    });
  });

  it('agrupa transações por categoria e destaca as maiores', () => {
    const report = new GenerateReports().execute({ transactions });

    expect(report.charts.incomeByCategory.labels).toEqual(['Salário', 'Freelance']);
    expect(report.charts.incomeByCategory.values).toEqual([125, 50]);
    expect(report.charts.expensesByCategory.labels).toEqual(['Mercado', 'Saúde']);
    expect(report.charts.expensesByCategory.values).toEqual([30, 5]);
  });

  it('soma as categorias excedentes em "Outros"', () => {
    const report = new GenerateReports({ maxPieSlices: 1 }).execute({ transactions });
    const expenses = report.charts.expensesByCategory;

    expect(expenses.labels).toEqual(['Mercado', 'Outros']);
    expect(expenses.values).toEqual([30, 5]);
    expect(expenses.counts).toEqual([2, 1]);
  });

  it('não inclui transferências e estornos no fluxo nem nas categorias de despesa', () => {
    const report = new GenerateReports().execute({
      transactions: [
        transaction(1000, 'Salário', '2024-01-05', 'CREDIT', 'salary'),
        transaction(-100, 'Mercado', '2024-01-06', 'DEBIT', 'groceries'),
        new Transaction({
          amount: -500,
          description: 'Transferência',
          postedAt: '2024-01-07',
          type: 'TRANSFER',
          categoryId: 'transfer',
          excluded: true,
        }),
        new Transaction({
          amount: 30,
          description: 'Estorno',
          postedAt: '2024-01-08',
          type: 'CREDIT',
          categoryId: 'refund',
          isRefund: true,
        }),
      ],
    });

    expect(report.summary.totalIncome).toBe(1000);
    expect(report.summary.netExpenses).toBe(70);
    expect(report.charts.flowByDay.incomes).toEqual([1000, 0]);
    expect(report.charts.flowByDay.expenses).toEqual([0, 100]);
    expect(report.charts.expensesByCategory.labels).toEqual(['Mercado']);
    expect(report.charts.expensesByCategory.values).toEqual([100]);
  });

  it('inclui transferências externas no fluxo e na categoria de despesa', () => {
    const report = new GenerateReports().execute({
      transactions: [
        transaction(1000, 'Salário', '2024-01-05', 'CREDIT', 'salary'),
        transaction(-500, 'Transferência enviada', '2024-01-07', 'TRANSFER', 'transfer'),
      ],
    });

    expect(report.summary.totalExpenses).toBe(500);
    expect(report.charts.expensesByCategory.labels).toEqual(['Transferências']);
    expect(report.charts.expensesByCategory.values).toEqual([500]);
  });

  it('reaproveita o resumo recebido', () => {
    const summary = { currency: 'USD', balance: 1 };
    const report = new GenerateReports().execute({ transactions, summary });

    expect(report.summary).toBe(summary);
    expect(report.currency).toBe('USD');
  });

  it('rejeita listas inválidas e limite de fatias inválido', () => {
    expect(() => new GenerateReports({ maxPieSlices: 0 })).toThrow(ValidationError);
    expect(() => new GenerateReports({ maxSankeyNodes: 0 })).toThrow(ValidationError);
    expect(() => new GenerateReports().execute({ transactions: null })).toThrow(ValidationError);
  });

  it('lida com listas vazias', () => {
    const report = new GenerateReports().execute({ transactions: [] });

    expect(report.charts.expensesByCategory.labels).toEqual([]);
    expect(report.charts.sankey).toEqual({
      nodes: [],
      flows: [],
      totals: { income: 0, expenses: 0, refunds: 0, invested: 0, savings: 0 },
    });
    expect(report.charts.flowByDay).toEqual({
      labels: [],
      incomes: [],
      expenses: [],
      incomeCounts: [],
      expenseCounts: [],
    });
    expect(report.charts.monthlyFlow).toEqual({
      labels: [],
      incomes: [],
      expenses: [],
      balances: [],
    });
  });

  describe('monthlyFlow', () => {
    it('agrega todos os meses do período, incluindo meses vazios', () => {
      const report = new GenerateReports().execute({
        transactions: [],
        allTransactions: [
          transaction(1000, 'Salário', '2023-12-05', 'CREDIT', 'salary'),
          transaction(-200, 'Mercado', '2023-12-10', 'DEBIT', 'groceries'),
          transaction(500, 'Salário', '2024-01-05', 'CREDIT', 'salary'),
          transaction(-100, 'Mercado', '2024-01-10', 'DEBIT', 'groceries'),
          transaction(700, 'Freela', '2024-02-10', 'CREDIT', 'freelance'),
          transaction(-50, 'Mercado', '2024-02-12', 'DEBIT', 'groceries'),
        ],
        period: { from: '2023-12-01', to: '2024-03-31' },
      });

      expect(report.charts.monthlyFlow).toEqual({
        labels: ['2023-12', '2024-01', '2024-02', '2024-03'],
        incomes: [1000, 500, 700, 0],
        expenses: [200, 100, 50, 0],
        balances: [800, 400, 650, 0],
      });
    });

    it('não limita a evolução a seis meses', () => {
      const report = new GenerateReports().execute({
        transactions: [],
        allTransactions: [
          transaction(100, 'Salário', '2023-08-05', 'CREDIT', 'salary'),
          transaction(200, 'Salário', '2024-03-05', 'CREDIT', 'salary'),
        ],
        period: { from: '2023-08-01', to: '2024-03-31' },
      });
      const monthly = report.charts.monthlyFlow;

      expect(monthly.labels).toHaveLength(8);
      expect(monthly.labels[0]).toBe('2023-08');
      expect(monthly.labels.at(-1)).toBe('2024-03');
      expect(monthly.incomes[0]).toBe(100);
      expect(monthly.incomes.at(-1)).toBe(200);
    });

    it('ignora transações fora do período selecionado', () => {
      const report = new GenerateReports().execute({
        transactions: [],
        allTransactions: [
          transaction(999, 'Fora', '2024-01-31', 'CREDIT', 'salary'),
          transaction(100, 'Dentro', '2024-02-01', 'CREDIT', 'salary'),
          transaction(888, 'Fora', '2024-02-29', 'CREDIT', 'salary'),
        ],
        period: { from: '2024-02-01', to: '2024-02-15' },
      });

      expect(report.charts.monthlyFlow).toEqual({
        labels: ['2024-02'],
        incomes: [100],
        expenses: [0],
        balances: [100],
      });
    });

    it('inclui estornos no saldo, mas não nas despesas', () => {
      const report = new GenerateReports().execute({
        transactions: [],
        allTransactions: [
          transaction(1000, 'Salário', '2024-01-05', 'CREDIT', 'salary'),
          transaction(-100, 'Mercado', '2024-01-10', 'DEBIT', 'groceries'),
          new Transaction({
            amount: 30,
            description: 'Estorno',
            postedAt: '2024-01-12',
            type: 'CREDIT',
            categoryId: 'refund',
            isRefund: true,
          }),
        ],
        period: { from: '2024-01-01', to: '2024-01-31' },
      });
      const monthly = report.charts.monthlyFlow;

      expect(monthly.expenses.at(-1)).toBe(100);
      expect(monthly.balances.at(-1)).toBe(930);
    });

    it('mantém saldo negativo quando as despesas superam as receitas', () => {
      const report = new GenerateReports().execute({
        transactions: [],
        allTransactions: [
          transaction(100, 'Freela', '2024-01-05', 'CREDIT', 'freelance'),
          transaction(-300, 'Mercado', '2024-01-10', 'DEBIT', 'groceries'),
        ],
        period: { from: '2024-01-01', to: '2024-01-31' },
      });

      expect(report.charts.monthlyFlow.balances.at(-1)).toBe(-200);
    });
  });

  describe('sankey', () => {
    const sumFlows = (flows, direction) =>
      flows
        .filter((flow) => flow[direction] === 'total')
        .reduce((accumulator, flow) => accumulator + flow.flow, 0);

    it('conecta receitas ao total e distribui despesas e economia', () => {
      const { sankey } = new GenerateReports().execute({ transactions }).charts;

      expect(sankey.totals).toEqual({
        income: 175,
        expenses: 35,
        refunds: 0,
        invested: 0,
        savings: 140,
      });
      expect(sankey.flows).toEqual([
        { from: 'in:salary', to: 'total', flow: 125 },
        { from: 'in:freelance', to: 'total', flow: 50 },
        { from: 'total', to: 'out:groceries', flow: 30 },
        { from: 'total', to: 'out:health', flow: 5 },
        { from: 'total', to: 'out:savings', flow: 140 },
      ]);
      expect(sumFlows(sankey.flows, 'to')).toBe(175);
      expect(sumFlows(sankey.flows, 'from')).toBe(175);
    });

    it('usa os rótulos das categorias nos nós', () => {
      const { sankey } = new GenerateReports().execute({ transactions }).charts;
      const labels = Object.fromEntries(sankey.nodes.map((node) => [node.key, node.label]));

      expect(labels['in:salary']).toBe('Salário');
      expect(labels['in:freelance']).toBe('Freelance');
      expect(labels['out:groceries']).toBe('Mercado');
      expect(labels['out:savings']).toBe('Economia');
      expect(labels.total).toBe('Total');
    });

    it('inclui estornos como fonte para manter o fluxo balanceado', () => {
      const report = new GenerateReports().execute({
        transactions: [
          transaction(1000, 'Salário', '2024-01-02', 'CREDIT', 'salary'),
          transaction(-100, 'Mercado', '2024-01-03', 'DEBIT', 'groceries'),
          new Transaction({
            amount: 30,
            description: 'Estorno',
            postedAt: '2024-01-04',
            type: 'CREDIT',
            categoryId: 'refund',
            isRefund: true,
          }),
        ],
      });
      const { sankey } = report.charts;

      expect(sankey.totals).toEqual({
        income: 1000,
        expenses: 100,
        refunds: 30,
        invested: 0,
        savings: 930,
      });
      expect(sankey.flows).toContainEqual({ from: 'in:refunds', to: 'total', flow: 30 });
      expect(sumFlows(sankey.flows, 'to')).toBe(1030);
      expect(sumFlows(sankey.flows, 'from')).toBe(1030);
    });

    it('mostra investimentos como saída e reduz a economia disponível', () => {
      const report = new GenerateReports().execute({
        transactions: [
          transaction(1000, 'Salário', '2024-01-02', 'CREDIT', 'salary'),
          transaction(-200, 'Mercado', '2024-01-03', 'DEBIT', 'groceries'),
          transaction(-300, 'Aporte Tesouro Direto', '2024-01-04', 'DEBIT', 'investments'),
        ],
      });
      const { sankey } = report.charts;

      expect(sankey.totals).toEqual({
        income: 1000,
        expenses: 200,
        refunds: 0,
        invested: 300,
        savings: 500,
      });
      expect(sankey.flows).toContainEqual({ from: 'total', to: 'out:investments', flow: 300 });
      expect(sankey.flows).toContainEqual({ from: 'total', to: 'out:savings', flow: 500 });
      expect(sumFlows(sankey.flows, 'to')).toBe(1000);
      expect(sumFlows(sankey.flows, 'from')).toBe(1000);
    });

    it('abre uma fonte de saldo anterior quando as despesas superam as receitas', () => {
      const report = new GenerateReports().execute({
        transactions: [
          transaction(1000, 'Salário', '2024-01-02', 'CREDIT', 'salary'),
          transaction(-1500, 'Aluguel', '2024-01-03', 'DEBIT', 'housing'),
        ],
      });
      const { sankey } = report.charts;

      expect(sankey.totals.savings).toBe(-500);
      expect(sankey.flows).toContainEqual({ from: 'in:deficit', to: 'total', flow: 500 });
      expect(sankey.flows.some((flow) => flow.to === 'out:savings')).toBe(false);
      expect(sumFlows(sankey.flows, 'to')).toBe(1500);
      expect(sumFlows(sankey.flows, 'from')).toBe(1500);
    });

    it('leva toda a receita para economia quando não há despesas', () => {
      const report = new GenerateReports().execute({
        transactions: [transaction(800, 'Salário', '2024-01-02', 'CREDIT', 'salary')],
      });

      expect(report.charts.sankey.flows).toEqual([
        { from: 'in:salary', to: 'total', flow: 800 },
        { from: 'total', to: 'out:savings', flow: 800 },
      ]);
    });

    it('mantém chaves distintas para "Outros" nos dois lados', () => {
      const report = new GenerateReports({ maxSankeyNodes: 1 }).execute({
        transactions: [
          transaction(100, 'Salário', '2024-01-02', 'CREDIT', 'salary'),
          transaction(50, 'Freela', '2024-01-03', 'CREDIT', 'freelance'),
          transaction(-30, 'Mercado', '2024-01-04', 'DEBIT', 'groceries'),
          transaction(-5, 'Farmácia', '2024-01-05', 'DEBIT', 'health'),
        ],
      });
      const { sankey } = report.charts;
      const keys = sankey.nodes.map((node) => node.key);

      expect(new Set(keys).size).toBe(keys.length);
      expect(keys).toContain('in:other');
      expect(keys).toContain('out:other');
    });
  });
});
