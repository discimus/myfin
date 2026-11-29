import { CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../core/domain/category.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency } from '../../core/utils/number.js';
import { createOption } from '../dom.js';

/**
 * Diálogo de detalhe e reclassificação de uma transação.
 */
export class TransactionDetailDialog {
  #dialog;
  #elements;
  #onSave;
  #transaction = null;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     description: HTMLElement,
   *     merchant: HTMLElement,
   *     amount: HTMLElement,
   *     date: HTMLElement,
   *     type: HTMLElement,
   *     category: HTMLSelectElement,
   *     classificationHint: HTMLElement,
   *     excluded: HTMLInputElement,
   *     applySimilar: HTMLInputElement,
   *     save: HTMLButtonElement,
   *     cancel: HTMLButtonElement
   *   },
   *   onSave: (input: {
   *     transaction: import('../../core/domain/transaction.js').Transaction,
   *     categoryId: string|null,
   *     excluded: boolean,
   *     isTransfer: boolean,
   *     isRefund: boolean,
   *     applyToSimilar: boolean
   *   }) => void
   * }} options
   */
  constructor({ dialog, elements, onSave }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#onSave = onSave;
    this.#elements.save.addEventListener('click', this.#handleSave);
    this.#elements.cancel.addEventListener('click', this.close);
    this.#elements.category.addEventListener('change', this.#handleCategoryChange);
    this.#dialog.addEventListener('cancel', this.#handleCancel);
  }

  /**
   * @param {import('../../core/domain/transaction.js').Transaction} transaction
   * @param {string} [currency]
   */
  open(transaction, currency = 'BRL') {
    this.#transaction = transaction;
    this.#elements.description.textContent = transaction.description;
    this.#elements.merchant.textContent = transaction.merchant ?? '—';
    this.#elements.amount.textContent = formatCurrency(transaction.amount, currency);
    this.#elements.amount.classList.remove('amount--income', 'amount--expense', 'amount--neutral');
    this.#elements.amount.classList.add(
      transaction.countsAsExpense
        ? 'amount--expense'
        : transaction.countsAsIncome || transaction.countsAsRefund
          ? 'amount--income'
          : 'amount--neutral',
    );
    this.#elements.date.textContent = formatDate(transaction.postedAt);
    this.#elements.type.textContent = transaction.type;
    this.#renderCategoryOptions(transaction);
    this.#elements.category.value = transaction.categoryId ?? '';
    this.#elements.classificationHint.textContent = classificationHint(transaction);
    this.#elements.excluded.checked = transaction.excluded;
    this.#elements.applySimilar.checked = false;

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }
  }

  close = () => {
    this.#transaction = null;

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  };

  /**
   * @param {import('../../core/domain/transaction.js').Transaction} transaction
   */
  #renderCategoryOptions(transaction) {
    const transfer = CATEGORIES.find((category) => category.id === 'transfer');
    const refund = CATEGORIES.find((category) => category.id === 'refund');
    const base =
      transaction.amount >= 0
        ? [...INCOME_CATEGORIES, refund, transfer]
        : [...EXPENSE_CATEGORIES, transfer];
    const known = new Set(base.map((category) => category.id));

    if (transaction.categoryId && !known.has(transaction.categoryId)) {
      const current = CATEGORIES.find((category) => category.id === transaction.categoryId);

      if (current) {
        base.push(current);
      }
    }

    this.#elements.category.replaceChildren(
      createOption('', 'Sem categoria'),
      ...base.filter(Boolean).map((category) => createOption(category.id, category.label)),
    );
  }

  #handleCancel = (event) => {
    event.preventDefault();
    this.close();
  };

  #handleCategoryChange = () => {
    if (this.#elements.category.value === 'transfer') {
      this.#elements.excluded.checked = true;
    } else if (this.#transaction?.isTransfer) {
      this.#elements.excluded.checked = false;
    }
  };

  #handleSave = () => {
    if (!this.#transaction) {
      return;
    }

    const categoryId = this.#elements.category.value || null;
    const applyToSimilar = this.#elements.applySimilar.checked;
    const transaction = this.#transaction;

    this.close();
    this.#onSave({
      transaction,
      categoryId,
      excluded: this.#elements.excluded.checked,
      isTransfer: categoryId === 'transfer',
      isRefund: categoryId === 'refund',
      applyToSimilar,
    });
  };

  destroy() {
    this.#elements.save.removeEventListener('click', this.#handleSave);
    this.#elements.cancel.removeEventListener('click', this.close);
    this.#elements.category.removeEventListener('change', this.#handleCategoryChange);
    this.#dialog.removeEventListener('cancel', this.#handleCancel);
  }
}

/**
 * @param {import('../../core/domain/transaction.js').Transaction} transaction
 * @returns {string}
 */
function classificationHint(transaction) {
  switch (transaction.categorySource) {
    case 'user':
      return 'Categoria definida por você.';
    case 'rule':
      return transaction.categoryEvidence
        ? `Categoria aplicada pela palavra-chave "${transaction.categoryEvidence}".`
        : 'Categoria aplicada por uma regra de categorização.';
    case 'memory': {
      const confidence = Number.isFinite(transaction.categoryConfidence)
        ? ` Confiança: ${Math.round(transaction.categoryConfidence * 100)}%.`
        : '';
      const evidence = transaction.categoryEvidence
        ? ` Comerciante semelhante: ${transaction.categoryEvidence}.`
        : '';

      return `Sugerida a partir de transações anteriores.${evidence}${confidence}`;
    }
    case 'fallback':
      return 'Categoria inferida pelo sinal da transação. Revise se necessário.';
    case 'refund':
      return 'Estorno identificado automaticamente.';
    case 'transfer':
      return 'Transferência identificada automaticamente.';
    default:
      return 'Nenhuma categoria foi inferida automaticamente.';
  }
}
