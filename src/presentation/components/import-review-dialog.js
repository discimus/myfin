import { formatDate, toIsoDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger, parseDecimal } from '../../core/utils/number.js';
import { createOption } from '../dom.js';

/**
 * Revisão da importação antes de abrir o painel. Além do resumo, resolve a
 * conta de destino, o saldo inicial e as opções de persistência.
 */
export class ImportReviewDialog {
  #dialog;
  #elements;
  #onConfirm;
  #onCancel;
  #onOpenImports;
  #pending = null;
  #duplicateImport = null;
  #accounts = [];
  #historyDuplicatesByAccount = {};
  #historyDuplicates = 0;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     account: HTMLElement,
   *     period: HTMLElement,
   *     count: HTMLElement,
   *     duplicates: HTMLElement,
   *     historyDuplicates: HTMLElement,
   *     ledger: HTMLElement,
   *     charset: HTMLElement,
   *     duplicate: HTMLElement,
   *     duplicateMessage: HTMLElement,
   *     openImports: HTMLButtonElement,
   *     form: HTMLElement,
   *     warningsSection: HTMLElement,
   *     saveOptions: HTMLElement,
   *     warnings: HTMLElement,
   *     accountSelect: HTMLSelectElement,
   *     accountNote: HTMLElement,
   *     accountDecision: HTMLElement,
   *     registerYes: HTMLInputElement,
   *     registerNo: HTMLInputElement,
   *     newAccount: HTMLElement,
   *     nickname: HTMLInputElement,
   *     bank: HTMLInputElement,
   *     branch: HTMLInputElement,
   *     accountNumber: HTMLInputElement,
   *     currency: HTMLInputElement,
   *     openingFields: HTMLElement,
   *     openingBalance: HTMLInputElement,
   *     openingDate: HTMLInputElement,
   *     balanceHint: HTMLElement,
   *     remember: HTMLInputElement,
   *     rememberRow: HTMLElement,
   *     saveRaw: HTMLInputElement,
   *     saveRawRow: HTMLElement,
   *     persistenceNote: HTMLElement,
   *     confirm: HTMLButtonElement,
   *     cancel: HTMLButtonElement,
   *     close: HTMLButtonElement
   *   },
   *   onConfirm: (input: {
   *     result: Object,
   *     accountId: string|null,
   *     newAccount: Object|null,
   *     openingBalance: number|null,
   *     openingDate: string|null,
   *     remember: boolean,
   *     saveRawFile: boolean
   *   }) => void,
   *   onCancel: () => void,
   *   onOpenImports?: (duplicateImport: Object) => void
   * }} options
   */
  constructor({ dialog, elements, onConfirm, onCancel, onOpenImports }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#onConfirm = onConfirm;
    this.#onCancel = onCancel;
    this.#onOpenImports = onOpenImports;
    this.#elements.confirm.addEventListener('click', this.#handleConfirm);
    this.#elements.cancel.addEventListener('click', this.#handleCancel);
    this.#elements.close.addEventListener('click', this.#handleCancel);
    this.#elements.accountSelect.addEventListener('change', this.#handleAccountChange);
    this.#elements.registerYes.addEventListener('change', this.#handleAccountChange);
    this.#elements.registerNo.addEventListener('change', this.#handleAccountChange);
    this.#elements.remember.addEventListener('change', this.#handleAccountChange);
    this.#elements.openImports.addEventListener('click', this.#handleOpenImports);
    this.#dialog.addEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
  }

  /**
   * @param {{
   *   result: {
   *     account: import('../../core/domain/bank-account.js').BankAccount,
   *     transactions: import('../../core/domain/transaction.js').Transaction[],
   *     warnings: string[],
   *     duplicates: number,
   *     ledgerBalance?: number|null,
   *     ledgerDate?: Date|string|null,
   *     fileName?: string,
   *     fileSize?: number,
   *     fileHash?: string
   *   },
   *   accounts?: Array<{
   *     id: string,
   *     displayLabel: string,
   *     hasSnapshots?: boolean,
   *     archived?: boolean
   *   }>,
   *   matchedAccount?: { id: string }|null,
   *   historyDuplicates?: number,
   *   historyDuplicatesByAccount?: Record<string, number>,
   *   duplicateImport?: { fileName: string, importedAt: string }|null
   * }} input
   */
  open({
    result,
    accounts = [],
    matchedAccount = null,
    historyDuplicates = 0,
    historyDuplicatesByAccount = {},
    duplicateImport = null,
  }) {
    this.#pending = result;
    this.#accounts = accounts;
    this.#duplicateImport = duplicateImport;
    this.#historyDuplicates = historyDuplicates;
    this.#historyDuplicatesByAccount = historyDuplicatesByAccount;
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
    this.#elements.ledger.textContent =
      Number.isFinite(result.ledgerBalance) && result.ledgerBalance !== null
        ? `${formatCurrency(result.ledgerBalance, result.account.currency)} em ${formatDate(
            result.ledgerDate,
          )}`
        : 'Não informado pelo extrato';
    this.#elements.charset.textContent = formatCharset(result.metadata);
    this.#elements.remember.checked = true;
    this.#elements.saveRaw.checked = false;
    this.#elements.registerYes.checked = true;
    this.#elements.registerNo.checked = false;
    this.#elements.openingBalance.value = '';
    this.#elements.openingDate.value = defaultOpeningDate(first);
    this.#elements.nickname.value = result.account.name || suggestedNickname(result.account);
    this.#elements.bank.value = result.account.bankCode ?? '';
    this.#elements.branch.value = result.account.branch ?? '';
    this.#elements.accountNumber.value = result.account.accountNumber ?? '';
    this.#elements.currency.value = result.account.currency ?? 'BRL';
    this.#renderAccountOptions(matchedAccount);
    this.#syncAccountFields();
    this.#syncDuplicateMode(duplicateImport);
    this.#renderWarnings(result.warnings ?? [], duplicateImport);

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }

    window.requestAnimationFrame(() => {
      const content = this.#dialog.querySelector('.md-dialog__content');

      if (content) {
        content.scrollTop = 0;
      }

      const target = this.#duplicateImport
        ? this.#elements.openImports
        : this.#elements.accountSelect.value === '__new__'
          ? this.#elements.registerYes
          : this.#elements.accountSelect;
      target.focus({ preventScroll: true });
    });
  }

  /**
   * @param {{ id: string }|null} matchedAccount
   */
  #renderAccountOptions(matchedAccount) {
    const options = this.#accounts
      .filter((account) => !account.archived)
      .map((account) =>
        createOption(account.id, account.displayLabel || account.nickname || account.id),
      );
    options.push(createOption('__new__', 'Nova conta a partir deste extrato'));
    this.#elements.accountSelect.replaceChildren(...options);

    const selected = matchedAccount?.id
      ? this.#accounts.find((account) => account.id === matchedAccount.id)
      : null;

    this.#elements.accountSelect.value = selected?.id ?? '__new__';
  }

  #handleAccountChange = () => {
    this.#syncAccountFields();
  };

  #syncAccountFields() {
    const isNew = this.#elements.accountSelect.value === '__new__';
    const selected = this.#accounts.find(
      (account) => account.id === this.#elements.accountSelect.value,
    );
    const shouldRegister = isNew ? this.#elements.registerYes.checked : true;
    const remember = isNew ? shouldRegister : this.#elements.remember.checked;
    const hasSnapshots = Boolean(selected?.hasSnapshots);
    const showOpening = remember && (isNew || !hasSnapshots);

    this.#elements.accountDecision.hidden = !isNew;
    this.#elements.accountNote.hidden = isNew;
    this.#elements.accountNote.textContent = isNew
      ? ''
      : remember
        ? 'Conta já cadastrada. A importação será adicionada ao saldo e ao histórico desta conta.'
        : 'Conta já cadastrada. Esta importação será aberta apenas nesta sessão e não será salva.';
    this.#elements.newAccount.hidden = !(isNew && shouldRegister);
    this.#elements.openingFields.classList.toggle('is-hidden', !showOpening);
    this.#elements.rememberRow.hidden = isNew;
    this.#elements.remember.disabled = isNew;
    this.#elements.saveRawRow.hidden = !remember;

    if (!remember) {
      this.#elements.saveRaw.checked = false;
    }

    if (isNew && !shouldRegister) {
      this.#elements.historyDuplicates.textContent =
        'Importação temporária — não será comparada ao histórico';
    } else {
      this.#updateHistoryDuplicates(isNew ? null : selected?.id);
    }

    if (isNew) {
      this.#elements.balanceHint.textContent =
        'Use uma data anterior à primeira transação do extrato. Sem saldo inicial, a conta fica marcada como não conciliada.';
    } else if (hasSnapshots) {
      this.#elements.balanceHint.textContent =
        'Esta conta já tem saldo registrado. O saldo do extrato será usado para conciliação.';
    } else {
      this.#elements.balanceHint.textContent =
        'Esta conta ainda não tem saldo. Informe o saldo inicial para calcular o saldo atual.';
    }

    this.#elements.persistenceNote.textContent = !remember
      ? 'Nada será salvo no histórico. O extrato fica disponível apenas nesta sessão.'
      : 'Tudo fica neste navegador. Você pode excluir uma importação ou todos os dados depois.';

    if (isNew) {
      this.#elements.confirm.textContent = shouldRegister
        ? 'Cadastrar conta e abrir painel'
        : 'Abrir painel sem salvar';
    } else {
      this.#elements.confirm.textContent = remember
        ? 'Salvar importação e abrir painel'
        : 'Abrir painel sem salvar';
    }
  }

  /**
   * @param {string|null} accountId
   */
  #updateHistoryDuplicates(accountId) {
    const duplicates = accountId
      ? (this.#historyDuplicatesByAccount[accountId] ?? 0)
      : this.#historyDuplicates;

    this.#elements.historyDuplicates.textContent = !accountId
      ? 'Conta nova — nenhum histórico para comparar'
      : duplicates
        ? `${formatInteger(duplicates)} ${
            duplicates === 1
              ? 'transação já existe no histórico'
              : 'transações já existem no histórico'
          }`
        : 'Nenhuma transação repetida no histórico';
  }

  /**
   * @param {{ fileName?: string, importedAt?: string }|null} duplicateImport
   */
  #syncDuplicateMode(duplicateImport) {
    const duplicate = Boolean(duplicateImport);

    this.#elements.duplicate.hidden = !duplicate;
    this.#elements.form.hidden = duplicate;
    this.#elements.warningsSection.hidden = duplicate;
    this.#elements.saveOptions.hidden = duplicate;
    this.#elements.persistenceNote.hidden = duplicate;
    this.#elements.confirm.hidden = duplicate;

    if (duplicate) {
      this.#elements.duplicateMessage.textContent = `"${
        duplicateImport.fileName ?? 'Este arquivo'
      }" já foi importado nesta conta em ${formatDate(duplicateImport.importedAt)}. Nenhuma transação ou saldo será duplicado.`;
    } else {
      this.#elements.duplicateMessage.textContent = '';
    }
  }

  /**
   * @param {string[]} warnings
   * @param {{ fileName: string, importedAt: string }|null} duplicateImport
   */
  #renderWarnings(warnings, duplicateImport) {
    const list = [...warnings];

    if (duplicateImport) {
      list.unshift(
        `Este arquivo já foi importado como "${duplicateImport.fileName}" em ${formatDate(
          duplicateImport.importedAt,
        )}.`,
      );
    }

    this.#elements.warnings.replaceChildren();

    if (list.length === 0) {
      const item = document.createElement('li');
      item.textContent = 'Nenhum problema encontrado no arquivo.';
      this.#elements.warnings.append(item);
      return;
    }

    for (const warning of list.slice(0, 6)) {
      const item = document.createElement('li');
      item.textContent = warning;
      this.#elements.warnings.append(item);
    }

    if (list.length > 6) {
      const item = document.createElement('li');
      item.textContent = `E mais ${list.length - 6} aviso(s).`;
      this.#elements.warnings.append(item);
    }
  }

  #handleConfirm = () => {
    if (this.#duplicateImport) {
      return;
    }

    const result = this.#pending;
    const isNew = this.#elements.accountSelect.value === '__new__';
    const shouldRegister = isNew ? this.#elements.registerYes.checked : true;
    const remember = isNew ? shouldRegister : this.#elements.remember.checked;
    const saveRawFile = remember && this.#elements.saveRaw.checked;
    const accountId = isNew ? null : this.#elements.accountSelect.value;
    const openingBalance = remember ? parseBalance(this.#elements.openingBalance.value) : null;
    const openingDate = remember ? this.#elements.openingDate.value || null : null;

    if (remember && openingBalance !== null && !openingDate) {
      this.#elements.openingDate.focus();
      this.#elements.openingDate.setAttribute('aria-invalid', 'true');
      return;
    }

    this.#elements.openingDate.removeAttribute('aria-invalid');
    const newAccount =
      isNew && shouldRegister
        ? {
            nickname: this.#elements.nickname.value.trim(),
            bankCode: this.#elements.bank.value.trim(),
            branch: this.#elements.branch.value.trim(),
            accountNumber: this.#elements.accountNumber.value.trim(),
            currency: this.#elements.currency.value.trim().toUpperCase(),
            accountType: result.account.accountType,
          }
        : null;

    this.close();

    if (result) {
      this.#onConfirm({
        result,
        accountId,
        newAccount,
        openingBalance,
        openingDate,
        remember,
        saveRawFile,
      });
    }
  };

  #handleCancel = () => {
    this.close();
    this.#onCancel();
  };

  #handleOpenImports = () => {
    const duplicate = this.#duplicateImport;
    this.close();

    if (duplicate) {
      this.#onOpenImports?.(duplicate);
    }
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
    this.#duplicateImport = null;

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  }

  destroy() {
    this.#elements.confirm.removeEventListener('click', this.#handleConfirm);
    this.#elements.cancel.removeEventListener('click', this.#handleCancel);
    this.#elements.close.removeEventListener('click', this.#handleCancel);
    this.#elements.accountSelect.removeEventListener('change', this.#handleAccountChange);
    this.#elements.registerYes.removeEventListener('change', this.#handleAccountChange);
    this.#elements.registerNo.removeEventListener('change', this.#handleAccountChange);
    this.#elements.remember.removeEventListener('change', this.#handleAccountChange);
    this.#elements.openImports.removeEventListener('click', this.#handleOpenImports);
    this.#dialog.removeEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
  }
}

