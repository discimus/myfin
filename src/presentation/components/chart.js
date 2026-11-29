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

  /**
   * @param {{
   *   builder: import('../../infrastructure/charting/chart-builder.js').ChartBuilder,
   *   canvas: HTMLCanvasElement,
   *   descriptionElement: HTMLElement|null,
   *   emptyElement: HTMLElement|null,
   *   kind: 'flow'|'doughnut',
   *   currency?: string
   * }} options
   */
  constructor({
    builder,
    canvas,
    descriptionElement = null,
    emptyElement = null,
    kind,
    currency = 'BRL',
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
   *   labels: string[],
   *   datasets?: Array<{ label: string, values: number[], counts?: number[] }>,
   *   values?: number[],
   *   counts?: number[],
   *   label?: string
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

    if (this.#kind === 'doughnut') {
      await this.#builder.renderDoughnut(this.#canvas, {
        labels: series.labels,
        values: series.values ?? [],
        counts: series.counts,
        label: series.label ?? 'Total',
        currency: this.#currency,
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
   *   values?: number[]
   * }} series
   * @returns {boolean}
   */
  #hasData(series) {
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
   *   label?: string
   * }} series
   */
  #setAccessibleDescription(series) {
    let description;

    if (this.#kind === 'doughnut') {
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

  destroy() {
    this.#builder.destroy(this.#canvas);
  }
}
