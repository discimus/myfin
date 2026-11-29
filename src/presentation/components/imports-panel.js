import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger } from '../../core/utils/number.js';

const STATUS_META = {
  success: { label: 'Concluída', tone: 'is-success' },
  temporary: { label: 'Temporária', tone: 'is-neutral' },
  cancelled: { label: 'Cancelada', tone: 'is-neutral' },
  failed: { label: 'Falha', tone: 'is-error' },
  duplicate: { label: 'Duplicada', tone: 'is-warning' },
};

/**
 * Auditoria das importações: sucessos, importações temporárias, falhas,
 * cancelamentos e tentativas bloqueadas por duplicidade.
 */
export class ImportsPanel {
  #elements;
  #onAction;
  #entries = [];
  #accounts = [];
  #filters = { query: '', status: 'all', account: 'all' };

  /**
   * @param {{
   *   elements: {
   *     summary: HTMLElement,
   *     list: HTMLElement,
   *     empty: HTMLElement,
   *     search: HTMLInputElement,
   *     status: HTMLSelectElement,
   *     account: HTMLSelectElement,
   *     clear: HTMLButtonElement
   *   },
   *   onAction: (action: string, entry: Object) => void
   * }} options
   */
  constructor({ elements, onAction }) {
    this.#elements = elements;
    this.#onAction = onAction;
    this.#elements.search.addEventListener('input', this.#handleSearch);
    this.#elements.status.addEventListener('change', this.#handleStatusChange);
    this.#elements.account.addEventListener('change', this.#handleAccountChange);
    this.#elements.clear.addEventListener('click', this.resetFilters);
    this.#elements.list.addEventListener('click', this.#handleListClick);
  }

  /**
   * @param {{
   *   entries: Array<Object>,
   *   accounts: Array<Object>
   * }} input
   */
  setData({ entries = [], accounts = [] }) {
    this.#entries = entries;
    this.#accounts = accounts;
    this.#renderAccountOptions();
    this.render();
  }

  /**
   * @param {string} accountId
   */
  setAccountFilter(accountId) {
    this.#filters.account = accountId || 'all';
    this.#elements.account.value = this.#filters.account;
    this.render();
  }

