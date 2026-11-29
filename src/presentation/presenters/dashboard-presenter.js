import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger, formatPercent } from '../../core/utils/number.js';
import { Chart } from '../components/chart.js';

/**
 * Apresenta o resumo, o período e os três gráficos do painel.
 * Concentra a lógica de formatação e o estado do gráfico de distribuição,
 * deixando a view principal apenas como orquestradora.
 */
export class DashboardPresenter {
  #elements;
  #charts;
  #snackbar;
  #onAnnounce;
  #onChartAction;
  #dashboard = null;
  #distributionMode = 'expenses';
  #distributionSeries = null;

  /**
   * @param {{
   *   elements: {
   *     periodCaption: HTMLElement,
   *     totalIncome: HTMLElement,
   *     totalExpenses: HTMLElement,
   *     balance: HTMLElement,
   *     balanceCard: HTMLElement,
   *     incomeCount: HTMLElement,
   *     expenseCount: HTMLElement,
   *     balanceCount: HTMLElement,
   *     incomeDelta: HTMLElement,
   *     expenseDelta: HTMLElement,
   *     balanceDelta: HTMLElement,
   *     totalInvested: HTMLElement,
   *     investmentCount: HTMLElement,
   *     investmentDelta: HTMLElement,
   *     flowCanvas: HTMLCanvasElement,
   *     flowDescription: HTMLElement,
   *     flowEmpty: HTMLElement,
   *     distributionCanvas: HTMLCanvasElement,
   *     distributionDescription: HTMLElement,
   *     distributionEmpty: HTMLElement,
   *     distributionButtons: HTMLElement[],
   *     sankeyCanvas: HTMLCanvasElement,
   *     sankeyDescription: HTMLElement,
   *     sankeyEmpty: HTMLElement,
   *     balanceEvolutionCanvas: HTMLCanvasElement,
   *     balanceEvolutionDescription: HTMLElement,
   *     balanceEvolutionEmpty: HTMLElement,
   *     monthlyCanvas: HTMLCanvasElement,
   *     monthlyDescription: HTMLElement,
   *     monthlyEmpty: HTMLElement
   *   },
   *   chartBuilder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder,
   *   snackbar: import('../components/snackbar.js').Snackbar,
   *   onAnnounce?: (message: string) => void,
   *   onChartAction?: (action: { type: 'category'|'month', categoryId?: string, month?: string }) => void
   * }} options
   */
  constructor({ elements, chartBuilder, snackbar, onAnnounce, onChartAction }) {
    this.#elements = elements;
    this.#snackbar = snackbar;
    this.#onAnnounce = onAnnounce;
    this.#onChartAction = onChartAction;
    this.#charts = {
      flow: new Chart({
        builder: chartBuilder,
        canvas: elements.flowCanvas,
        descriptionElement: elements.flowDescription,
        emptyElement: elements.flowEmpty,
        kind: 'flow',
      }),
      distribution: new Chart({
        builder: chartBuilder,
        canvas: elements.distributionCanvas,
        descriptionElement: elements.distributionDescription,
        emptyElement: elements.distributionEmpty,
        kind: 'doughnut',
        onSelect: (index) => this.#handleDistributionChartSelect(index),
      }),
      sankey: new Chart({
        builder: chartBuilder,
        canvas: elements.sankeyCanvas,
        descriptionElement: elements.sankeyDescription,
        emptyElement: elements.sankeyEmpty,
        kind: 'sankey',
      }),
      balanceEvolution: new Chart({
        builder: chartBuilder,
        canvas: elements.balanceEvolutionCanvas,
        descriptionElement: elements.balanceEvolutionDescription,
        emptyElement: elements.balanceEvolutionEmpty,
        kind: 'balance',
      }),
      monthly: new Chart({
        builder: chartBuilder,
        canvas: elements.monthlyCanvas,
        descriptionElement: elements.monthlyDescription,
        emptyElement: elements.monthlyEmpty,
        kind: 'monthly',
        onSelect: (index) => this.#handleMonthlyChartSelect(index),
      }),
    };

    for (const button of elements.distributionButtons) {
      button.addEventListener('click', this.#handleDistributionClick);
    }

    this.#syncDistributionButtons();
  }

  /**
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   * @returns {Promise<void>}
   */
  async render(dashboard) {
    this.#dashboard = dashboard;
    this.#elements.periodCaption.textContent = this.#buildPeriodCaption(dashboard);
    this.#renderSummary(dashboard);
    this.#syncDistributionButtons();

    await this.#renderCharts(dashboard);
  }

  /**
   * Reaplica o tema aos gráficos sem recalcular o painel.
   * @returns {Promise<void>}
   */
  async refreshCharts() {
    if (!this.#dashboard) {
      return;
    }

    await this.#renderCharts(this.#dashboard);
  }

