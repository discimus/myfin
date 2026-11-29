import { formatInteger, parseDecimal } from '../../core/utils/number.js';
import { formatDate } from '../../core/utils/date.js';

const STATUS_META = {
  ready: { label: 'Pronto', tone: 'is-success' },
  duplicate: { label: 'Duplicado', tone: 'is-warning' },
  error: { label: 'Erro', tone: 'is-error' },
};

/**
 * Revisão de um lote de extratos, agrupada por conta.
 */
export class ImportBatchDialog {
  #dialog;
  #elements;
  #onConfirm;
  #onCancel;
  #items = [];
  #groups = [];
  #busy = false;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     summary: HTMLElement,
   *     files: HTMLElement,
   *     groups: HTMLElement,
   *     progress: HTMLElement,
   *     progressBar: HTMLElement,
   *     progressText: HTMLElement,
   *     remember: HTMLInputElement,
   *     saveRaw: HTMLInputElement,
   *     note: HTMLElement,
   *     confirm: HTMLButtonElement,
   *     cancel: HTMLButtonElement,
   *     close: HTMLButtonElement
   *   },
   *   onConfirm: (input: {
   *     items: Array<Object>,
   *     groups: Array<Object>,
   *     remember: boolean,
   *     saveRawFile: boolean
   *   }) => Promise<void>|void,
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
    this.#elements.remember.addEventListener('change', this.#updateNote);
    this.#elements.files.addEventListener('click', this.#handleFileAction);
    this.#dialog.addEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
  }

  /**
   * @param {{
   *   items: Array<{
   *     id: string,
   *     fileName: string,
   *     size: number,
   *     status: 'ready'|'duplicate'|'error',
   *     message?: string,
   *     result?: Object,
   *     historyDuplicates?: number,
   *     groupKey?: string
   *   }>,
   *   groups: Array<{
   *     key: string,
   *     existing: boolean,
   *     accountId: string,
   *     displayLabel: string,
   *     accountData: Object,
   *     nickname: string,
   *     openingDate: string,
   *     items: Array<Object>
   *   }>
   * }} input
   */
  open({ items, groups }) {
    this.#items = items;
    this.#groups = groups;
    this.#busy = false;

    for (const group of groups) {
      group.draft = {
        nickname: group.nickname ?? '',
        openingBalance: group.openingBalance == null ? '' : String(group.openingBalance),
        openingDate: group.openingDate ?? '',
      };
    }

    this.#elements.remember.checked = true;
    this.#elements.saveRaw.checked = false;
    this.#elements.remember.disabled = false;
    this.#elements.saveRaw.disabled = false;
    this.#elements.progress.hidden = true;
    this.#elements.progressBar.style.width = '0%';
    this.#elements.progressText.textContent = '';
    this.#elements.cancel.disabled = false;
    this.#elements.close.disabled = false;
    this.#updateSummary();
    this.#renderFiles();
    this.#renderGroups();
    this.#updateNote();

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }

    const firstField = this.#elements.groups.querySelector('input');
    const fallback = this.#elements.confirm.disabled
      ? this.#elements.cancel
      : this.#elements.confirm;
    (firstField ?? fallback)?.focus();
  }

  #updateSummary() {
    const ready = this.#items.filter((item) => item.status === 'ready').length;
    const duplicates = this.#items.filter((item) => item.status === 'duplicate').length;
    const errors = this.#items.filter((item) => item.status === 'error').length;

    this.#elements.summary.textContent = `${formatInteger(ready)} ${
      ready === 1 ? 'arquivo pronto' : 'arquivos prontos'
    } · ${formatInteger(duplicates)} duplicado(s) · ${formatInteger(errors)} com erro`;
    this.#elements.confirm.disabled = this.#busy || ready === 0;
    this.#elements.confirm.textContent = `Importar ${formatInteger(ready)} ${
      ready === 1 ? 'extrato' : 'extratos'
    }`;
  }

  #renderFiles() {
    const fragment = document.createDocumentFragment();

    for (const item of this.#items) {
      const meta = STATUS_META[item.status] ?? STATUS_META.error;
      const row = document.createElement('article');
      row.className = 'batch-file';
      const status = document.createElement('span');
      status.className = `md-chip batch-file__status ${meta.tone}`;
      status.textContent = meta.label;
      const copy = document.createElement('div');
      copy.className = 'batch-file__copy';
      const name = document.createElement('strong');
      name.textContent = item.fileName;
      const detail = document.createElement('span');
      detail.textContent = this.#fileDetail(item);
      copy.append(name, detail);

      if (item.message) {
        const message = document.createElement('p');
        message.className = 'batch-file__message';
        message.textContent = item.message;
        copy.append(message);
      }

      row.append(status, copy);

      if (item.status === 'ready') {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'md-button md-button--text batch-file__remove';
        remove.dataset.batchRemove = item.id;
        remove.textContent = 'Remover';
        remove.setAttribute('aria-label', `Remover ${item.fileName} do lote`);
        row.append(remove);
      }

      fragment.append(row);
    }

    this.#elements.files.replaceChildren(fragment);
  }

  #handleFileAction = (event) => {
    const target = event.target;
    const button = target instanceof Element ? target.closest('[data-batch-remove]') : null;

    if (!button || this.#busy) {
      return;
    }

    this.#removeItem(button.dataset.batchRemove);
  };

  /**
   * @param {string} itemId
   */
  #removeItem(itemId) {
    this.#syncGroupDrafts();
    const index = this.#items.findIndex((item) => item.id === itemId);

    if (index < 0) {
      return;
    }

    const [removed] = this.#items.splice(index, 1);

    for (const group of this.#groups) {
      group.items = group.items.filter((item) => item !== removed);
    }

    this.#groups = this.#groups.filter((group) => group.items.length > 0);
    this.#renderFiles();
    this.#renderGroups();
    this.#updateSummary();

    const next =
      this.#elements.files.querySelector('[data-batch-remove]') ??
      (this.#elements.confirm.disabled ? this.#elements.cancel : this.#elements.confirm);
    next?.focus();
  }

  #syncGroupDrafts() {
    for (const group of this.#groups) {
      if (group.existing) {
        continue;
      }

      const nickname = this.#elements.groups.querySelector(
        `[data-batch-nickname="${cssEscape(group.key)}"]`,
      );
      const opening = this.#elements.groups.querySelector(
        `[data-batch-opening="${cssEscape(group.key)}"]`,
      );
      const openingDate = this.#elements.groups.querySelector(
        `[data-batch-opening-date="${cssEscape(group.key)}"]`,
      );

      group.draft = {
        nickname: nickname?.value ?? group.draft.nickname,
        openingBalance: opening?.value ?? group.draft.openingBalance,
        openingDate: openingDate?.value ?? group.draft.openingDate,
      };
    }
  }

  /**
   * @param {Object} item
   * @returns {string}
   */
  #fileDetail(item) {
    const size = formatFileSize(item.size);

    if (item.status === 'error') {
      return `Não foi possível ler este arquivo. · ${size}`;
    }

    if (item.status === 'duplicate') {
      return `Este arquivo já está no histórico desta conta. · ${size}`;
    }

    const count = item.result?.transactions?.length ?? 0;
    const group = this.#groups.find((candidate) => candidate.key === item.groupKey);
    const account = group?.displayLabel ?? 'Conta não identificada';
    const parts = [account, `${formatInteger(count)} transações`];
    const period = periodLabel(item.result?.transactions);

    if (period) {
      parts.push(period);
    }

    if (size) {
      parts.push(size);
    }

    if (item.result?.metadata?.charset) {
      parts.push(item.result.metadata.charset);
    }

    return parts.join(' · ');
  }

  #renderGroups() {
    const fragment = document.createDocumentFragment();

    for (const [index, group] of this.#groups.entries()) {
      if (!group.items.some((item) => item.status === 'ready')) {
        continue;
      }

      const card = document.createElement('article');
      card.className = 'batch-group';
      const header = document.createElement('div');
      header.className = 'batch-group__header';
      const title = document.createElement('strong');
      title.textContent = group.displayLabel;
      const chip = document.createElement('span');
      chip.className = 'md-chip md-chip--tonal';
      chip.textContent = group.existing ? 'Conta existente' : 'Nova conta';
      header.append(title, chip);
      card.append(header);

      if (!group.existing) {
        const form = document.createElement('div');
        form.className = 'batch-group__form';
        const nickname = document.createElement('label');
        nickname.className = 'md-field';
        nickname.htmlFor = `batch-nickname-${index}`;
        const nicknameLabel = document.createElement('span');
        nicknameLabel.className = 'md-field__label';
        nicknameLabel.textContent = 'Apelido da conta';
        const nicknameInput = document.createElement('input');
        nicknameInput.id = `batch-nickname-${index}`;
        nicknameInput.className = 'md-input';
        nicknameInput.type = 'text';
        nicknameInput.maxLength = 60;
        nicknameInput.dataset.batchNickname = group.key;
        nicknameInput.value = group.draft?.nickname ?? '';
        nickname.append(nicknameLabel, nicknameInput);

        const opening = document.createElement('label');
        opening.className = 'md-field';
        opening.htmlFor = `batch-opening-${index}`;
        const openingLabel = document.createElement('span');
        openingLabel.className = 'md-field__label';
        openingLabel.textContent = 'Saldo inicial (opcional)';
        const openingInput = document.createElement('input');
        openingInput.id = `batch-opening-${index}`;
        openingInput.className = 'md-input';
        openingInput.type = 'text';
        openingInput.inputMode = 'decimal';
        openingInput.placeholder = '0,00';
        openingInput.dataset.batchOpening = group.key;
        openingInput.value = group.draft?.openingBalance ?? '';
        opening.append(openingLabel, openingInput);

        const date = document.createElement('label');
        date.className = 'md-field';
        date.htmlFor = `batch-opening-date-${index}`;
        const dateLabel = document.createElement('span');
        dateLabel.className = 'md-field__label';
        dateLabel.textContent = 'Data do saldo';
        const dateInput = document.createElement('input');
        dateInput.id = `batch-opening-date-${index}`;
        dateInput.className = 'md-input';
        dateInput.type = 'date';
        dateInput.dataset.batchOpeningDate = group.key;
        dateInput.value = group.draft?.openingDate ?? '';
        date.append(dateLabel, dateInput);

        form.append(nickname, opening, date);
        card.append(form);
      }

      const count = document.createElement('p');
      count.className = 'batch-group__count';
      count.textContent = `${formatInteger(
        group.items.filter((item) => item.status === 'ready').length,
      )} arquivo(s) serão importados nesta conta.`;
      card.append(count);

      fragment.append(card);
    }

    this.#elements.groups.replaceChildren(fragment);
  }

  #handleConfirm = async () => {
    if (this.#busy) {
      return;
    }

    const readyItems = this.#items.filter((item) => item.status === 'ready');
    const groups = [];

    for (const group of this.#groups) {
      const items = group.items.filter((item) => item.status === 'ready');

      if (items.length === 0) {
        continue;
      }

      if (group.existing) {
        groups.push({ ...group, items, openingBalance: null });
        continue;
      }

      const nickname = this.#elements.groups.querySelector(
        `[data-batch-nickname="${cssEscape(group.key)}"]`,
      );
      const opening = this.#elements.groups.querySelector(
        `[data-batch-opening="${cssEscape(group.key)}"]`,
      );
      const openingDate = this.#elements.groups.querySelector(
        `[data-batch-opening-date="${cssEscape(group.key)}"]`,
      );
      const balance = parseBalance(opening?.value);

      if (balance.invalid) {
        opening?.setAttribute('aria-invalid', 'true');
        opening?.focus();
        return;
      }

      opening?.removeAttribute('aria-invalid');

      if (balance.value !== null && !openingDate?.value) {
        openingDate?.focus();
        openingDate?.setAttribute('aria-invalid', 'true');
        return;
      }

      openingDate?.removeAttribute('aria-invalid');
      groups.push({
        ...group,
        items,
        nickname: nickname?.value.trim() || group.nickname,
        openingBalance: balance.value,
        openingDate: openingDate?.value || null,
      });
    }

    if (readyItems.length === 0) {
      return;
    }

    await this.#onConfirm({
      items: readyItems,
      groups,
      remember: this.#elements.remember.checked,
      saveRawFile: this.#elements.saveRaw.checked,
    });
  };

  #setBusy(busy) {
    this.#busy = busy;
    this.#elements.confirm.disabled = busy || this.#items.every((item) => item.status !== 'ready');
    this.#elements.cancel.disabled = busy;
    this.#elements.close.disabled = busy;
    this.#elements.remember.disabled = busy;
    this.#elements.saveRaw.disabled = busy;
    this.#elements.files
      .querySelectorAll('[data-batch-remove]')
      .forEach((button) => button.toggleAttribute('disabled', busy));
  }

  /**
   * @param {number} completed
   * @param {number} total
   */
  setProgress(completed, total) {
    this.#setBusy(true);
    this.#elements.progress.hidden = false;
    this.#elements.progressText.textContent = `Importando ${completed} de ${total}…`;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    this.#elements.progressBar.style.width = `${percent}%`;
    this.#elements.progress
      .querySelector('[role="progressbar"]')
      ?.setAttribute('aria-valuenow', String(percent));
  }

  close = () => {
    if (this.#dialog.open) {
      this.#dialog.close();
    }

    this.#busy = false;
  };

  #handleCancel = () => {
    if (this.#busy) {
      return;
    }

    this.close();
    this.#onCancel();
  };

  #handleNativeCancel = (event) => {
    event.preventDefault();

    if (!this.#busy) {
      this.#handleCancel();
    }
  };

  #handleBackdropClick = (event) => {
    if (event.target === this.#dialog && !this.#busy) {
      this.#handleCancel();
    }
  };

  #updateNote = () => {
    this.#elements.note.textContent = this.#elements.remember.checked
      ? 'Os arquivos válidos serão adicionados ao histórico local.'
      : 'O lote será aberto em uma sessão temporária em memória e não será salvo.';
  };

  destroy() {
    this.#elements.confirm.removeEventListener('click', this.#handleConfirm);
    this.#elements.cancel.removeEventListener('click', this.#handleCancel);
    this.#elements.close.removeEventListener('click', this.#handleCancel);
    this.#elements.remember.removeEventListener('change', this.#updateNote);
    this.#elements.files.removeEventListener('click', this.#handleFileAction);
    this.#dialog.removeEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
  }
}

/**
 * @param {number} bytes
 * @returns {string}
 */
function formatFileSize(bytes) {
  const value = Number(bytes) || 0;

  if (value <= 0) {
    return '';
  }

  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${Math.round(value / 1024)} KB`;
  }

  return `${Math.round((value / (1024 * 1024)) * 10) / 10} MB`;
}

/**
 * @param {Array<{ isoDate?: string }>|undefined} transactions
 * @returns {string}
 */
function periodLabel(transactions) {
  const dates = (transactions ?? [])
    .map((transaction) => transaction.isoDate)
    .filter(Boolean)
    .sort();

  if (dates.length === 0) {
    return '';
  }

  const first = formatDate(dates[0]);
  const last = formatDate(dates[dates.length - 1]);

  return first === last ? first : `${first} a ${last}`;
}

/**
 * @param {unknown} value
 * @returns {{ value: number|null, invalid: boolean }}
 */
function parseBalance(value) {
  const normalized = String(value ?? '').trim();

  if (!normalized) {
    return { value: null, invalid: false };
  }

  const number = parseDecimal(normalized);
  return Number.isFinite(number)
    ? { value: number, invalid: false }
    : { value: null, invalid: true };
}

/**
 * Escapa um valor para uso em seletor de atributo.
 *
 * @param {string} value
 * @returns {string}
 */
function cssEscape(value) {
  if (globalThis.CSS?.escape) {
    return CSS.escape(value);
  }

  return String(value).replace(/["\\]/g, '\\$&');
}
