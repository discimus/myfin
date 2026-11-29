import { formatCurrency } from '../../core/utils/number.js';

/**
 * Lista as maiores mudanças de despesa por categoria em relação ao período
 * anterior. Cada linha leva para as transações filtradas.
 */
export class ComparisonPanel {
  #section;
  #summary;
  #list;
  #onAction;

  /**
   * @param {{
   *   section: HTMLElement,
   *   summary: HTMLElement,
   *   list: HTMLElement,
   *   onAction: (categoryId: string) => void
   * }} options
   */
  constructor({ section, summary, list, onAction }) {
    this.#section = section;
    this.#summary = summary;
    this.#list = list;
    this.#onAction = onAction;
    this.#list.addEventListener('click', this.#handleClick);
  }

  /**
   * @param {{
   *   comparison: {
   *     hasPrevious: boolean,
   *     currency: string,
   *     totals: {
   *       currentExpenses: number,
   *       previousExpenses: number,
   *       expenseDelta: number
   *     },
   *     changes: Array<{
   *       categoryId: string,
   *       label: string,
   *       current: number,
   *       previous: number,
   *       delta: number
   *     }>
   *   }
   * }} input
   */
  setData({ comparison }) {
    this.#section.hidden = !comparison?.hasPrevious;

    if (!comparison?.hasPrevious) {
      this.#list.replaceChildren();
      return;
    }

    const { totals, currency, changes } = comparison;
    const direction =
      totals.expenseDelta > 0
        ? 'aumentaram'
        : totals.expenseDelta < 0
          ? 'caíram'
          : 'ficaram iguais';
    const delta =
      totals.expenseDelta === 0
        ? ''
        : ` ${formatCurrency(Math.abs(totals.expenseDelta), currency)}`;

    this.#summary.textContent = `As despesas ${direction}${delta} em relação ao período anterior: ${formatCurrency(
      totals.currentExpenses,
      currency,
    )} contra ${formatCurrency(totals.previousExpenses, currency)}.`;

    if (changes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'panel-empty';
      empty.textContent = 'Sem mudanças relevantes por categoria no período.';
      this.#list.replaceChildren(empty);
      return;
    }

    this.#list.replaceChildren(...changes.map((change) => this.#createItem(change, currency)));
  }

  /**
   * @param {{
   *   categoryId: string,
   *   label: string,
   *   current: number,
   *   previous: number,
   *   delta: number
   * }} change
   * @param {string} currency
   * @returns {HTMLButtonElement}
   */
  #createItem(change, currency) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'comparison-item';
    button.dataset.categoryId = change.categoryId;
    button.setAttribute(
      'aria-label',
      `${change.label}: ${formatCurrency(change.current, currency)} agora, contra ${formatCurrency(
        change.previous,
        currency,
      )} no período anterior. Abrir transações da categoria.`,
    );

    const label = document.createElement('span');
    label.className = 'comparison-item__label';
    label.textContent = change.label;

    const values = document.createElement('span');
    values.className = 'comparison-item__values';
    values.textContent = `Agora ${formatCurrency(change.current, currency)} · Antes ${formatCurrency(
      change.previous,
      currency,
    )}`;

    const delta = document.createElement('span');
    delta.className = `comparison-item__delta ${change.delta > 0 ? 'is-negative' : 'is-positive'}`;
    delta.textContent = `${change.delta > 0 ? '+' : '−'}${formatCurrency(
      Math.abs(change.delta),
      currency,
    )}`;

    button.append(label, values, delta);
    return button;
  }

  #handleClick = (event) => {
    const button = event.target.closest('[data-category-id]');

    if (button) {
      this.#onAction(button.dataset.categoryId);
    }
  };

  destroy() {
    this.#list.removeEventListener('click', this.#handleClick);
  }
}
