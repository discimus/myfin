import { formatDate } from '../../core/utils/date.js';
import { formatCurrency, formatInteger } from '../../core/utils/number.js';

const SOURCE_LABELS = {
  manual: 'Saldo informado',
  'ofx-ledger': 'Saldo do extrato',
  reconciled: 'Saldo conciliado',
};

/**
 * Aba de contas: cartões com saldo atual e histórico de importações.
 */
export class AccountsPanel {
  #elements;
  #onAction;
  #onImportAction;

  /**
   * @param {{
   *   elements: {
   *     summary: HTMLElement,
   *     list: HTMLElement,
   *     empty: HTMLElement,
   *     imports: HTMLElement,
   *     importsEmpty: HTMLElement,
   *     newAccount: HTMLButtonElement
   *   },
   *   onAction: (action: string, accountId: string) => void,
   *   onImportAction: (action: string, importId: string) => void
   * }} options
   */
  constructor({ elements, onAction, onImportAction }) {
    this.#elements = elements;
    this.#onAction = onAction;
    this.#onImportAction = onImportAction;
    this.#elements.newAccount.addEventListener('click', this.#handleNewAccount);
    this.#elements.list.addEventListener('click', this.#handleAccountClick);
    this.#elements.imports.addEventListener('click', this.#handleImportClick);
  }

  /**
   * @param {{
   *   accounts: Array<Object>,
   *   imports: Array<Object>,
   *   selectedAccountId?: string
   * }} input
   */
  setData({ accounts = [], imports = [], selectedAccountId = 'all' }) {
    this.#elements.summary.textContent =
      accounts.length === 0
        ? 'Nenhuma conta salva.'
        : `${formatInteger(accounts.length)} ${
            accounts.length === 1 ? 'conta' : 'contas'
          } · ${formatInteger(imports.length)} ${
            imports.length === 1 ? 'importação' : 'importações'
          }`;
    this.#elements.empty.hidden = accounts.length > 0;
    this.#elements.importsEmpty.hidden = imports.length > 0;
    this.#elements.list.replaceChildren(
      ...accounts.map((account) => this.#createAccountCard(account, selectedAccountId)),
    );
    this.#elements.imports.replaceChildren(
      ...imports.map((record) => this.#createImportRow(record)),
    );
  }

  /**
   * @param {Object} account
   * @param {string} selectedAccountId
   * @returns {HTMLElement}
   */
  #createAccountCard(account, selectedAccountId) {
    const card = document.createElement('article');
    card.className = 'md-card md-card--elevated account-card';
    card.dataset.accountId = account.id;
    const selected = account.id === selectedAccountId;
    const top = document.createElement('div');
    top.className = 'account-card__top';
    const copy = document.createElement('div');
    copy.className = 'account-card__copy';
    const name = document.createElement('h3');
    name.className = 'account-card__name';
    name.textContent = account.nickname || account.displayLabel || 'Conta';
    const meta = document.createElement('p');
    meta.className = 'account-card__meta';
    meta.textContent = accountMeta(account);
    copy.append(name, meta);

    const chip = document.createElement('span');
    chip.className = 'md-chip md-chip--tonal';
    chip.textContent = selected ? 'Selecionada' : 'Conta';
    top.append(copy, chip);

    const balance = document.createElement('div');
    balance.className = 'account-card__balance';
    const amount = document.createElement('strong');
    amount.textContent = formatCurrency(Number(account.balance ?? 0), account.currency);
    amount.className = Number(account.balance) < 0 ? 'amount--expense' : 'amount--income';
    const caption = document.createElement('span');
    caption.textContent = balanceCaption(account);
    balance.append(amount, caption);

    const info = document.createElement('p');
    info.className = 'account-card__info';
    info.textContent = account.lastImportAt
      ? `Última importação em ${formatDate(account.lastImportAt)} · ${
          account.importCount
        } ${account.importCount === 1 ? 'arquivo' : 'arquivos'}`
      : 'Nenhuma importação salva';
    card.append(top, balance, info);

    if (account.snapshot) {
      const snapshot = document.createElement('span');
      snapshot.className = 'md-chip';
      snapshot.textContent = `${SOURCE_LABELS[account.snapshot.source] ?? 'Saldo'} de ${formatDate(
        account.snapshot.date,
      )}: ${formatCurrency(account.snapshot.amount, account.currency)}`;
      card.append(snapshot);
    }

    if (account.reconciliationDelta) {
      const warning = document.createElement('span');
      warning.className = 'md-chip md-chip--warning';
      warning.textContent = `Divergência de ${formatCurrency(
        Math.abs(account.reconciliationDelta),
        account.currency,
      )} no último extrato`;
      card.append(warning);
    }

