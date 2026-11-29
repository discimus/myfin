/**
 * Componente de upload com suporte a clique, teclado e arrastar/soltar.
 * A validação do formato fica a cargo do caso de uso.
 */
export class FileInput {
  #input;
  #dropzone;
  #fileNameElement;
  #onSelect;
  #dragDepth = 0;

  /**
   * @param {{
   *   input: HTMLInputElement,
   *   dropzone: HTMLElement,
   *   fileNameElement: HTMLElement|null,
   *   onSelect: (files: File[]) => void
   * }} options
   */
  constructor({ input, dropzone, fileNameElement = null, onSelect }) {
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('O input de arquivo é obrigatório.');
    }

    if (!(dropzone instanceof HTMLElement)) {
      throw new Error('A área de upload é obrigatória.');
    }

    if (typeof onSelect !== 'function') {
      throw new Error('O callback de seleção é obrigatório.');
    }

    this.#input = input;
    this.#dropzone = dropzone;
    this.#fileNameElement = fileNameElement;
    this.#onSelect = onSelect;

    this.#input.addEventListener('change', this.#handleChange);
    this.#dropzone.addEventListener('click', this.#handleDropzoneClick);
    this.#dropzone.addEventListener('dragenter', this.#handleDragEnter);
    this.#dropzone.addEventListener('dragover', this.#handleDragOver);
    this.#dropzone.addEventListener('dragleave', this.#handleDragLeave);
    this.#dropzone.addEventListener('drop', this.#handleDrop);
  }

  #handleChange = () => {
    this.#emit(this.#input.files);
  };

  #handleDropzoneClick = (event) => {
    const target = event.target;

    if (target instanceof Element && target.closest('label, input, button')) {
      return;
    }

    this.#input.click();
  };

  #handleDragEnter = (event) => {
    event.preventDefault();
    this.#dragDepth += 1;
    this.#dropzone.classList.add('is-dragging');
  };

  #handleDragOver = (event) => {
    event.preventDefault();

    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  #handleDragLeave = (event) => {
    event.preventDefault();
    this.#dragDepth = Math.max(0, this.#dragDepth - 1);

    if (this.#dragDepth === 0) {
      this.#dropzone.classList.remove('is-dragging');
    }
  };

  #handleDrop = (event) => {
    event.preventDefault();
    this.#dragDepth = 0;
    this.#dropzone.classList.remove('is-dragging');
    this.#emit(event.dataTransfer?.files ?? null);
  };

  /**
   * @param {FileList|null} files
   */
  #emit(files) {
    const selected = Array.from(files ?? []);

    if (selected.length === 0) {
      return;
    }

    this.setFileName(
      selected.length === 1 ? selected[0].name : `${selected.length} arquivos selecionados`,
    );

    // Permite selecionar o mesmo arquivo novamente após um erro.
    this.#input.value = '';

    this.#onSelect(selected);
  }

  /**
   * @param {string} name
   */
  setFileName(name) {
    if (!this.#fileNameElement) {
      return;
    }

    this.#fileNameElement.textContent = name;
    this.#fileNameElement.hidden = !name;
  }

  /**
   * @param {boolean} busy
   */
  setBusy(busy) {
    this.#input.disabled = busy;
    this.#dropzone.classList.toggle('is-busy', busy);
    this.#dropzone.setAttribute('aria-busy', String(busy));
  }

  reset() {
    this.#input.value = '';
    this.setFileName('');
  }

  destroy() {
    this.#input.removeEventListener('change', this.#handleChange);
    this.#dropzone.removeEventListener('click', this.#handleDropzoneClick);
    this.#dropzone.removeEventListener('dragenter', this.#handleDragEnter);
    this.#dropzone.removeEventListener('dragover', this.#handleDragOver);
    this.#dropzone.removeEventListener('dragleave', this.#handleDragLeave);
    this.#dropzone.removeEventListener('drop', this.#handleDrop);
  }
}
