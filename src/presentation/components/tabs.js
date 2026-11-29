/**
 * Tabs MD3 com navegação por teclado e painéis associados.
 */
export class Tabs {
  #buttons;
  #panels;
  #onChange;
  #active;

  /**
   * @param {{
   *   nav: HTMLElement,
   *   panels: Record<string, HTMLElement>,
   *   onChange?: (name: string) => void,
   *   initial?: string
   * }} options
   */
  constructor({ nav, panels, onChange, initial }) {
    if (!(nav instanceof HTMLElement)) {
      throw new Error('A navegação por tabs é obrigatória.');
    }

    this.#buttons = Array.from(nav.querySelectorAll('[role="tab"]'));
    this.#panels = panels;
    this.#onChange = onChange;
    this.#active = initial ?? this.#buttons[0]?.dataset.tab ?? '';

    for (const button of this.#buttons) {
      button.addEventListener('click', this.#handleClick);
      button.addEventListener('keydown', this.#handleKeydown);
    }

    this.setActive(this.#active, { emit: false });
  }

  #handleClick = (event) => {
    const name = event.currentTarget.dataset.tab;

    if (name) {
      this.setActive(name);
    }
  };

  #handleKeydown = (event) => {
    const currentIndex = this.#buttons.indexOf(event.currentTarget);
    let nextIndex;

    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % this.#buttons.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + this.#buttons.length) % this.#buttons.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = this.#buttons.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextButton = this.#buttons[nextIndex];

    if (nextButton?.dataset.tab) {
      this.setActive(nextButton.dataset.tab, { focus: true });
    }
  };

  /**
   * @param {string} name
   * @param {{ emit?: boolean, focus?: boolean }} [options]
   */
  setActive(name, { emit = true, focus = false } = {}) {
    if (!this.#panels[name]) {
      return;
    }

    this.#active = name;

    for (const button of this.#buttons) {
      const selected = button.dataset.tab === name;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;

      if (selected && focus) {
        button.focus();
      }
    }

    for (const [panelName, panel] of Object.entries(this.#panels)) {
      panel.hidden = panelName !== name;
    }

    if (emit) {
      this.#onChange?.(name);
    }
  }

  get active() {
    return this.#active;
  }

  destroy() {
    for (const button of this.#buttons) {
      button.removeEventListener('click', this.#handleClick);
      button.removeEventListener('keydown', this.#handleKeydown);
    }
  }
}
