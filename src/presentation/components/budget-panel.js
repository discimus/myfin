import { EXPENSE_CATEGORIES } from '../../core/domain/category.js';
import { formatCurrency, formatPercent } from '../../core/utils/number.js';
import { endOfMonth, startOfMonth } from '../../core/utils/period.js';

/**
 * Orçamento mensal local por categoria, com progresso e valores restantes.
 */
export class BudgetPanel {
  #list;
  #summary;
  #note;
  #onBudgetChange;
  #data = null;

  /**
   * @param {{
   *   list: HTMLElement,
   *   summary: HTMLElement,
   *   note: HTMLElement,
   *   onBudgetChange: (categoryId: string, value: number) => void
   * }} options
   */
  constructor({ list, summary, note, onBudgetChange }) {
    this.#list = list;
    this.#summary = summary;
    this.#note = note;
    this.#onBudgetChange = onBudgetChange;
    this.#list.addEventListener('change', this.#handleChange);
  }

  /**
   * @param {{
   *   transactions: import('../../core/domain/transaction.js').Transaction[],
   *   budgets: Record<string, number>,
   *   currency: string,
   *   period: { from: string, to: string }
   * }} data
   */
  setData({ transactions, budgets, currency, period }) {
    this.#data = { transactions, budgets, currency, period };
    this.render();
  }

  render() {
    if (!this.#data) {
      return;
    }

    const { transactions, budgets, currency, period } = this.#data;
    const spentByCategory = new Map();

    for (const transaction of transactions) {
      if (!transaction.countsAsExpense) {
        continue;
      }

      const key = transaction.categoryId ?? 'uncategorized';
      spentByCategory.set(key, (spentByCategory.get(key) ?? 0) + Math.abs(transaction.amount));
    }

    const isFullMonth =
      period.from === startOfMonth(period.to) && period.to === endOfMonth(period.to);
    const categories = [...EXPENSE_CATEGORIES].sort((first, second) => {
      const firstRelevant =
        (budgets[first.id] ?? 0) > 0 || (spentByCategory.get(first.id) ?? 0) > 0;
      const secondRelevant =
        (budgets[second.id] ?? 0) > 0 || (spentByCategory.get(second.id) ?? 0) > 0;

      if (firstRelevant !== secondRelevant) {
        return firstRelevant ? -1 : 1;
      }

      return first.label.localeCompare(second.label, 'pt-BR');
    });

    const fragment = document.createDocumentFragment();

    for (const category of categories) {
      fragment.append(
        this.#createRow(
          category,
          spentByCategory.get(category.id) ?? 0,
          budgets[category.id] ?? 0,
          currency,
          isFullMonth,
        ),
      );
    }

    this.#list.replaceChildren(fragment);
    this.#renderSummary(budgets, spentByCategory, currency, isFullMonth);
    this.#note.textContent = isFullMonth
      ? 'Os limites são mensais e ficam salvos apenas neste navegador.'
      : 'Os limites são mensais; o período selecionado não corresponde a um mês completo, então o gasto exibido reflete apenas esse intervalo.';
  }

  #createRow(category, spent, budget, currency, isFullMonth) {
    const row = document.createElement('article');
    row.className = 'budget-item';

    const header = document.createElement('div');
    header.className = 'budget-item__header';
    const label = document.createElement('span');
    label.className = 'budget-item__label';
    label.textContent = category.label;

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'budget-item__input';
    input.min = '0';
    input.step = '10';
    input.inputMode = 'decimal';
    input.placeholder = 'Sem limite';
    input.value = budget > 0 ? String(budget) : '';
    input.dataset.budgetCategory = category.id;
    input.setAttribute('aria-label', `Limite mensal para ${category.label}`);
    header.append(label, input);

    const figures = document.createElement('div');
    figures.className = 'budget-item__figures';
    const spentLabel = document.createElement('span');
    spentLabel.textContent = `Gasto: ${formatCurrency(spent, currency)}`;
    const remaining = document.createElement('span');
    remaining.className =
      budget > 0 && spent > budget
        ? 'budget-item__remaining budget-item__remaining--over'
        : 'budget-item__remaining';

    if (budget > 0 && !isFullMonth) {
      remaining.textContent = `Limite mensal: ${formatCurrency(budget, currency)}`;
    } else if (budget > 0) {
      const rest = budget - spent;
      remaining.textContent =
        rest >= 0
          ? `Restam ${formatCurrency(rest, currency)}`
          : `Excedeu ${formatCurrency(Math.abs(rest), currency)}`;
    } else {
      remaining.textContent = spent > 0 ? 'Gasto sem limite definido' : 'Sem limite definido';
    }

    figures.append(spentLabel, remaining);
    row.append(header, figures);

    if (isFullMonth) {
      const progress = document.createElement('div');
      progress.className = 'budget-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', `Orçamento de ${category.label}`);
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', '100');
      progress.setAttribute(
        'aria-valuenow',
        String(budget > 0 ? Math.round(Math.min(100, (spent / budget) * 100)) : 0),
      );
      const bar = document.createElement('span');
      bar.style.width = `${budget > 0 ? Math.min(100, (spent / budget) * 100) : 0}%`;
      bar.className =
        spent > budget && budget > 0 ? 'budget-progress__bar is-over' : 'budget-progress__bar';
      progress.append(bar);
      row.append(progress);
    }

    return row;
  }

  #renderSummary(budgets, spentByCategory, currency, isFullMonth) {
    const budgetedCategories = Object.entries(budgets).filter(([, value]) => value > 0);

    if (budgetedCategories.length === 0) {
      this.#summary.textContent =
        'Defina um limite mensal para acompanhar quanto ainda resta em cada categoria.';
      return;
    }

    const totalBudget = budgetedCategories.reduce(
      (accumulator, [, value]) => accumulator + value,
      0,
    );
    const totalSpent = budgetedCategories.reduce(
      (accumulator, [categoryId]) => accumulator + (spentByCategory.get(categoryId) ?? 0),
      0,
    );
    const remaining = totalBudget - totalSpent;
    const percent = totalBudget > 0 ? totalSpent / totalBudget : 0;

    if (!isFullMonth) {
      this.#summary.textContent = `Gasto no período: ${formatCurrency(
        totalSpent,
        currency,
      )} · Limites mensais somam ${formatCurrency(
        totalBudget,
        currency,
      )}. Selecione um mês para comparar com o orçamento.`;
      return;
    }

    this.#summary.textContent = `Orçamento: ${formatCurrency(
      totalBudget,
      currency,
    )} · Gasto: ${formatCurrency(totalSpent, currency)} · ${
      remaining >= 0 ? 'Restam' : 'Excedeu'
    } ${formatCurrency(Math.abs(remaining), currency)} (${formatPercent(percent)} do total).`;
  }

  #handleChange = (event) => {
    const input = event.target.closest('[data-budget-category]');

    if (!input) {
      return;
    }

    this.#onBudgetChange(input.dataset.budgetCategory, Number(input.value));
  };

  destroy() {
    this.#list.removeEventListener('change', this.#handleChange);
  }
}
