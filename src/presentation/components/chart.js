import { formatCurrency } from '../../core/utils/number.js';

/**
 * Componente que conecta uma série de relatório a um canvas, cuidando de
 * estado vazio, descrição acessível e limpeza do Chart.js.
 */
export class Chart {
  #builder;
  #canvas;
  #descriptionElement;
  #emptyElement;
  #kind;
  #currency;
  #onSelect;

  /**
   * @param {{
   *   builder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder,
   *   canvas: HTMLCanvasElement,
   *   descriptionElement: HTMLElement|null,
   *   emptyElement: HTMLElement|null,
   *   kind: 'flow'|'doughnut'|'sankey'|'monthly'|'balance',
   *   currency?: string,
   *   onSelect?: (index: number) => void
   * }} options
   */
  constructor({
    builder,
    canvas,
    descriptionElement = null,
    emptyElement = null,
    kind,
    currency = 'BRL',
    onSelect = null,
  }) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('O canvas do gráfico é obrigatório.');
    }

    this.#builder = builder;
    this.#canvas = canvas;
    this.#descriptionElement = descriptionElement;
    this.#emptyElement = emptyElement;
    this.#kind = kind;
    this.#currency = currency;
    this.#onSelect = onSelect;
  }

  /**
   * @param {string} currency
   */
  setCurrency(currency) {
    this.#currency = currency;
  }

  /**
   * @param {string} message
   */
  setEmptyMessage(message) {
    if (this.#emptyElement) {
      this.#emptyElement.textContent = message;
    }
  }

  /**
   * @param {{
   *   labels?: string[],
   *   datasets?: Array<{ label: string, values: number[], counts?: number[] }>,
   *   values?: number[],
   *   counts?: number[],
   *   label?: string,
   *   nodes?: Array<{ key: string, label: string, column: 0|1|2, kind: string }>,
   *   flows?: Array<{ from: string, to: string, flow: number }>,
   *   incomes?: number[],
   *   expenses?: number[],
   *   balances?: number[],
   *   granularity?: 'day'|'month'
   * }} series
   */
  async render(series) {
    const hasData = this.#hasData(series);

    this.#setAccessibleDescription(series);

    if (!hasData) {
      this.#builder.destroy(this.#canvas);
      this.#canvas.hidden = true;

      if (this.#emptyElement) {
        this.#emptyElement.hidden = false;
      }

      return;
    }

    this.#canvas.hidden = false;

    if (this.#emptyElement) {
      this.#emptyElement.hidden = true;
    }

    if (this.#kind === 'sankey') {
      await this.#builder.renderSankey(this.#canvas, {
        nodes: series.nodes ?? [],
        flows: series.flows ?? [],
        currency: this.#currency,
      });

      return;
    }

    if (this.#kind === 'monthly') {
      await this.#builder.renderMonthlyFlow(this.#canvas, {
        labels: series.labels ?? [],
        incomes: series.incomes ?? [],
        expenses: series.expenses ?? [],
        balances: series.balances ?? [],
        currency: this.#currency,
        onClick: this.#onSelect ? (index) => this.#onSelect?.(index) : undefined,
      });

      return;
    }

    if (this.#kind === 'balance') {
      await this.#builder.renderBalanceEvolution(this.#canvas, {
        labels: series.labels ?? [],
        balances: series.balances ?? [],
        granularity: series.granularity ?? 'day',
        currency: this.#currency,
      });

      return;
    }

    if (this.#kind === 'doughnut') {
      await this.#builder.renderDoughnut(this.#canvas, {
        labels: series.labels,
        values: series.values ?? [],
        counts: series.counts,
        label: series.label ?? 'Total',
        currency: this.#currency,
        onClick: this.#onSelect ? (index) => this.#onSelect?.(index) : undefined,
      });

      return;
    }

    await this.#builder.renderFlowBar(this.#canvas, {
      labels: series.labels,
      datasets: series.datasets ?? [],
      currency: this.#currency,
    });
  }

  /**
   * @param {{
   *   datasets?: Array<{ values: number[] }>,
   *   values?: number[],
   *   flows?: Array<{ flow: number }>,
   *   incomes?: number[],
   *   expenses?: number[],
   *   balances?: number[],
   *   labels?: string[]
   * }} series
   * @returns {boolean}
   */
  #hasData(series) {
    if (this.#kind === 'sankey') {
      return Boolean(series.flows?.some((flow) => flow.flow > 0));
    }

    if (this.#kind === 'monthly') {
      return Boolean(
        series.incomes?.some((value) => value !== 0) ||
        series.expenses?.some((value) => value !== 0) ||
        series.balances?.some((value) => value !== 0),
      );
    }

    if (this.#kind === 'balance') {
      return Boolean(series.labels?.length);
    }

    if (this.#kind === 'doughnut') {
      return Boolean(series.values?.some((value) => value !== 0));
    }

    return Boolean(series.datasets?.some((dataset) => dataset.values.some((value) => value !== 0)));
  }

  /**
   * @param {{
   *   labels: string[],
   *   datasets?: Array<{ values: number[] }>,
   *   values?: number[],
   *   label?: string,
   *   nodes?: Array<{ key: string, label: string, kind: string }>,
   *   flows?: Array<{ from: string, to: string, flow: number }>,
   *   incomes?: number[],
   *   expenses?: number[],
   *   balances?: number[],
   *   granularity?: 'day'|'month'
   * }} series
   */
  #setAccessibleDescription(series) {
    let description;

    if (this.#kind === 'monthly') {
      description = this.#monthlyDescription(series);
    } else if (this.#kind === 'balance') {
      description = this.#balanceDescription(series);
    } else if (this.#kind === 'sankey') {
      description = this.#sankeyDescription(series);
    } else if (this.#kind === 'doughnut') {
      const total = (series.values ?? []).reduce((accumulator, value) => accumulator + value, 0);
      const count = series.values?.length ?? 0;

      description =
        count === 0
          ? 'Sem dados para exibir.'
          : `${count} ${count === 1 ? 'categoria' : 'categorias'}. Total de ${formatCurrency(
              total,
              this.#currency,
            )}.`;
    } else {
      const periods = series.labels.length;
      const income = (series.datasets?.[0]?.values ?? []).reduce(
        (accumulator, value) => accumulator + value,
        0,
      );
      const expenses = (series.datasets?.[1]?.values ?? []).reduce(
        (accumulator, value) => accumulator + value,
        0,
      );

      description =
        periods === 0
          ? 'Sem dados para exibir.'
          : `${periods} ${periods === 1 ? 'período' : 'períodos'}. Receitas de ${formatCurrency(
              income,
              this.#currency,
            )} e despesas de ${formatCurrency(expenses, this.#currency)}.`;
    }

    if (this.#descriptionElement) {
      this.#descriptionElement.textContent = description;
    }
  }

  /**
   * Resume a evolução mensal para leitores de tela.
   *
   * @param {{
   *   labels?: string[],
   *   incomes?: number[],
   *   expenses?: number[],
   *   balances?: number[]
   * }} series
   * @returns {string}
   */
  #monthlyDescription(series) {
    const labels = series.labels ?? [];

    if (labels.length === 0) {
      return 'Sem dados para exibir.';
    }

    const sum = (values) => values.reduce((accumulator, value) => accumulator + value, 0);
    const income = sum(series.incomes ?? []);
    const expenses = sum(series.expenses ?? []);
    const balance = sum(series.balances ?? []);

    return `Evolução de ${labels.length} ${labels.length === 1 ? 'mês' : 'meses'}. Receitas de ${formatCurrency(
      income,
      this.#currency,
    )}, despesas de ${formatCurrency(expenses, this.#currency)} e saldo de ${formatCurrency(
      balance,
      this.#currency,
    )}.`;
  }

  /**
   * @param {{
   *   labels?: string[],
   *   balances?: number[],
   *   granularity?: 'day'|'month'
   * }} series
   * @returns {string}
   */
  #balanceDescription(series) {
    const labels = series.labels ?? [];
    const balances = series.balances ?? [];

    if (labels.length === 0 || balances.length === 0) {
      return 'Sem dados para exibir.';
    }

    const first = balances[0];
    const last = balances[balances.length - 1];
    const minimum = Math.min(...balances);
    const maximum = Math.max(...balances);
    const unit = series.granularity === 'month' ? 'mês' : 'dia';

    return `Evolução do saldo em ${labels.length} ${
      unit === 'mês' ? 'meses' : 'dias'
    }. Saldo inicial de ${formatCurrency(first, this.#currency)}, final de ${formatCurrency(
      last,
      this.#currency,
    )}. Mínimo de ${formatCurrency(minimum, this.#currency)} e máximo de ${formatCurrency(
      maximum,
      this.#currency,
    )}.`;
  }

  /**
   * Resume o fluxo em texto para leitores de tela.
   *
   * @param {{
   *   nodes?: Array<{ key: string, kind: string }>,
   *   flows?: Array<{ from: string, to: string, flow: number }>
   * }} series
   * @returns {string}
   */
  #sankeyDescription(series) {
    const flows = series.flows ?? [];

    if (flows.length === 0) {
      return 'Sem dados para exibir.';
    }

    const inflow = flows
      .filter((flow) => flow.to === 'total')
      .reduce((accumulator, flow) => accumulator + flow.flow, 0);
    const refunds = flows.find((flow) => flow.from === 'in:refunds')?.flow ?? 0;
    const deficit = flows.find((flow) => flow.from === 'in:deficit')?.flow ?? 0;
    const expenseKeys = new Set(
      (series.nodes ?? []).filter((node) => node.kind === 'expense').map((node) => node.key),
    );
    const expenseFlows = flows.filter((flow) => expenseKeys.has(flow.to));
    const expenses = expenseFlows.reduce((accumulator, flow) => accumulator + flow.flow, 0);
    const savings = flows.find((flow) => flow.to === 'out:savings')?.flow ?? 0;
    const investments = flows.find((flow) => flow.to === 'out:investments')?.flow ?? 0;
    const redemptions = flows.find((flow) => flow.from === 'in:redemptions')?.flow ?? 0;

    const extras = [];

    if (refunds > 0) {
      extras.push(`${formatCurrency(refunds, this.#currency)} de estornos`);
    }

    if (deficit > 0) {
      extras.push(`${formatCurrency(deficit, this.#currency)} de saldo anterior`);
    }

    const parts = [
      `Entradas de ${formatCurrency(inflow, this.#currency)}${
        extras.length > 0 ? ` (${extras.join(' e ')})` : ''
      }`,
    ];

    if (expenseFlows.length > 0) {
      const count = expenseFlows.length;

      parts.push(
        `despesas de ${formatCurrency(expenses, this.#currency)} em ${count} ${
          count === 1 ? 'categoria' : 'categorias'
        }`,
      );
    }

    if (savings > 0) {
      parts.push(`economia de ${formatCurrency(savings, this.#currency)}`);
    }

    if (investments > 0) {
      parts.push(`investimentos de ${formatCurrency(investments, this.#currency)}`);
    }

    if (redemptions > 0) {
      parts.push(`resgates de ${formatCurrency(redemptions, this.#currency)}`);
    }

    return `${parts.join('; ')}.`;
  }

  destroy() {
    this.#builder.destroy(this.#canvas);
  }
}
