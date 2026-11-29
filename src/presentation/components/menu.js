let activeMenu = null;

/**
 * Abre um menu MD3 ancorado em um botão. Itens podem ser ações ou seções.
 *
 * @param {{
 *   anchor: HTMLElement,
 *   label?: string,
 *   items: Array<
 *     { type: 'section', label: string } |
 *     { type: 'separator' } |
 *     {
 *       label: string,
 *       value: string,
 *       checked?: boolean,
 *       disabled?: boolean,
 *       role?: 'menuitem'|'menuitemradio'
 *     }
 *   >,
 *   onSelect: (value: string) => void
 * }} options
 * @returns {() => void} função para fechar
 */
export function openMenu({ anchor, label = 'Menu', items, onSelect }) {
  activeMenu?.close(false);

  const menu = document.createElement('div');
  menu.className = 'md-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);

  const buttons = [];

  for (const item of items) {
    if (item.type === 'section') {
      const section = document.createElement('div');
      section.className = 'md-menu__section';
      section.setAttribute('role', 'presentation');
      section.textContent = item.label;
      menu.append(section);
      continue;
    }

    if (item.type === 'separator') {
      const separator = document.createElement('div');
      separator.className = 'md-menu__separator';
      separator.setAttribute('role', 'separator');
      menu.append(separator);
      continue;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-menu__item';
    button.setAttribute('role', item.role ?? 'menuitem');
    button.dataset.value = item.value;
    button.textContent = item.label;

    if (item.role === 'menuitemradio') {
      button.setAttribute('aria-checked', String(Boolean(item.checked)));
    }

    if (item.checked) {
      const check = document.createElement('span');
      check.className = 'md-menu__check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      button.append(check);
    }

    if (item.disabled) {
      button.disabled = true;
      button.setAttribute('aria-disabled', 'true');
    }

    menu.append(button);
    buttons.push(button);
  }

  let closed = false;

  const close = (restoreFocus = false) => {
    if (closed) {
      return;
    }

    closed = true;
    activeMenu = null;
    document.removeEventListener('pointerdown', handleOutside, true);
    window.removeEventListener('resize', handleClose);
    anchor.removeAttribute('aria-expanded');
    menu.remove();

    if (restoreFocus && anchor.isConnected) {
      anchor.focus({ preventScroll: true });
    }
  };

  const handleOutside = (event) => {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) {
      close(false);
    }
  };

  const handleClose = () => close(false);

  menu.addEventListener('click', (event) => {
    const button = event.target.closest('[data-value]');

    if (!button || button.disabled) {
      return;
    }

    const { value } = button.dataset;
    close(true);
    onSelect(value);
  });

  menu.addEventListener('keydown', (event) => {
    const enabled = buttons.filter((button) => !button.disabled);
    const index = enabled.indexOf(document.activeElement);

    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }

    if (event.key === 'Tab') {
      close(true);
      return;
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      return;
    }

    event.preventDefault();
    let next = index;

    if (event.key === 'ArrowDown') next = (index + 1) % enabled.length;
    else if (event.key === 'ArrowUp') next = (index - 1 + enabled.length) % enabled.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;

    enabled[next]?.focus();
  });

  document.body.append(menu);
  anchor.setAttribute('aria-expanded', 'true');

  const anchorRect = anchor.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const left = clamp(anchorRect.left, 8, window.innerWidth - menuRect.width - 8);
  let top = anchorRect.bottom + 4;

  if (top + menuRect.height > window.innerHeight - 8) {
    top = Math.max(8, anchorRect.top - menuRect.height - 4);
  }

  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  document.addEventListener('pointerdown', handleOutside, true);
  window.addEventListener('resize', handleClose);

  activeMenu = { close };
  buttons.find((button) => !button.disabled)?.focus({ preventScroll: true });

  return () => close(false);
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