  reset() {
    this.#dashboard = null;
    this.#distributionMode = 'expenses';
    this.#distributionSeries = null;
    this.#syncDistributionButtons();

    for (const chart of Object.values(this.#charts)) {
      chart.destroy();
    }
  }

  #buildPeriodCaption(dashboard) {
    const range =
      dashboard.period.from === dashboard.period.to
        ? formatDate(dashboard.period.from)
        : `${formatDate(dashboard.period.from)} a ${formatDate(dashboard.period.to)}`;

    return dashboard.previousSummary && dashboard.previousSummary.transactionCount > 0
      ? `${range} · comparado ao período anterior`
      : range;
  }

  /**
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   */
  #renderSummary(dashboard) {
    const { summary, currency } = dashboard;

    this.#elements.totalIncome.textContent = formatCurrency(summary.totalIncome, currency);
    this.#elements.totalExpenses.textContent = formatCurrency(summary.netExpenses, currency);
    this.#elements.balance.textContent = formatCurrency(summary.balance, currency);
    this.#elements.incomeCount.textContent = `${formatInteger(summary.incomeCount)} ${
      summary.incomeCount === 1 ? 'entrada' : 'entradas'
    }`;
    this.#elements.expenseCount.textContent = `${formatInteger(summary.expenseCount)} ${
      summary.expenseCount === 1 ? 'saída' : 'saídas'
    }${
      summary.totalRefunds > 0
        ? ` · ${formatCurrency(summary.totalRefunds, currency)} estornados`
        : ''
    }`;
    this.#elements.balanceCount.textContent = `${formatInteger(summary.transactionCount)} ${
      summary.transactionCount === 1 ? 'transação' : 'transações'
    }`;

    const netInvested = Number.isFinite(summary.netInvested) ? summary.netInvested : 0;
    const investmentCount = Number.isInteger(summary.investmentCount) ? summary.investmentCount : 0;

    if (netInvested !== 0) {
      this.#elements.balanceCount.textContent += ' · antes de investimentos';
    }

    this.#elements.totalInvested.textContent = formatCurrency(netInvested, currency);
    this.#elements.investmentCount.textContent = `${formatInteger(investmentCount)} ${
      investmentCount === 1 ? 'movimento' : 'movimentos'
    }`;
    this.#elements.balanceCard.title = netInvested !== 0 ? 'Saldo antes de investimentos' : '';

    const balanceState =
      summary.balance > 0 ? 'is-positive' : summary.balance < 0 ? 'is-negative' : 'is-neutral';
    this.#elements.balanceCard.classList.remove('is-positive', 'is-negative', 'is-neutral');
    this.#elements.balanceCard.classList.add(balanceState);

    this.#renderDelta(this.#elements.incomeDelta, summary.totalIncome, dashboard, {
      currency,
      invert: false,
    });
    this.#renderDelta(this.#elements.expenseDelta, summary.netExpenses, dashboard, {
      currency,
      invert: true,
    });
    this.#renderDelta(this.#elements.balanceDelta, summary.balance, dashboard, {
      currency,
      invert: false,
      absolute: true,
    });
    this.#renderDelta(this.#elements.investmentDelta, netInvested, dashboard, {
      currency,
      invert: false,
      absolute: true,
    });
  }

  /**
   * @param {HTMLElement} element
   * @param {number} current
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   * @param {{ currency: string, invert: boolean, absolute?: boolean }} options
   */
  #renderDelta(element, current, dashboard, { currency, invert, absolute = false }) {
    element.classList.remove('is-positive', 'is-negative', 'is-neutral');

    if (!dashboard.previousSummary) {
      element.textContent = 'Sem comparação';
      element.classList.add('is-neutral');
      element.removeAttribute('title');
      return;
    }

    const previous =
      element === this.#elements.balanceDelta
        ? dashboard.previousSummary.balance
        : element === this.#elements.incomeDelta
          ? dashboard.previousSummary.totalIncome
          : element === this.#elements.investmentDelta
            ? Number.isFinite(dashboard.previousSummary.netInvested)
              ? dashboard.previousSummary.netInvested
              : 0
            : dashboard.previousSummary.netExpenses;

    if (previous === 0) {
      element.textContent = current === 0 ? 'Sem movimento' : 'Sem base anterior';
      element.classList.add('is-neutral');
      element.title = `Período anterior: ${formatCurrency(previous, currency)}`;
      return;
    }

    const difference = current - previous;
    const tone =
      difference === 0
        ? 'is-neutral'
        : difference > 0
          ? invert
            ? 'is-negative'
            : 'is-positive'
          : invert
            ? 'is-positive'
            : 'is-negative';
    element.classList.add(tone);
    element.title = `Período anterior: ${formatCurrency(previous, currency)}`;

    if (absolute) {
      element.textContent = `${
        difference > 0 ? '+' : ''
      }${formatCurrency(difference, currency)} vs anterior`;
      return;
    }

    const percentage = Math.abs(difference / previous);
    element.textContent = `${difference > 0 ? '↑' : difference < 0 ? '↓' : '→'} ${formatPercent(
      percentage,
    )} vs anterior`;
  }

  /**
   * @param {ReturnType<import('../../application/usecases/build-dashboard.js').BuildDashboard['execute']>} dashboard
   */
  async #renderCharts(dashboard) {
    this.#charts.flow.setCurrency(dashboard.currency);
    this.#charts.distribution.setCurrency(dashboard.currency);
    this.#charts.sankey.setCurrency(dashboard.currency);
    this.#charts.balanceEvolution.setCurrency(dashboard.currency);
    this.#charts.monthly.setCurrency(dashboard.currency);

    const outcomes = await Promise.allSettled([
      this.#renderFlowChart(dashboard),
      this.#renderDistributionChart(dashboard),
      this.#renderSankeyChart(dashboard),
      this.#renderBalanceEvolutionChart(dashboard),
      this.#renderMonthlyChart(dashboard),
    ]);

    if (outcomes.some((outcome) => outcome.status === 'rejected')) {
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') {
          console.error('Falha ao renderizar gráfico.', outcome.reason);
        }
      }

      this.#snackbar.show('Alguns gráficos não puderam ser exibidos.', {
        duration: 6000,
      });
    }
  }

  #renderFlowChart(dashboard) {
    const flow = dashboard.reports.charts.flowByDay;

    return this.#charts.flow.render({
      labels: flow.labels,
      datasets: [
        { label: 'Receitas', values: flow.incomes, counts: flow.incomeCounts },
        { label: 'Despesas', values: flow.expenses, counts: flow.expenseCounts },
      ],
    });
  }

  #renderDistributionChart(dashboard) {
    const isIncome = this.#distributionMode === 'income';
    const series = isIncome
      ? dashboard.reports.charts.incomeByCategory
      : dashboard.reports.charts.expensesByCategory;

    this.#distributionSeries = series;
    this.#charts.distribution.setEmptyMessage(
      isIncome
        ? 'Nenhuma receita encontrada no período.'
        : 'Nenhuma despesa encontrada no período.',
    );

    return this.#charts.distribution.render({
      ...series,
      label: isIncome ? 'Receitas' : 'Despesas',
    });
  }

  #renderSankeyChart(dashboard) {
    const sankey = dashboard.reports.charts.sankey;

    this.#charts.sankey.setEmptyMessage('Nenhuma entrada ou despesa encontrada no período.');

    return this.#charts.sankey.render(sankey);
  }

  #renderBalanceEvolutionChart(dashboard) {
    const series = dashboard.balanceEvolution;

    this.#charts.balanceEvolution.setEmptyMessage('Sem saldo ou movimentação para exibir.');

    return this.#charts.balanceEvolution.render(
      series ?? { labels: [], balances: [], granularity: 'day' },
    );
  }

  #renderMonthlyChart(dashboard) {
    const monthly = dashboard.reports.charts.monthlyFlow;

    this.#charts.monthly.setEmptyMessage('Sem histórico mensal suficiente.');

    return this.#charts.monthly.render(monthly);
  }

  #handleDistributionChartSelect(index) {
    const categoryId = this.#distributionSeries?.ids?.[index];

    if (categoryId && categoryId !== 'other') {
      this.#onChartAction?.({ type: 'category', categoryId });
    }
  }

  #handleMonthlyChartSelect(index) {
    const month = this.#dashboard?.reports?.charts?.monthlyFlow?.labels?.[index];

    if (month) {
      this.#onChartAction?.({ type: 'month', month });
    }
  }

  #handleDistributionClick = async (event) => {
    const mode = event.currentTarget.dataset.distribution;

    if ((mode !== 'income' && mode !== 'expenses') || mode === this.#distributionMode) {
      return;
    }

    this.#distributionMode = mode;
    this.#syncDistributionButtons();

    if (!this.#dashboard) {
      return;
    }

    try {
      await this.#renderDistributionChart(this.#dashboard);
      this.#onAnnounce?.(`Distribuição de ${mode === 'income' ? 'receitas' : 'despesas'} exibida.`);
    } catch (error) {
      console.error(error);
      this.#snackbar.show('Não foi possível atualizar o gráfico de distribuição.');
    }
  };

  #syncDistributionButtons() {
    for (const button of this.#elements.distributionButtons) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.distribution === this.#distributionMode),
      );
    }
  }

  destroy() {
    this.reset();

    for (const button of this.#elements.distributionButtons) {
      button.removeEventListener('click', this.#handleDistributionClick);
    }
  }
}
