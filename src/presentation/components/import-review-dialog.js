import { formatDate } from '../../core/utils/date.js';
import { formatInteger } from '../../core/utils/number.js';

/**
 * Revisão da importação antes de abrir o painel.
 */
export class ImportReviewDialog {
  #dialog;
  #elements;
  #onConfirm;
  #onCancel;
  #pending = null;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     account: HTMLElement,
   *     period: HTMLElement,
   *     count: HTMLElement,
   *     duplicates: HTMLElement,
   *     warnings: HTMLElement,
   *     remember: HTMLInputElement,
   *     confirm: HTMLButtonElement,
   *     cancel: HTMLButtonElement,
   *     close: HTMLButtonElement
   *   },
   *   onConfirm: (input: { result: Object, remember: boolean }) => void,
   *   onCancel: () => void
   * }} options
   */
  constructor({ dialog, elements, onConfirm, onCancel }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#onConfirm = onConfirm;
    this.#onCancel = onCancel;
    this.#elements.confirm.addEventListener('click', this.#handleConfirm);
    this.#elements.cancel.addEventListener('click', this.#handleCancel);
    this.#elements.close.addEventListener('click', this.#handleCancel);
    this.#dialog.addEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
  }

  /**
   * @param {{
   *   account: import('../../core/domain/bank-account.js').BankAccount,
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   warnings: string[],
   *   duplicates: number
   * }} result
   */
  open(result) {
    this.#pending = result;
    const dates = result.transactions.map((transaction) => transaction.isoDate).sort();
    const first = dates[0];
    const last = dates[dates.length - 1];

    this.#elements.account.textContent = result.account.displayLabel;
    this.#elements.period.textContent =
      first === last ? formatDate(first) : `${formatDate(first)} a ${formatDate(last)}`;
    this.#elements.count.textContent = `${formatInteger(result.transactions.length)} ${
      result.transactions.length === 1 ? 'transação' : 'transações'
    }`;
    this.#elements.duplicates.textContent = result.duplicates
      ? `${formatInteger(result.duplicates)} ${
          result.duplicates === 1 ? 'duplicata removida' : 'duplicatas removidas'
        }`
      : 'Nenhuma duplicata encontrada';
    this.#elements.remember.checked = false;

    const warnings = [...(result.warnings ?? [])];
    this.#elements.warnings.replaceChildren();

    if (warnings.length === 0) {
      const item = document.createElement('li');
      item.textContent = 'Nenhum problema encontrado no arquivo.';
      this.#elements.warnings.append(item);
    } else {
      for (const warning of warnings.slice(0, 5)) {
        const item = document.createElement('li');
        item.textContent = warning;
        this.#elements.warnings.append(item);
      }

      if (warnings.length > 5) {
        const item = document.createElement('li');
        item.textContent = `E mais ${warnings.length - 5} aviso(s).`;
        this.#elements.warnings.append(item);
      }
    }

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }
  }

  #handleConfirm = () => {
    const result = this.#pending;
    const remember = this.#elements.remember.checked;
    this.close();

    if (result) {
      this.#onConfirm({ result, remember });
    }
  };

  #handleCancel = () => {
    this.close();
    this.#onCancel();
  };

  #handleNativeCancel = (event) => {
    event.preventDefault();
    this.#handleCancel();
  };

  #handleBackdropClick = (event) => {
    if (event.target === this.#dialog) {
      this.#handleCancel();
    }
  };

  close() {
    this.#pending = null;

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  }

  destroy() {
    this.#elements.confirm.removeEventListener('click', this.#handleConfirm);
    this.#elements.cancel.removeEventListener('click', this.#handleCancel);
    this.#elements.close.removeEventListener('click', this.#handleCancel);
    this.#dialog.removeEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
  }
}
