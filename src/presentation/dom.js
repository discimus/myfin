/**
 * Cria uma opção de `<select>` sem passar por HTML serializado.
 *
 * @param {string} value
 * @param {string} label
 * @returns {HTMLOptionElement}
 */
export function createOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;

  return option;
}
