import { getCategoryLabel } from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger } from '../../core/utils/number.js';

const ICONS = {
  'expense-change': 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
  'top-category':
    'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99h-8.97z',
  recurring: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  'savings-rate': 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
  uncategorized:
    'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z',
  'daily-average':
    'M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11z',
  'largest-expense': 'M18 17H6v-2h12v2zm0-4H6v-2h12v2zm0-4H6V7h12v2z',
  'unusual-expenses': 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  'upcoming-recurring':
    'M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z',
};

/**
 * Lista de insights e recorrências. Também é usada, com limite menor,
 * no resumo da visão geral.
 */
export class InsightsPanel {
  #list;
  #recurringList;
  #empty;
  #onAction;
  #limit;

  /**
   * @param {{
   *   list: HTMLElement,
   *   recurringList?: HTMLElement|null,
   *   empty?: HTMLElement|null,
   *   onAction: (action: { type: string, categoryId?: string|null }) => void,
   *   limit?: number
   * }} options
   */
  constructor({ list, recurringList = null, empty = null, onAction, limit = Infinity }) {
    this.#list = list;
    this.#recurringList = recurringList;
    this.#empty = empty;
    this.#onAction = onAction;
    this.#limit = limit;
  }

  /**
   * @param {{
   *   insights: Array<{
   *     id: string,
   *     tone: string,
   *     title: string,
   *     message: string,
   *     action: { type: string, categoryId?: string|null }|null
   *   }>,
   *   recurring: Array<{
   *     merchant: string,
   *     categoryId: string|null,
   *     monthlyEstimate: number,
   *     averageAmount: number,
   *     occurrences: number,
   *     cadence: string,
   *     nextExpectedDate: string,
   *     confidence: string
   *   }>,
   *   currency: string
   * }} data
   */
  setData({ insights, recurring, currency }) {
    const fragment = document.createDocumentFragment();
    const visible = insights.slice(0, this.#limit);

    for (const insight of visible) {
      fragment.append(this.#createInsight(insight));
    }

    this.#list.replaceChildren(fragment);

    if (this.#empty) {
      this.#empty.hidden = visible.length > 0;
    }

    if (this.#recurringList) {
      this.#renderRecurring(recurring, currency);
    }
  }

  #createInsight(insight) {
    const card = document.createElement('article');
    card.className = `insight-card insight-card--${insight.tone}`;

    const icon = document.createElement('span');
    icon.className = 'insight-card__icon';
    icon.append(createIcon(ICONS[insight.id] ?? ICONS['top-category']));

    const content = document.createElement('div');
    content.className = 'insight-card__content';
    const title = document.createElement('h3');
    title.textContent = insight.title;
    const message = document.createElement('p');
    message.textContent = insight.message;
    content.append(title, message);

    if (insight.action) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'md-button md-button--text insight-card__action';
      action.textContent = 'Ver transações';
      action.addEventListener('click', () => this.#onAction(insight.action));
      content.append(action);
    }

    card.append(icon, content);

    return card;
  }

  #renderRecurring(recurring, currency) {
    const fragment = document.createDocumentFragment();

    if (recurring.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'panel-empty';
      empty.textContent =
        'Nenhuma despesa recorrente detectada. São necessárias pelo menos duas ocorrências com intervalo e valor semelhantes.';
      fragment.append(empty);
    } else {
      const visible = recurring.slice(0, 10);

      for (const item of visible) {
        const row = document.createElement('article');
        row.className = 'recurring-item';

        const main = document.createElement('div');
        main.className = 'recurring-item__main';
        const title = document.createElement('strong');
        title.textContent = item.merchant;
        const subtitle = document.createElement('span');
        subtitle.textContent = `${item.cadence} · ${getCategoryLabel(
          item.categoryId,
        )} · ${formatInteger(item.occurrences)} ocorrências · próxima em ${formatDate(
          item.nextExpectedDate,
        )}`;
        main.append(title, subtitle);

        const amount = document.createElement('div');
        amount.className = 'recurring-item__amount';
        const monthly = document.createElement('strong');
        monthly.textContent = `${formatCurrency(item.monthlyEstimate, currency)}/mês`;
        const average = document.createElement('span');
        average.textContent = `média ${formatCurrency(item.averageAmount, currency)} · confiança ${
          item.confidence === 'high' ? 'alta' : item.confidence === 'medium' ? 'média' : 'baixa'
        }`;
        amount.append(monthly, average);

        row.append(main, amount);
        fragment.append(row);
      }

      if (recurring.length > visible.length) {
        const note = document.createElement('p');
        note.className = 'section-heading__hint';
        note.textContent = `Mostrando as ${visible.length} maiores recorrências de ${recurring.length}.`;
        fragment.append(note);
      }
    }

    this.#recurringList.replaceChildren(fragment);
  }
}

/**
 * @param {string} path
 * @returns {SVGSVGElement}
 */
function createIcon(path) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('md-icon');
  const shape = document.createElementNS(namespace, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);

  return svg;
}
