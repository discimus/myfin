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
  #remaining = 0;
  #startedAt = 0;
  #pointerInside = false;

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
    element.addEventListener('pointerenter', this.#handlePointerEnter);
    element.addEventListener('pointerleave', this.#handlePointerLeave);
    element.addEventListener('focusin', this.#handleFocusIn);
    element.addEventListener('focusout', this.#handleFocusOut);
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
    const hasAction = Boolean(actionLabel) && typeof onAction === 'function';
    const resolvedDuration = hasAction ? Math.max(duration, 8000) : duration;

    this.#message.textContent = message;
    this.#actionCallback = onAction;
    this.#action.textContent = actionLabel;
    this.#action.hidden = !hasAction;
    this.#element.hidden = false;

    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }

    if (resolvedDuration > 0) {
      this.#schedule(resolvedDuration);

      if (this.#pointerInside || this.#element.contains(document.activeElement)) {
        this.#pause();
      }
    }
  }

  hide = () => {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }

    this.#remaining = 0;
    this.#element.hidden = true;
    this.#actionCallback = null;
  };

  /**
   * @param {number} duration
   */
  #schedule(duration) {
    this.#remaining = duration;
    this.#startedAt = Date.now();
    this.#timer = setTimeout(() => this.hide(), duration);
  }

  #pause = () => {
    if (!this.#timer) {
      return;
    }

    clearTimeout(this.#timer);
    this.#timer = null;
    this.#remaining = Math.max(0, this.#remaining - (Date.now() - this.#startedAt));
  };

  #resume = () => {
    if (this.#timer || this.#remaining <= 0 || this.#element.hidden) {
      return;
    }

    this.#schedule(this.#remaining);
  };

  #resumeIfIdle = () => {
    if (this.#pointerInside || this.#element.contains(document.activeElement)) {
      return;
    }

    this.#resume();
  };

  #handlePointerEnter = () => {
    this.#pointerInside = true;
    this.#pause();
  };

  #handlePointerLeave = () => {
    this.#pointerInside = false;
    this.#resumeIfIdle();
  };

  #handleFocusIn = () => {
    this.#pause();
  };

  #handleFocusOut = () => {
    this.#resumeIfIdle();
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
    this.#element.removeEventListener('pointerenter', this.#handlePointerEnter);
    this.#element.removeEventListener('pointerleave', this.#handlePointerLeave);
    this.#element.removeEventListener('focusin', this.#handleFocusIn);
    this.#element.removeEventListener('focusout', this.#handleFocusOut);
  }
}