  render() {
    const filtered = this.#filteredEntries();
    const success = this.#entries.filter((entry) => entry.status === 'success').length;
    const failures = this.#entries.filter((entry) => entry.status === 'failed').length;
    const duplicates = this.#entries.filter((entry) => entry.status === 'duplicate').length;

    this.#elements.summary.textContent = `${formatInteger(this.#entries.length)} ${
      this.#entries.length === 1 ? 'registro' : 'registros'
    } · ${formatInteger(success)} concluída(s) · ${formatInteger(failures)} falha(s) · ${formatInteger(
      duplicates,
    )} duplicada(s)`;

    this.#elements.list.replaceChildren(...filtered.map((entry) => this.#createRow(entry)));
    this.#elements.list.hidden = filtered.length === 0;
    this.#elements.empty.hidden = filtered.length > 0;
    this.#elements.empty.textContent = this.#hasFilters()
      ? 'Nenhum registro encontrado com estes filtros.'
      : 'Nenhuma importação registrada.';
    this.#elements.clear.hidden = !this.#hasFilters();
  }

  #filteredEntries() {
    const query = this.#filters.query.trim().toLowerCase();

    return this.#entries.filter((entry) => {
      if (this.#filters.status !== 'all' && entry.status !== this.#filters.status) {
        return false;
      }

      if (this.#filters.account !== 'all' && entry.accountId !== this.#filters.account) {
        return false;
      }

      if (!query) {
        return true;
      }

      return [entry.fileName, entry.accountLabel, entry.fileHash, entry.message]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }

  /**
   * @param {Object} entry
   * @returns {HTMLElement}
   */
  #createRow(entry) {
    const meta = STATUS_META[entry.status] ?? STATUS_META.failed;
    const row = document.createElement('article');
    row.className = 'md-card md-card--outlined import-log';
    row.dataset.logId = entry.id;

    const top = document.createElement('div');
    top.className = 'import-log__top';
    const status = document.createElement('span');
    status.className = `md-chip import-log__status ${meta.tone}`;
    status.textContent = meta.label;
    const title = document.createElement('h3');
    title.className = 'import-log__title';
    title.textContent = entry.fileName || 'Importação sem nome de arquivo';
    const time = document.createElement('time');
    time.className = 'import-log__time';
    time.dateTime = entry.createdAt;
    time.textContent = formatDateTime(entry.createdAt);
    top.append(status, title, time);

    const subtitle = document.createElement('p');
    subtitle.className = 'import-log__meta';
    subtitle.textContent = buildMeta(entry);

    const numbers = document.createElement('div');
    numbers.className = 'import-log__numbers';
    numbers.append(
      createNumber(`${formatInteger(entry.transactionCount ?? 0)} transações`),
      createNumber(
        entry.duplicateCount
          ? `${formatInteger(entry.duplicateCount)} duplicata(s) no arquivo`
          : 'Sem duplicatas no arquivo',
      ),
    );

    if (entry.historyDuplicateCount) {
      numbers.append(
        createNumber(
          `${formatInteger(entry.historyDuplicateCount)} transação(ões) já no histórico`,
        ),
      );
    }

    if (entry.warningCount) {
      numbers.append(createNumber(`${formatInteger(entry.warningCount)} aviso(s)`));
    }

    if (Number.isFinite(entry.ledgerBalance)) {
      numbers.append(
        createNumber(
          `Saldo do extrato: ${formatCurrency(entry.ledgerBalance, entry.currency ?? 'BRL')}`,
        ),
      );
    }

    if (Number.isFinite(entry.durationMs)) {
      numbers.append(createNumber(`${formatInteger(entry.durationMs)} ms`));
    }

    if (entry.charset) {
      numbers.append(createNumber(`Codificação: ${charsetLabel(entry.charset)}`));
    }

    row.append(top, subtitle, numbers);

    if (entry.message) {
      const message = document.createElement('p');
      message.className = 'import-log__message';
      message.textContent = entry.message;
      row.append(message);
    }

    if (entry.importAvailable === false && entry.status === 'success') {
      const missing = document.createElement('p');
      missing.className = 'import-log__message';
      missing.textContent = 'A importação foi removida do ledger; o registro permanece no log.';
      row.append(missing);
    }

    const actions = document.createElement('div');
    actions.className = 'import-log__actions';

    if (entry.status === 'success' && entry.importAvailable) {
      actions.append(this.#createAction('transactions', entry.id, 'Ver transações'));
    }

    if (entry.status === 'duplicate' && entry.importAvailable) {
      actions.append(this.#createAction('transactions', entry.id, 'Abrir importação existente'));
    }

    if (entry.accountExists && entry.status !== 'success') {
      actions.append(this.#createAction('account', entry.id, 'Abrir conta', 'md-button--text'));
    }

    if (entry.importAvailable && entry.rawFileStored) {
      actions.append(this.#createAction('download', entry.id, 'Baixar OFX', 'md-button--text'));
    }

    if (entry.importAvailable && entry.status === 'success') {
      actions.append(
        this.#createAction('delete', entry.id, 'Excluir importação', 'md-button--text'),
      );
    }

    if (actions.childElementCount > 0) {
      row.append(actions);
    }

    row.dataset.entryStatus = entry.status;
    return row;
  }

  /**
   * @param {string} action
   * @param {string} entryId
   * @param {string} label
   * @param {string} [variant]
   * @returns {HTMLButtonElement}
   */
  #createAction(action, entryId, label, variant = 'md-button--outlined') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `md-button ${variant}`;
    button.dataset.logAction = action;
    button.dataset.logId = entryId;
    button.textContent = label;
    return button;
  }

  #renderAccountOptions() {
    const current = this.#filters.account;
    const options = [createOption('all', 'Todas as contas')];

    for (const account of this.#accounts) {
      options.push(
        createOption(account.id, account.nickname || account.displayLabel || account.id),
      );
    }

    this.#elements.account.replaceChildren(...options);
    const valid = options.some((option) => option.value === current);
    this.#elements.account.value = valid ? current : 'all';
    this.#filters.account = this.#elements.account.value;
  }

  #hasFilters() {
    return (
      Boolean(this.#filters.query) ||
      this.#filters.status !== 'all' ||
      this.#filters.account !== 'all'
    );
  }

  #handleSearch = (event) => {
    this.#filters.query = event.currentTarget.value;
    this.render();
  };

  #handleStatusChange = (event) => {
    this.#filters.status = event.currentTarget.value;
    this.render();
  };

  #handleAccountChange = (event) => {
    this.#filters.account = event.currentTarget.value;
    this.render();
  };

  resetFilters = () => {
    this.#filters = { query: '', status: 'all', account: 'all' };
    this.#elements.search.value = '';
    this.#elements.status.value = 'all';
    this.#elements.account.value = 'all';
    this.render();
  };

  #handleListClick = (event) => {
    const button = event.target.closest('[data-log-action]');

    if (!button) {
      return;
    }

    const entry = this.#entries.find((candidate) => candidate.id === button.dataset.logId);

    if (entry) {
      this.#onAction(button.dataset.logAction, entry);
    }
  };

  destroy() {
    this.#elements.search.removeEventListener('input', this.#handleSearch);
    this.#elements.status.removeEventListener('change', this.#handleStatusChange);
    this.#elements.account.removeEventListener('change', this.#handleAccountChange);
    this.#elements.clear.removeEventListener('click', this.resetFilters);
    this.#elements.list.removeEventListener('click', this.#handleListClick);
  }
}

/**
 * @param {Object} entry
 * @returns {string}
 */
function buildMeta(entry) {
  const parts = [entry.accountLabel || 'Conta não identificada'];

  if (entry.periodFrom || entry.periodTo) {
    parts.push(`${formatDate(entry.periodFrom)} a ${formatDate(entry.periodTo)}`);
  }

  if (entry.fileHash) {
    parts.push(`Hash ${entry.fileHash.slice(0, 12)}…`);
  }

  return parts.join(' · ');
}

/**
 * @param {string} text
 * @returns {HTMLSpanElement}
 */
function createNumber(text) {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

/**
 * @param {string} value
 * @returns {string}
 */
function formatDateTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Data inválida';
  }

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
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
 * @param {string} value
 * @param {string} label
 * @returns {HTMLOptionElement}
 */
function createOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}
