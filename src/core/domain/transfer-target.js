const TRANSFER_KEYWORDS = [
  'transferencia',
  'ted',
  'doc',
  'pix',
  'entre contas',
  'mesma titularidade',
];

const BANK_PATTERN = /\bbanco\s*[:.]?\s*([0-9][0-9.\-/]*)/i;
const BRANCH_PATTERN = /\b(?:agencia|ag)\b\s*[:.]?\s*([0-9][0-9.\-/]*)/i;
const ACCOUNT_PATTERN = /\b(?:conta(?:\s+corrente)?|c\/c|cc)\b\s*[:.]?\s*([0-9][0-9.\-/]*)/i;

/**
 * Extrai a conta destino de descrições como
 * "TED Agência: 655 Conta: 35462431-8". Retorna null quando não há uma
 * conta reconhecível; a decisão de classificar como transferência fica em
 * `isTransferCandidate`.
 *
 * @param {string|null|undefined} description
 * @returns {{
 *   bankCode: string|null,
 *   branch: string|null,
 *   accountNumber: string,
 *   raw: string
 * }|null}
 */
export function extractTransferTarget(description) {
  const text = normalizeDescription(description);

  if (!text) {
    return null;
  }

  const accountMatch = ACCOUNT_PATTERN.exec(text);
  const accountNumber = cleanIdentifier(accountMatch?.[1]);

  if (!accountNumber) {
    return null;
  }

  const branch = cleanIdentifier(BRANCH_PATTERN.exec(text)?.[1]);
  const bankCode = cleanIdentifier(BANK_PATTERN.exec(text)?.[1]);

  return {
    bankCode,
    branch,
    accountNumber,
    raw: formatTarget({ bankCode, branch, accountNumber }),
  };
}

/**
 * Só considera transferência quando o OFX já marca o tipo ou quando a
 * descrição tem um termo forte de transferência. Isso evita ignorar uma
 * compra que apenas mencione um número de conta.
 *
 * @param {{ description?: string, type?: string }} transaction
 * @returns {boolean}
 */
export function isTransferCandidate(transaction) {
  const type = String(transaction?.type ?? '')
    .trim()
    .toUpperCase();

  if (type === 'TRANSFER' || type === 'XFER') {
    return true;
  }

  const text = normalizeDescription(transaction?.description);

  return TRANSFER_KEYWORDS.some((keyword) => containsKeyword(text, keyword));
}

/**
 * Compara a conta destino com as contas cadastradas, ignorando a conta de
 * origem. Agência e banco são comparados quando presentes nos dois lados.
 *
 * @param {{
 *   bankCode?: string|null,
 *   branch?: string|null,
 *   accountNumber?: string|null
 * }|null} target
 * @param {Array<{
 *   id?: string,
 *   nickname?: string,
 *   displayLabel?: string,
 *   bankCode?: string,
 *   branch?: string,
 *   accountNumber?: string
 * }>} accounts
 * @param {{ sourceAccountId?: string|null }} [options]
 * @returns {Object|null}
 */
export function matchesRegisteredAccount(target, accounts, { sourceAccountId = null } = {}) {
  const targetAccount = comparableDigits(target?.accountNumber);

  if (!targetAccount || !Array.isArray(accounts)) {
    return null;
  }

  const candidates = accounts.filter((account) => {
    if (!account || account.id === sourceAccountId) {
      return false;
    }

    if (comparableDigits(account.accountNumber) !== targetAccount) {
      return false;
    }

    if (
      target.branch &&
      account.branch &&
      comparableDigits(target.branch) !== comparableDigits(account.branch)
    ) {
      return false;
    }

    if (
      target.bankCode &&
      account.bankCode &&
      comparableDigits(target.bankCode) !== comparableDigits(account.bankCode)
    ) {
      return false;
    }

    return true;
  });

  if (candidates.length === 0) {
    return null;
  }

  return candidates.sort((first, second) => {
    const firstBank = target.bankCode && first.bankCode ? 0 : 1;
    const secondBank = target.bankCode && second.bankCode ? 0 : 1;

    if (firstBank !== secondBank) {
      return firstBank - secondBank;
    }

    const firstBranch = target.branch && first.branch ? 0 : 1;
    const secondBranch = target.branch && second.branch ? 0 : 1;

    return firstBranch - secondBranch;
  })[0];
}

/**
 * @param {Object} target
 * @returns {string}
 */
export function formatTarget(target) {
  const parts = [];

  if (target?.bankCode) {
    parts.push(`Banco ${target.bankCode}`);
  }

  if (target?.branch) {
    parts.push(`Ag. ${target.branch}`);
  }

  parts.push(`Conta ${target.accountNumber}`);

  return parts.join(' · ');
}

/**
 * @param {string|null|undefined} description
 * @returns {string}
 */
function normalizeDescription(description) {
  return String(description ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}:/.-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {string|null|undefined} value
 * @returns {string|null}
 */
function cleanIdentifier(value) {
  const cleaned = String(value ?? '')
    .replace(/[.\-/\s]+$/g, '')
    .trim();

  return cleaned || null;
}

/**
 * @param {string|null|undefined} value
 * @returns {string}
 */
function comparableDigits(value) {
  const digits = String(value ?? '').replace(/\D/g, '');

  return digits.replace(/^0+/, '') || digits;
}

/**
 * @param {string} text
 * @param {string} keyword
 * @returns {boolean}
 */
function containsKeyword(text, keyword) {
  if (!text || !keyword) {
    return false;
  }

  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(text);
}
