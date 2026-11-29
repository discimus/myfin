/**
 * Confirmação modal para ações destrutivas do ledger.
 */
export class ConfirmDialog {
  #dialog;
  #elements;
  #onConfirm = null;

  /**
   * @param {{
   *   dialog: HTMLDialogElement,
   *   elements: {
   *     title: HTMLElement,
   *     message: HTMLElement,
   *     cancel: HTMLButtonElement,
   *     accept: HTMLButtonElement
   *   }
   * }} options
   */
  constructor({ dialog, elements }) {
    this.#dialog = dialog;
    this.#elements = elements;
    this.#elements.cancel.addEventListener('click', this.close);
    this.#elements.accept.addEventListener('click', this.#handleAccept);
    this.#dialog.addEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.addEventListener('click', this.#handleBackdropClick);
  }

  /**
   * @param {{
   *   title: string,
   *   message: string,
   *   confirmLabel?: string,
   *   onConfirm: () => void|Promise<void>
   * }} input
   */
  open({ title, message, confirmLabel = 'Confirmar', onConfirm }) {
    this.#onConfirm = onConfirm;
    this.#elements.title.textContent = title;
    this.#elements.message.textContent = message;
    this.#elements.accept.textContent = confirmLabel;

    if (!this.#dialog.open) {
      this.#dialog.showModal();
    }
  }

  #handleAccept = async () => {
    const action = this.#onConfirm;
    this.close();

    if (action) {
      await action();
    }
  };

  #handleNativeCancel = (event) => {
    event.preventDefault();
    this.close();
  };

  #handleBackdropClick = (event) => {
    if (event.target === this.#dialog) {
      this.close();
    }
  };

  close = () => {
    this.#onConfirm = null;

    if (this.#dialog.open) {
      this.#dialog.close();
    }
  };

  destroy() {
    this.#elements.cancel.removeEventListener('click', this.close);
    this.#elements.accept.removeEventListener('click', this.#handleAccept);
    this.#dialog.removeEventListener('cancel', this.#handleNativeCancel);
    this.#dialog.removeEventListener('click', this.#handleBackdropClick);
  }
}