    const actions = document.createElement('div');
    actions.className = 'account-card__actions';
    actions.append(
      this.#createAction('select', account.id, 'Ver transações'),
      this.#createAction('import', account.id, 'Importar extrato'),
      this.#createAction('snapshot', account.id, 'Ajustar saldo'),
      this.#createAction('edit', account.id, 'Editar'),
      this.#createAction('delete', account.id, 'Excluir', 'md-button--text'),
    );
    card.append(actions);

    return card;
  }

  /**
   * @param {string} action
   * @param {string} accountId
   * @param {string} label
   * @param {string} [variant]
   * @returns {HTMLButtonElement}
   */
  #createAction(action, accountId, label, variant = 'md-button--outlined') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `md-button ${variant}`;
    button.dataset.accountAction = action;
    button.dataset.accountId = accountId;
    button.textContent = label;
    return button;
  }

  /**
   * @param {Object} record
   * @returns {HTMLElement}
   */
  #createImportRow(record) {
    const row = document.createElement('article');
    row.className = 'md-card md-card--outlined import-row';

    const main = document.createElement('div');
    main.className = 'import-row__main';
    const title = document.createElement('h4');
    title.className = 'import-row__title';
    title.textContent = record.fileName || 'Extrato sem nome';
    const meta = document.createElement('p');
    meta.className = 'import-row__meta';
    const period =
      record.periodFrom || record.periodTo
        ? `${formatDate(record.periodFrom)} a ${formatDate(record.periodTo)}`
        : 'Período não informado';
    meta.textContent = `${record.accountLabel ?? 'Conta'} · ${
      record.source === 'legacy' ? 'sessão anterior' : formatDate(record.importedAt)
    } · ${period}`;
    main.append(title, meta);

    const numbers = document.createElement('div');
    numbers.className = 'import-row__numbers';
    const count = document.createElement('span');
    count.textContent = `${formatInteger(record.transactionCount)} transações`;
    const duplicates = document.createElement('span');
    duplicates.textContent = record.duplicateCount
      ? `${formatInteger(record.duplicateCount)} duplicata(s) no arquivo`
      : 'Sem duplicatas no arquivo';
    numbers.append(count, duplicates);

    if (Number.isFinite(record.ledgerBalance) && record.ledgerBalance !== null) {
      const ledger = document.createElement('span');
      ledger.textContent = `Saldo do extrato: ${formatCurrency(
        record.ledgerBalance,
        record.currency,
      )}`;
      numbers.append(ledger);
    }

    const actions = document.createElement('div');
    actions.className = 'import-row__actions';

    if (record.rawFileStored) {
      actions.append(this.#createImportAction('download', record.id, 'Baixar OFX'));
    }

    actions.append(this.#createImportAction('delete', record.id, 'Excluir', 'md-button--text'));
    row.append(main, numbers, actions);
    return row;
  }

  /**
   * @param {string} action
   * @param {string} importId
   * @param {string} label
   * @param {string} [variant]
   * @returns {HTMLButtonElement}
   */
  #createImportAction(action, importId, label, variant = 'md-button--outlined') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `md-button ${variant}`;
    button.dataset.importAction = action;
    button.dataset.importId = importId;
    button.textContent = label;
    return button;
  }

  #handleNewAccount = () => {
    this.#onAction('new', '');
  };

  #handleAccountClick = (event) => {
    const button = event.target.closest('[data-account-action]');

    if (button) {
      this.#onAction(button.dataset.accountAction, button.dataset.accountId);
    }
  };

  #handleImportClick = (event) => {
    const button = event.target.closest('[data-import-action]');

    if (button) {
      this.#onImportAction(button.dataset.importAction, button.dataset.importId);
    }
  };

  destroy() {
    this.#elements.newAccount.removeEventListener('click', this.#handleNewAccount);
    this.#elements.list.removeEventListener('click', this.#handleAccountClick);
    this.#elements.imports.removeEventListener('click', this.#handleImportClick);
  }
}

/**
 * @param {Object} account
 * @returns {string}
 */
function accountMeta(account) {
  const parts = [];

  if (account.bankCode) {
    parts.push(`Banco ${account.bankCode}`);
  }

  if (account.branch) {
    parts.push(`Ag. ${account.branch}`);
  }

  if (account.accountNumber) {
    parts.push(`Conta ${account.accountNumber}`);
  }

  parts.push(account.currency);

  return parts.join(' · ');
}

/**
 * @param {Object} account
 * @returns {string}
 */
function balanceCaption(account) {
  const date = formatDate(account.balanceDate);

  if (account.balanceStatus === 'missing') {
    return 'Saldo não conciliado — informe um saldo inicial';
  }

  if (account.balanceStatus === 'divergent') {
    return `Saldo calculado até ${date} · divergência no último extrato`;
  }

  if (account.balanceStatus === 'reconciled') {
    return `Saldo reconciliado com o extrato até ${date}`;
  }

  return `Saldo com base em lançamento manual até ${date}`;
}
