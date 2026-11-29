import { toIsoDate } from '../../core/utils/date.js';
import { parseDecimal } from '../../core/utils/number.js';

/**
 * Diálogo de criação/edição de conta e registro de saldo.
 */
export class AccountDialog {
  #dialog;
  #elements;
  #onSave;
  #account = null;
  #mode = 'new';

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     title: HTMLElement,
   *     description: HTMLElement,
   *     nickname: HTMLInputElement,
   *     currency: HTMLInputElement,
   *     bank: HTMLInputElement,
   *     branch: HTMLInputElement,
   *     accountNumber: HTMLInputElement,
   *     balanceSection: HTMLElement,
   *     balanceLabel: HTMLElement,
   *     balance: HTMLInputElement,
   *     balanceDate: HTMLInputElement,
   *     balanceHint: HTMLElement,
   *     save: HTMLButtonElement,
   *     cancel: HTMLButtonElement,
   *     close: HTMLButtonElement
   *   },
   *   onSave: (input: {
   *     accountId: string|null,
   *     values: Object,
   *     balance: number|null,
   *     balanceDate: string|null
   *   }) => void
   * }} options
   */
  constructor({ dialog, elements, onSave }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#onSave = onSave;
    this.#elements.save.addEventListener('click', this.#handleSave);
    this.#elements.cancel.addEventListener('click', this.close);
    this.#elements.close.addEventListener('click', this.close);
    this.#dialog.addEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
  }

  /**
   * @param {{
   *   account?: Object|null,
   *   latestSnapshot?: Object|null,
   *   firstTransactionDate?: string|null,
   *   mode?: 'new'|'edit'|'snapshot'
   * }} [input]
   */
  open({ account = null, latestSnapshot = null, firstTransactionDate = null, mode = null } = {}) {
    this.#account = account;
    this.#mode = mode ?? (account ? 'edit' : 'new');
    const editing = this.#mode !== 'new';
    const snapshotOnly = this.#mode === 'snapshot';
    this.#elements.title.textContent = snapshotOnly
      ? 'Ajustar saldo'
      : editing
        ? 'Editar conta'
        : 'Nova conta';
    this.#elements.description.textContent = snapshotOnly
      ? 'Registre o saldo real da conta em uma data. O saldo atual será recalculado.'
      : editing
        ? 'Atualize os dados da conta. A identidade e as transações são preservadas.'
        : 'A conta reúne importações, saldos e transações ao longo do tempo.';
    this.#elements.nickname.value = account?.nickname ?? '';
    this.#elements.currency.value = account?.currency ?? 'BRL';
    this.#elements.bank.value = account?.bankCode ?? '';
    this.#elements.branch.value = account?.branch ?? '';
    this.#elements.accountNumber.value = account?.accountNumber ?? '';
    this.#elements.balanceSection.hidden = false;
    this.#elements.balance.value = '';
    this.#elements.balanceDate.value = snapshotOnly
      ? toIsoDate(new Date())
      : defaultBalanceDate(firstTransactionDate);
    this.#elements.balanceLabel.textContent = editing ? 'Novo saldo (opcional)' : 'Saldo inicial';
    this.#elements.balanceHint.textContent = editing
      ? latestSnapshot
        ? `Saldo atual registrado: ${latestSnapshot.date}. Deixe o campo em branco para manter.`
        : 'Opcional. Sem saldo, a conta fica marcada como não conciliada.'
      : 'Use uma data anterior à primeira transação. Sem saldo, a conta fica não conciliada.';
    this.#elements.save.textContent = editing ? 'Salvar alterações' : 'Criar conta';

    for (const field of [
      this.#elements.nickname,
      this.#elements.currency,
      this.#elements.bank,
      this.#elements.branch,
      this.#elements.accountNumber,
    ]) {
      field.disabled = snapshotOnly;
    }

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }

    window.requestAnimationFrame(() => {
      (snapshotOnly ? this.#elements.balance : this.#elements.nickname).focus();
    });
  }

  #handleSave = () => {
    const balance = parseBalance(this.#elements.balance.value);
    const balanceDate = this.#elements.balanceDate.value || null;

    if (balance !== null && !balanceDate) {
      this.#elements.balanceDate.focus();
      this.#elements.balanceDate.setAttribute('aria-invalid', 'true');
      return;
    }

    this.#elements.balanceDate.removeAttribute('aria-invalid');
    const values = {
      nickname: this.#elements.nickname.value.trim(),
      currency: this.#elements.currency.value.trim().toUpperCase() || 'BRL',
      bankCode: this.#elements.bank.value.trim(),
      branch: this.#elements.branch.value.trim(),
      accountNumber: this.#elements.accountNumber.value.trim(),
    };

    this.close();
    this.#onSave({
      accountId: this.#account?.id ?? null,
      values,
      balance,
      balanceDate,
    });
  };

  #handleNativeCancel = (event) => {
    event.preventDefault();
    this.close();
  };

  #handleBackdropClick = (event) => {
    if (event.target === this.#dialog) {
      this.close();
    }
  };

  close = () => {
    this.#account = null;

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  };

  destroy() {
    this.#elements.save.removeEventListener('click', this.#handleSave);
    this.#elements.cancel.removeEventListener('click', this.close);
    this.#elements.close.removeEventListener('click', this.close);
    this.#dialog.removeEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
  }
}

/**
 * @param {string|null} firstTransactionDate
 * @returns {string}
 */
function defaultBalanceDate(firstTransactionDate) {
  if (firstTransactionDate) {
    const date = new Date(`${firstTransactionDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return toIsoDate(date);
  }

  return toIsoDate(new Date());
}

/**
 * @param {string} value
 * @returns {number|null}
 */
function parseBalance(value) {
  const normalized = String(value ?? '').trim();

  if (!normalized) {
    return null;
  }

  const number = parseDecimal(normalized);

  return Number.isFinite(number) ? number : null;
}
