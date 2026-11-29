import { formatCompactCurrency, formatCurrency, formatInteger } from '../../core/utils/number.js';
import { formatDate, formatDayMonth } from '../../core/utils/date.js';
import { hexToRgba } from '../../core/utils/color.js';
import { DEFAULT_CHART_THEME } from './chart-palette.js';

/**
 * Abstrai o Chart.js e o carrega somente quando o primeiro gráfico é
 * renderizado. A apresentação nunca importa Chart.js diretamente.
 */
export class ChartBuilder {
  /** @type {Promise<typeof import('chart.js/auto')>|null} */
  #chartModulePromise = null;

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
  async renderDoughnut(canvas, { labels, values, counts = [], label, currency }) {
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
