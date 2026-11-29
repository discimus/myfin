/**
 * Snackbar MD3 para feedback de ações, com ação opcional e fechamento.
 */
export class Snackbar {
  #element;
  #message;
  #action;
  #close;
  #timer = null;
  #actionCallback = null;

  /**
   * @param {{
   *   element: HTMLElement,
   *   message: HTMLElement,
   *   action: HTMLButtonElement,
   *   close: HTMLButtonElement
   * }} options
   */
  constructor({ element, message, action, close }) {
    this.#element = element;
    this.#message = message;
    this.#action = action;
    this.#close = close;
    this.#action.addEventListener('click', this.#handleAction);
    this.#close.addEventListener('click', this.hide);
  }

  /**
   * @param {string} message
   * @param {{
   *   actionLabel?: string,
   *   onAction?: () => void,
   *   duration?: number
   * }} [options]
   */
  show(message, { actionLabel = '', onAction = null, duration = 5000 } = {}) {
    this.#message.textContent = message;
    this.#actionCallback = onAction;
    this.#action.textContent = actionLabel;
    this.#action.hidden = !actionLabel || typeof onAction !== 'function';
    this.#element.hidden = false;

    if (this.#timer) {
      clearTimeout(this.#timer);
    }

    if (duration > 0) {
      this.#timer = setTimeout(() => this.hide(), duration);
    }
  }

  hide = () => {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }

    this.#element.hidden = true;
    this.#actionCallback = null;
  };

  #handleAction = () => {
    const callback = this.#actionCallback;
    this.hide();
    callback?.();
  };

  destroy() {
    this.hide();
    this.#action.removeEventListener('click', this.#handleAction);
    this.#close.removeEventListener('click', this.hide);
  }
}
