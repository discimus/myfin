const STORAGE_KEY = 'myfin-theme';
const DARK_SURFACE = '#0f1513';
const LIGHT_SURFACE = '#f7faf8';

/**
 * Controla o tema claro/escuro, persistindo a escolha e acompanhando
 * a preferência do sistema enquanto o usuário não escolher manualmente.
 */
export class ThemeToggle {
  #button;
  #onChange;
  #mediaQuery = null;
  #explicit = false;

  /**
   * @param {{ button: HTMLElement, onChange?: (theme: 'light'|'dark') => void }} options
   */
  constructor({ button, onChange }) {
    if (!(button instanceof HTMLElement)) {
      throw new Error('O botão de tema é obrigatório.');
    }

    this.#button = button;
    this.#onChange = onChange;
  }

  init() {
    this.#mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    let stored;

    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }

    this.#explicit = stored === 'light' || stored === 'dark';
    const theme = this.#explicit ? stored : this.#mediaQuery.matches ? 'dark' : 'light';

    this.#apply(theme);

    this.#button.addEventListener('click', this.#handleClick);
    this.#mediaQuery.addEventListener('change', this.#handleSystemChange);
  }

  #handleClick = () => {
    const next = this.currentTheme === 'dark' ? 'light' : 'dark';
    this.#explicit = true;

    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Armazenamento indisponível: mantém a escolha apenas nesta sessão.
    }

    this.#apply(next);
  };

  #handleSystemChange = (event) => {
    if (this.#explicit) {
      return;
    }

    this.#apply(event.matches ? 'dark' : 'light');
  };

  /**
   * @param {'light'|'dark'} theme
   */
  #apply(theme) {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;

    const isDark = theme === 'dark';
    this.#button.setAttribute('aria-pressed', String(isDark));
    this.#button.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
    this.#button.title = isDark ? 'Ativar tema claro' : 'Ativar tema escuro';

    const themeColor = document.querySelector('#theme-color');

    if (themeColor) {
      themeColor.content = isDark ? DARK_SURFACE : LIGHT_SURFACE;
    }

    this.#onChange?.(theme);
  }

  get currentTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  destroy() {
    this.#button.removeEventListener('click', this.#handleClick);
    this.#mediaQuery?.removeEventListener('change', this.#handleSystemChange);
  }
}
