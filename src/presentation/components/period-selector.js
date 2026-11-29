import { formatMonth } from '../../core/utils/date.js';
import {
  addMonths,
  endOfMonth,
  periodLabel,
  previousRange,
  startOfMonth,
} from '../../core/utils/period.js';
import { createOption } from '../dom.js';

/**
 * Seletor de período com opções relativas ao extrato e intervalo personalizado.
 */
export class PeriodSelector {
  #select;
  #customPanel;
  #fromInput;
  #toInput;
  #applyButton;
  #onChange;
  #periods = new Map();
  #current = null;

  /**
   * @param {{
   *   select: HTMLSelectElement,
   *   customPanel: HTMLElement,
   *   fromInput: HTMLInputElement,
   *   toInput: HTMLInputElement,
   *   applyButton: HTMLButtonElement,
   *   onChange: (period: {
   *     id: string,
   *     from: string,
   *     to: string,
   *     label: string,
   *     compare: boolean
   *   }) => void
   * }} options
   */
  constructor({ select, customPanel, fromInput, toInput, applyButton, onChange }) {
    this.#select = select;
    this.#customPanel = customPanel;
    this.#fromInput = fromInput;
    this.#toInput = toInput;
    this.#applyButton = applyButton;
    this.#onChange = onChange;
    this.#select.addEventListener('change', this.#handleSelectChange);
    this.#applyButton.addEventListener('click', this.#handleApply);
    this.#fromInput.addEventListener('input', this.#clearCustomValidity);
    this.#toInput.addEventListener('input', this.#clearCustomValidity);
  }

  /**
   * @param {import('../../core/domain/transaction.js').Transaction[]} transactions
   * @returns {{ id: string, from: string, to: string, label: string, compare: boolean }|null}
   */
  setTransactions(transactions) {
    const dates = transactions.map((transaction) => transaction.isoDate).sort();

    if (dates.length === 0) {
      this.#select.disabled = true;
      this.#customPanel.hidden = true;
      this.#current = null;
      return null;
    }

    const minimum = dates[0];
    const maximum = dates[dates.length - 1];
    const latestStart = startOfMonth(maximum);
    const latestEnd = endOfMonth(maximum);
    const previousStart = addMonths(latestStart, -1);
    const previousEnd = endOfMonth(previousStart);
    const previousOfPreviousStart = addMonths(latestStart, -2);
    const previousOfPreviousEnd = endOfMonth(previousOfPreviousStart);
    const last3Start = addMonths(latestStart, -2);
    const previous3Start = addMonths(latestStart, -5);
    const previous3End = endOfMonth(addMonths(latestStart, -3));

    const periods = {
      latest: {
        id: 'latest',
        from: latestStart,
        to: latestEnd,
        label: formatMonth(maximum),
        compare: true,
        previous: { from: previousStart, to: previousEnd },
      },
      previous: {
        id: 'previous',
        from: previousStart,
        to: previousEnd,
        label: formatMonth(previousStart),
        compare: true,
        previous: { from: previousOfPreviousStart, to: previousOfPreviousEnd },
      },
      last3: {
        id: 'last3',
        from: last3Start,
        to: latestEnd,
        label: `${formatMonth(last3Start)} a ${formatMonth(latestEnd)}`,
        compare: true,
        previous: { from: previous3Start, to: previous3End },
      },
      all: {
        id: 'all',
        from: minimum,
        to: maximum,
        label: 'Todo o período',
        compare: false,
        previous: null,
      },
    };

    this.#periods = new Map(Object.entries(periods));
    this.#select.replaceChildren(
      createOption('latest', `Mês mais recente (${formatMonth(maximum)})`),
      createOption('previous', `Mês anterior (${formatMonth(previousStart)})`),
      createOption('last3', 'Últimos 3 meses'),
      createOption('all', 'Todo o período'),
      createOption('custom', 'Personalizado'),
    );
    this.#select.value = 'latest';
    this.#select.disabled = false;
    this.#customPanel.hidden = true;
    this.#fromInput.value = latestStart;
    this.#toInput.value = latestEnd;
    this.#fromInput.max = maximum;
    this.#toInput.min = minimum;
    this.#toInput.max = maximum;
    this.#fromInput.min = minimum;
    this.#current = periods.latest;

    return this.#current;
  }

  #handleSelectChange = () => {
    const id = this.#select.value;

    if (id === 'custom') {
      this.#customPanel.hidden = false;
      return;
    }

    this.#customPanel.hidden = true;
    const period = this.#periods.get(id);

    if (period) {
      this.#current = period;
      this.#onChange(period);
    }
  };

  #handleApply = () => {
    const from = this.#fromInput.value;
    const to = this.#toInput.value;

    if (!from || !to || from > to) {
      this.#fromInput.setCustomValidity('Informe um intervalo válido.');
      this.#toInput.setCustomValidity('A data final deve ser posterior à inicial.');
      this.#fromInput.reportValidity();
      return;
    }

    this.#clearCustomValidity();
    const period = {
      id: 'custom',
      from,
      to,
      label: periodLabel(from, to),
      compare: true,
      previous: previousRange({ from, to }),
    };

    this.#current = period;
    this.#onChange(period);
  };

  #clearCustomValidity = () => {
    this.#fromInput.setCustomValidity('');
    this.#toInput.setCustomValidity('');
  };

  /**
   * @returns {{ id: string, from: string, to: string, label: string, compare: boolean }|null}
   */
  /**
   * Seleciona um intervalo específico, usado por drill-down de gráficos.
   *
   * @param {{ from: string, to: string }} range
   */
  setRange({ from, to }) {
    if (!from || !to || from > to) {
      return;
    }

    const period = {
      id: 'custom',
      from,
      to,
      label: periodLabel(from, to),
      compare: true,
      previous: previousRange({ from, to }),
    };

    this.#current = period;
    this.#select.value = 'custom';
    this.#customPanel.hidden = false;
    this.#fromInput.value = from;
    this.#toInput.value = to;
    this.#onChange(period);
  }

  getPeriod() {
    return this.#current;
  }

  clear() {
    this.#periods.clear();
    this.#current = null;
    this.#select.replaceChildren();
    this.#select.disabled = true;
    this.#customPanel.hidden = true;
  }

  destroy() {
    this.#select.removeEventListener('change', this.#handleSelectChange);
    this.#applyButton.removeEventListener('click', this.#handleApply);
    this.#fromInput.removeEventListener('input', this.#clearCustomValidity);
    this.#toInput.removeEventListener('input', this.#clearCustomValidity);
  }
}
