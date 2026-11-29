const FALLBACK_THEME = Object.freeze({
  income: '#146c2e',
  expense: '#ba1a1a',
  palette: ['#006a60', '#4a6267', '#6e5774', '#7d5260', '#7a5900', '#0061a4', '#3f6374', '#8b5000'],
  text: '#3f4947',
  grid: '#bfc9c6',
  tooltipBackground: '#2e3130',
  tooltipText: '#eff1ef',
  surface: '#f1f4f2',
  fontFamily: "'Roboto Variable', 'Roboto', 'Segoe UI', system-ui, sans-serif",
});

/**
 * Lê os tokens CSS do tema atual para alimentar os gráficos.
 * Chart.js precisa de cores concretas, não de custom properties.
 *
 * @returns {{
 *   income: string,
 *   expense: string,
 *   palette: string[],
 *   text: string,
 *   grid: string,
 *   tooltipBackground: string,
 *   tooltipText: string,
 *   surface: string,
 *   fontFamily: string
 * }}
 */
export function readChartTheme() {
  if (typeof document === 'undefined') {
    return { ...FALLBACK_THEME, palette: [...FALLBACK_THEME.palette] };
  }

  const styles = getComputedStyle(document.documentElement);
  const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;

  return {
    income: read('--md-ext-color-income', FALLBACK_THEME.income),
    expense: read('--md-ext-color-expense', FALLBACK_THEME.expense),
    palette: FALLBACK_THEME.palette.map((fallback, index) =>
      read(`--md-ext-color-chart-${index + 1}`, fallback),
    ),
    text: read('--md-sys-color-on-surface-variant', FALLBACK_THEME.text),
    grid: read('--md-sys-color-outline-variant', FALLBACK_THEME.grid),
    tooltipBackground: read('--md-sys-color-inverse-surface', FALLBACK_THEME.tooltipBackground),
    tooltipText: read('--md-sys-color-inverse-on-surface', FALLBACK_THEME.tooltipText),
    surface: read('--md-sys-color-surface-container-low', FALLBACK_THEME.surface),
    fontFamily: read('--md-sys-font-family', FALLBACK_THEME.fontFamily),
  };
}
