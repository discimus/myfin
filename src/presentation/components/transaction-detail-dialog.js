import { CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../core/domain/category.js';
import { formatTarget } from '../../core/domain/transfer-target.js';
import { formatDate } from '../../core/utils/date.js';
import { formatCurrency } from '../../core/utils/number.js';
import { createOption } from '../dom.js';

/**
 * Diálogo de detalhe e reclassificação de uma transação.
 */
export class TransactionDetailDialog {
  #dialog;
  #elements;
  #discardDialog;
  #discardElements;
  #onSave;
  #transaction = null;
  #initial = null;
  #discardResolver = null;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     description: HTMLElement,
   *     merchant: HTMLElement,
   *     amount: HTMLElement,
   *     date: HTMLElement,
   *     type: HTMLElement,
   *     account: HTMLElement,
   *     transferInfo: HTMLElement,
   *     transferKind: HTMLElement,
   *     transferTarget: HTMLElement,
   *     transferStatus: HTMLElement,
   *     category: HTMLSelectElement,
   *     classificationHint: HTMLElement,
   *     excluded: HTMLInputElement,
   *     excludedLabel: HTMLElement,
   *     applySimilar: HTMLInputElement,
   *     close: HTMLButtonElement,
   *     save: HTMLButtonElement,
   *     cancel: HTMLButtonElement
   *   },
   *   discardDialog: HTMLDialogElement,
   *   discardElements: {
   *     keep: HTMLButtonElement,
   *     confirm: HTMLButtonElement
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
  constructor({ dialog, elements, discardDialog, discardElements, onSave }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#discardDialog = discardDialog;
    this.#discardElements = discardElements;
    this.#onSave = onSave;
    this.#elements.save.addEventListener('click', this.#handleSave);
    this.#elements.cancel.addEventListener('click', this.close);
    this.#elements.close.addEventListener('click', this.#handleCloseRequest);
    this.#elements.category.addEventListener('change', this.#handleCategoryChange);
    this.#dialog.addEventListener('cancel', this.#handleCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
    this.#discardElements.keep.addEventListener('click', this.#handleKeepEditing);
    this.#discardElements.confirm.addEventListener('click', this.#handleDiscard);
    this.#discardDialog.addEventListener('cancel', this.#handleDiscardCancel);
    this.#discardDialog.addEventListener('click', this.#handleDiscardBackdropClick);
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
    this.#elements.account.textContent = transaction.accountLabel ?? 'Histórico local';
    this.#renderTransferInfo(transaction);
    this.#elements.excludedLabel.textContent =
      transaction.transferTarget || transaction.isTransfer
        ? 'Ignorar esta transferência no resumo'
        : 'Não contar no resumo (transferência interna)';
    this.#renderCategoryOptions(transaction);
    this.#elements.category.value = transaction.categoryId ?? '';
    this.#elements.classificationHint.textContent = classificationHint(transaction);
    this.#elements.excluded.checked = transaction.excluded;
    this.#elements.applySimilar.checked = false;
    this.#initial = {
      categoryId: this.#elements.category.value,
      excluded: this.#elements.excluded.checked,
      applySimilar: this.#elements.applySimilar.checked,
    };

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }
  }

  close = () => {
    this.#transaction = null;
    this.#initial = null;

    const resolve = this.#discardResolver;
    this.#discardResolver = null;

    if (this.#discardDialog.open) {
      this.#discardDialog.close();
    }

    resolve?.(false);

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  };

  #isDirty() {
    if (!this.#initial) {
      return false;
    }

    return (
      this.#elements.category.value !== this.#initial.categoryId ||
      this.#elements.excluded.checked !== this.#initial.excluded ||
      this.#elements.applySimilar.checked !== this.#initial.applySimilar
    );
  }

  #handleCloseRequest = () => {
    void this.#requestClose();
  };

  async #requestClose() {
    if (!this.#dialog.open) {
      return;
    }

    if (!this.#isDirty()) {
      this.close();
      return;
    }

    if (this.#discardDialog.open) {
      return;
    }

    const discard = await this.#askDiscard();

    if (discard) {
      this.close();
    }
  }

  #askDiscard() {
    this.#discardDialog.showModal();

    return new Promise((resolve) => {
      this.#discardResolver = resolve;
    });
  }

  #resolveDiscard(result) {
    if (!this.#discardDialog.open) {
      return;
    }

    this.#discardDialog.close();
    const resolve = this.#discardResolver;
    this.#discardResolver = null;

    if (!result) {
      this.#elements.category.focus({ preventScroll: true });
    }

    resolve?.(result);
  }

  #handleKeepEditing = () => {
    this.#resolveDiscard(false);
  };

  #handleDiscard = () => {
    this.#resolveDiscard(true);
  };

  #handleDiscardCancel = (event) => {
    event.preventDefault();
    this.#resolveDiscard(false);
  };

  #handleDiscardBackdropClick = (event) => {
    if (event.target === this.#discardDialog) {
      this.#resolveDiscard(false);
    }
  };

  #handleBackdropClick = (event) => {
    if (event.target === this.#dialog) {
      this.#handleCloseRequest();
    }
  };

  /**
   * @param {import('../../core/domain/transaction.js').Transaction} transaction
   */
  #renderTransferInfo(transaction) {
    const target = transaction.transferTarget;
    const pair = transaction.categorySource === 'account-transfer-pair';
    const relatedLabel = transaction.transferAccountLabel ?? transaction.transferAccountId ?? '';

    if (!target && !relatedLabel) {
      this.#elements.transferInfo.hidden = true;
      this.#elements.transferKind.textContent = 'Conta relacionada detectada';
      this.#elements.transferTarget.textContent = '';
      this.#elements.transferStatus.textContent = '';
      this.#elements.transferStatus.className = 'md-chip';
      return;
    }

    this.#elements.transferInfo.hidden = false;
    this.#elements.transferKind.textContent = pair
      ? 'Conta relacionada detectada'
      : 'Conta destino detectada';
    this.#elements.transferTarget.textContent = target
      ? formatTarget(target)
      : `Conta relacionada: ${relatedLabel}`;

    if (relatedLabel) {
      this.#elements.transferStatus.className = 'md-chip md-chip--tonal';
      this.#elements.transferStatus.textContent = `Conta cadastrada: ${relatedLabel}`;
    } else {
      this.#elements.transferStatus.className = 'md-chip md-chip--warning';
      this.#elements.transferStatus.textContent = 'Conta não cadastrada';
    }
  }

  /**
   * @param {import('../../core/domain/transaction.js').Transaction} transaction
   */
  #renderCategoryOptions(transaction) {
    const transfer = CATEGORIES.find((category) => category.id === 'transfer');
    const refund = CATEGORIES.find((category) => category.id === 'refund');
    const investments = CATEGORIES.find((category) => category.id === 'investments');
    const base =
      transaction.amount >= 0
        ? [...INCOME_CATEGORIES, refund, transfer, investments]
        : [...EXPENSE_CATEGORIES, transfer, investments];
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
    this.#handleCloseRequest();
  };

  #handleCategoryChange = () => {
    if (this.#elements.category.value === 'transfer') {
      this.#elements.excluded.checked = true;
    } else if (this.#transaction?.isTransfer || this.#transaction?.isInvestment) {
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
    this.#elements.close.removeEventListener('click', this.#handleCloseRequest);
    this.#elements.category.removeEventListener('change', this.#handleCategoryChange);
    this.#dialog.removeEventListener('cancel', this.#handleCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
    this.#discardElements.keep.removeEventListener('click', this.#handleKeepEditing);
    this.#discardElements.confirm.removeEventListener('click', this.#handleDiscard);
    this.#discardDialog.removeEventListener('cancel', this.#handleDiscardCancel);
    this.#discardDialog.removeEventListener('click', this.#handleDiscardBackdropClick);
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
    case 'suggestion': {
      const confidence = Number.isFinite(transaction.categoryConfidence)
        ? `${Math.round(transaction.categoryConfidence * 100)}%`
        : 'baixa';
      const evidence = transaction.categoryEvidence
        ? ` Comerciante semelhante: ${transaction.categoryEvidence}.`
        : '';

      return `Sugestão automática (${confidence}). Confirme ou escolha outra categoria.${evidence}`;
    }
    case 'fallback':
      return 'Categoria inferida pelo sinal da transação. Revise se necessário.';
    case 'refund':
      return 'Estorno identificado automaticamente.';
    case 'account-transfer':
      return transaction.categoryEvidence
        ? `Transferência ignorada automaticamente: conta destino cadastrada (${transaction.categoryEvidence}).`
        : 'Transferência ignorada automaticamente porque a conta destino está cadastrada.';
    case 'account-transfer-pair':
      return transaction.categoryEvidence
        ? `Transferência entre contas cadastradas ignorada automaticamente (${transaction.categoryEvidence}).`
        : 'Transferência entre contas cadastradas ignorada automaticamente.';
    case 'transfer':
      return 'Transferência identificada automaticamente.';
    default:
      return 'Nenhuma categoria foi inferida automaticamente.';
  }
}