/**
 * @param {{
 *   charset?: string|null,
 *   declaredCharset?: string|null,
 *   charsetSource?: string|null,
 *   charsetFallback?: boolean
 * }|null|undefined} metadata
 * @returns {string}
 */
function formatCharset(metadata) {
  if (!metadata?.charset) {
    return 'Não informada';
  }

  const label = charsetLabel(metadata.charset);
  const source = metadata.charsetSource ? ` · ${metadata.charsetSource}` : '';

  if (metadata.charsetFallback && metadata.declaredCharset) {
    return `${label} · corrigido (declarado: ${metadata.declaredCharset})`;
  }

  return `${label}${source}`;
}

/**
 * @param {string} charset
 * @returns {string}
 */
function charsetLabel(charset) {
  const labels = {
    'utf-8': 'UTF-8',
    'windows-1252': 'Windows-1252',
    'iso-8859-1': 'ISO-8859-1',
    'us-ascii': 'US-ASCII',
    'utf-16le': 'UTF-16 LE',
    'utf-16be': 'UTF-16 BE',
  };

  return labels[charset] ?? charset;
}

/**
 * @param {string|undefined} isoDate
 * @returns {string}
 */
function defaultOpeningDate(isoDate) {
  if (!isoDate) {
    return '';
  }

  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);

  return toIsoDate(date);
}

/**
 * @param {import('../../core/domain/bank-account.js').BankAccount} account
 * @returns {string}
 */
function suggestedNickname(account) {
  const labels = {
    CHECKING: 'Conta corrente',
    SAVINGS: 'Poupança',
    MONEYMRKT: 'Conta remunerada',
    CREDITLINE: 'Limite de crédito',
    CD: 'Certificado de depósito',
  };
  const mapped = labels[String(account.accountType ?? '').toUpperCase()];

  if (mapped) {
    return mapped;
  }

  return account.accountNumber ? `Conta ${account.accountNumber}` : 'Conta principal';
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
