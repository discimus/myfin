/**
 * Controla o overlay de carregamento com progresso circular indeterminado.
 */
export class Loader {
  /** @type {HTMLElement} */
  #element;

  /** @type {HTMLElement|null} */
  #textElement;

  /**
   * @param {HTMLElement} element
   */
  constructor(element) {
    if (!(element instanceof HTMLElement)) {
      throw new Error('O elemento do loader é obrigatório.');
    }

    this.#element = element;
    this.#textElement = element.querySelector('[data-loader-text]');
  }

  /**
   * @param {string} [message]
   */
  show(message = 'Processando…') {
    if (this.#textElement) {
      this.#textElement.textContent = message;
    }

    this.#element.hidden = false;
  }

  hide() {
    this.#element.hidden = true;
  }

  get isVisible() {
    return !this.#element.hidden;
  }
}
