import {
  formatCompactCurrency,
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../core/utils/number.js';
import { formatDate, formatDayMonth, formatMonth } from '../../core/utils/date.js';
import { hexToRgba } from '../../core/utils/color.js';
import { DEFAULT_CHART_THEME } from './chart-palette.js';

/**
 * Abstrai o Chart.js e o carrega somente quando o primeiro gráfico é
 * renderizado. A apresentação nunca importa Chart.js diretamente.
 */
export class ChartBuilder {
  /** @type {Promise<typeof import('chart.js/auto')>|null} */
  #chartModulePromise = null;

  /** @type {Promise<typeof import('chart.js/auto').Chart>|null} */
  #sankeyModulePromise = null;

  /** @type {Map<HTMLCanvasElement, import('chart.js').Chart>} */
  #charts = new Map();

  /** @type {typeof DEFAULT_CHART_THEME} */
  #theme = DEFAULT_CHART_THEME;

  #locale;

  /**
   * @param {{
   *   theme?: Partial<typeof DEFAULT_CHART_THEME>,
   *   locale?: string
   * }} [options]
   */
  constructor({ theme = DEFAULT_CHART_THEME, locale = 'pt-BR' } = {}) {
    this.#locale = locale;
    this.setTheme(theme);
  }

  /**
   * @param {Partial<typeof DEFAULT_CHART_THEME>} theme
   */
  setTheme(theme) {
    this.#theme = {
      ...DEFAULT_CHART_THEME,
      ...theme,
      palette:
        Array.isArray(theme.palette) && theme.palette.length > 0
          ? [...theme.palette]
          : [...DEFAULT_CHART_THEME.palette],
    };
  }

  /**
   * @returns {Promise<typeof import('chart.js/auto').Chart>}
   */
  async #loadChart() {
    if (!this.#chartModulePromise) {
      this.#chartModulePromise = import('chart.js/auto').catch((error) => {
        this.#chartModulePromise = null;
        throw error;
      });
    }

    const module = await this.#chartModulePromise;
    const Chart = module.Chart ?? module.default?.Chart;

    if (!Chart) {
      throw new Error('Não foi possível carregar o Chart.js.');
    }

    this.#applyDefaults(Chart);

    return Chart;
  }

  /**
   * Carrega o plugin de Sankey apenas quando o primeiro fluxo é exibido.
   * @returns {Promise<typeof import('chart.js/auto').Chart>}
   */
  async #loadSankey() {
    if (!this.#sankeyModulePromise) {
      this.#sankeyModulePromise = Promise.all([this.#loadChart(), import('chartjs-chart-sankey')])
        .then(([Chart, module]) => {
          Chart.register(module.SankeyController, module.Flow, module.NodeElement);

          return Chart;
        })
        .catch((error) => {
          this.#sankeyModulePromise = null;
          throw error;
        });
    }

    return this.#sankeyModulePromise;
  }

  /**
   * @param {typeof import('chart.js/auto').Chart} Chart
   */
  #applyDefaults(Chart) {
    Chart.defaults.font.family = this.#theme.fontFamily;
    Chart.defaults.font.size = 12;
    Chart.defaults.color = this.#theme.text;
    Chart.defaults.borderColor = hexToRgba(this.#theme.grid, 0.28);
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   labels: string[],
   *   datasets: Array<{
   *     label: string,
   *     values: number[],
   *     counts?: number[]
   *   }>,
   *   currency: string
   * }} input
   * @returns {Promise<import('chart.js').Chart>}
   */
  async renderFlowBar(canvas, { labels, datasets, currency }) {
    const Chart = await this.#loadChart();

    this.destroy(canvas);

    const colors = [this.#theme.income, this.#theme.expense];

    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: datasets.map((dataset, index) => ({
          label: dataset.label,
          data: dataset.values,
          counts: dataset.counts ?? [],
          backgroundColor: colors[index] ?? this.#theme.palette[index],
          hoverBackgroundColor: colors[index] ?? this.#theme.palette[index],
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 30,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReducedMotion() ? false : { duration: 350 },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: this.#theme.text,
              maxRotation: 0,
              autoSkipPadding: 12,
              callback: (_value, index) => formatDayMonth(labels[index], this.#locale),
            },
          },
          y: {
            beginAtZero: true,
            grid: { color: hexToRgba(this.#theme.grid, 0.28) },
            border: { display: false },
            ticks: {
              color: this.#theme.text,
              callback: (value) => formatCompactCurrency(Number(value), currency, this.#locale),
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              padding: 16,
              color: this.#theme.text,
              font: { family: this.#theme.fontFamily, size: 12 },
            },
          },
          tooltip: {
            ...this.#tooltipTheme(),
            displayColors: true,
            callbacks: {
              title: (items) => formatDate(labels[items[0]?.dataIndex], this.#locale),
              label: (context) =>
                `${context.dataset.label}: ${formatCurrency(
                  context.parsed.y,
                  currency,
                  this.#locale,
                )}`,
              afterLabel: (context) => {
                const count = context.dataset.counts?.[context.dataIndex];

                if (!Number.isFinite(count)) {
                  return '';
                }

                return `${formatInteger(count, this.#locale)} ${
                  count === 1 ? 'lançamento' : 'lançamentos'
                }`;
              },
            },
          },
        },
      },
    });

    this.#charts.set(canvas, chart);

    return chart;
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   labels: string[],
   *   values: number[],
   *   counts?: number[],
   *   label: string,
   *   currency: string
   * }} input
   * @returns {Promise<import('chart.js').Chart>}
   */
  async renderDoughnut(canvas, { labels, values, counts = [], label, currency, onClick = null }) {
    const Chart = await this.#loadChart();

    this.destroy(canvas);

    const chart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            label,
            data: values,
            backgroundColor: labels.map(
              (_label, index) => this.#theme.palette[index % this.#theme.palette.length],
            ),
            borderColor: this.#theme.surface,
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        animation: prefersReducedMotion() ? false : { duration: 350 },
        onClick: (_event, elements) => {
          if (onClick && elements.length > 0) {
            onClick(elements[0].index);
          }
        },
        onHover: (event, elements) => {
          if (event.native?.target) {
            event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
          }
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              padding: 16,
              color: this.#theme.text,
              font: { family: this.#theme.fontFamily, size: 11 },
            },
          },
          tooltip: {
            ...this.#tooltipTheme(),
            callbacks: {
              title: (items) => labels[items[0]?.dataIndex] ?? '',
              label: (context) =>
                `${label}: ${formatCurrency(context.parsed, currency, this.#locale)}`,
              afterLabel: (context) => {
                const count = counts[context.dataIndex];

                if (!Number.isFinite(count)) {
                  return '';
                }

                return `${formatInteger(count, this.#locale)} ${
                  count === 1 ? 'lançamento' : 'lançamentos'
                }`;
              },
            },
          },
        },
      },
    });

    this.#charts.set(canvas, chart);

    return chart;
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   nodes: Array<{
   *     key: string,
   *     label: string,
   *     column: 0|1|2,
   *     kind: 'income'|'refund'|'investment'|'deficit'|'total'|'expense'|'savings'
   *   }>,
   *   flows: Array<{ from: string, to: string, flow: number }>,
   *   currency: string
   * }} input
   * @returns {Promise<import('chart.js').Chart>}
   */
  async renderSankey(canvas, { nodes, flows, currency }) {
    const Chart = await this.#loadSankey();

    this.destroy(canvas);

    const labels = Object.fromEntries(nodes.map((node) => [node.key, node.label]));
    const column = Object.fromEntries(nodes.map((node) => [node.key, node.column]));
    const colors = Object.fromEntries(
      nodes.map((node) => [node.key, this.#sankeyColor(node.kind)]),
    );
    const compact = canvas.clientWidth > 0 && canvas.clientWidth < 520;
    const inflow = flows
      .filter((flow) => flow.to === 'total')
      .reduce((accumulator, flow) => accumulator + flow.flow, 0);
    const resolveFlowColor = (context, alpha) => {
      const { from, to } = context.raw;
      const color = colors[from === 'total' ? to : from] ?? this.#theme.text;

      return hexToRgba(color, alpha);
    };

    const chart = new Chart(canvas, {
      type: 'sankey',
      data: {
        datasets: [
          {
            data: flows,
            labels,
            column,
            colorFrom: (context) => colors[context.raw.from] ?? this.#theme.income,
            colorTo: (context) => colors[context.raw.to] ?? this.#theme.expense,
            flowColor: (context) => resolveFlowColor(context, 0.55),
            hoverFlowColor: (context) => resolveFlowColor(context, 0.75),
            nodeWidth: compact ? 10 : 14,
            nodePadding: compact ? 8 : 12,
            nodeMinSize: 2,
            nodeAlign: 'start',
            size: 'max',
            nodeLabels: {
              color: this.#theme.text,
              padding: compact ? 1 : 2,
              font: { family: this.#theme.fontFamily, size: compact ? 10 : 11 },
            },
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReducedMotion() ? false : { duration: 350 },
        layout: { padding: compact ? 4 : 8 },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...this.#tooltipTheme(),
            displayColors: false,
            callbacks: {
              title: (items) => {
                const raw = items[0]?.raw;

                if (!raw) {
                  return '';
                }

                return `${labels[raw.from] ?? raw.from} → ${labels[raw.to] ?? raw.to}`;
              },
              label: (context) => formatCurrency(context.raw.flow, currency, this.#locale),
              afterLabel: (context) =>
                inflow > 0
                  ? `${formatPercent(context.raw.flow / inflow, 1, this.#locale)} do total`
                  : '',
            },
          },
        },
      },
    });

    this.#charts.set(canvas, chart);

    return chart;
  }

  /**
   * @param {'income'|'refund'|'investment'|'deficit'|'total'|'expense'|'savings'} kind
   * @returns {string}
   */
  #sankeyColor(kind) {
    switch (kind) {
      case 'income':
        return this.#theme.income;
      case 'refund':
        return this.#theme.palette[6] ?? this.#theme.text;
      case 'investment':
        return this.#theme.palette[5] ?? this.#theme.palette[6] ?? this.#theme.text;
      case 'deficit':
        return this.#theme.palette[2] ?? this.#theme.text;
      case 'expense':
        return this.#theme.expense;
      case 'savings':
        return this.#theme.palette[5] ?? this.#theme.income;
      default:
        return this.#theme.text;
    }
  }

  /**
   * Evolução mensal com barras de receita/despesa e linha de saldo.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   labels: string[],
   *   incomes: number[],
   *   expenses: number[],
   *   balances: number[],
   *   currency: string
   * }} input
   * @returns {Promise<import('chart.js').Chart>}
   */
  async renderMonthlyFlow(
    canvas,
    { labels, incomes, expenses, balances, currency, onClick = null },
  ) {
    const Chart = await this.#loadChart();

    this.destroy(canvas);

    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar',
            label: 'Receitas',
            data: incomes,
            backgroundColor: this.#theme.income,
            hoverBackgroundColor: this.#theme.income,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 24,
          },
          {
            type: 'bar',
            label: 'Despesas',
            data: expenses,
            backgroundColor: this.#theme.expense,
            hoverBackgroundColor: this.#theme.expense,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 24,
          },
          {
            type: 'line',
            label: 'Saldo',
            data: balances,
            borderColor: this.#theme.palette[5] ?? this.#theme.text,
            backgroundColor: hexToRgba(this.#theme.palette[5] ?? this.#theme.text, 0.12),
            borderWidth: 2,
            pointRadius: 3,
            pointHoverRadius: 4,
            tension: 0.3,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReducedMotion() ? false : { duration: 350 },
        interaction: { mode: 'index', intersect: false },
        onClick: (_event, elements) => {
          if (onClick && elements.length > 0) {
            onClick(elements[0].index);
          }
        },
        onHover: (event, elements) => {
          if (event.native?.target) {
            event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: this.#theme.text,
              maxRotation: 0,
              autoSkipPadding: 12,
              callback: (_value, index) => formatMonth(labels[index], this.#locale),
            },
          },
          y: {
            grid: { color: hexToRgba(this.#theme.grid, 0.28) },
            border: { display: false },
            ticks: {
              color: this.#theme.text,
              callback: (value) => formatCompactCurrency(Number(value), currency, this.#locale),
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              padding: 16,
              color: this.#theme.text,
              font: { family: this.#theme.fontFamily, size: 12 },
            },
          },
          tooltip: {
            ...this.#tooltipTheme(),
            displayColors: true,
            callbacks: {
              title: (items) => formatMonth(labels[items[0]?.dataIndex], this.#locale),
              label: (context) =>
                `${context.dataset.label}: ${formatCurrency(
                  context.parsed.y,
                  currency,
                  this.#locale,
                )}`,
            },
          },
        },
      },
    });

    this.#charts.set(canvas, chart);

    return chart;
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   labels: string[],
   *   balances: number[],
   *   granularity: 'day'|'month',
   *   currency: string
   * }} input
   * @returns {Promise<import('chart.js').Chart>}
   */
  async renderBalanceEvolution(canvas, { labels, balances, granularity, currency }) {
    const Chart = await this.#loadChart();

    this.destroy(canvas);

    const color = this.#theme.palette[5] ?? this.#theme.income;
    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Saldo',
            data: balances,
            borderColor: color,
            backgroundColor: hexToRgba(color, 0.12),
            borderWidth: 2,
            pointRadius: labels.length > 60 ? 0 : 2,
            pointHoverRadius: 4,
            tension: 0.25,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReducedMotion() ? false : { duration: 350 },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: this.#theme.text,
              maxRotation: 0,
              autoSkipPadding: 12,
              callback: (_value, index) =>
                granularity === 'month'
                  ? formatMonth(labels[index], this.#locale)
                  : formatDayMonth(labels[index], this.#locale),
            },
          },
          y: {
            grid: { color: hexToRgba(this.#theme.grid, 0.28) },
            border: { display: false },
            ticks: {
              color: this.#theme.text,
              callback: (value) => formatCompactCurrency(Number(value), currency, this.#locale),
            },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...this.#tooltipTheme(),
            displayColors: false,
            callbacks: {
              title: (items) => formatDate(labels[items[0]?.dataIndex], this.#locale),
              label: (context) =>
                `Saldo: ${formatCurrency(context.parsed.y, currency, this.#locale)}`,
            },
          },
        },
      },
    });

    this.#charts.set(canvas, chart);

    return chart;
  }

  #tooltipTheme() {
    return {
      backgroundColor: this.#theme.tooltipBackground,
      titleColor: this.#theme.tooltipText,
      bodyColor: this.#theme.tooltipText,
      footerColor: this.#theme.tooltipText,
      padding: 12,
      cornerRadius: 8,
      titleFont: { family: this.#theme.fontFamily, size: 12, weight: '500' },
      bodyFont: { family: this.#theme.fontFamily, size: 12 },
    };
  }

  /**
   * @param {HTMLCanvasElement} canvas
   */
  destroy(canvas) {
    const chart = this.#charts.get(canvas);

    if (chart) {
      chart.destroy();
      this.#charts.delete(canvas);
    }
  }

  destroyAll() {
    for (const chart of this.#charts.values()) {
      chart.destroy();
    }

    this.#charts.clear();
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
