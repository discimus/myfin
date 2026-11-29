/**
 * Paleta fallback dos gráficos. O tema real é lido dos tokens CSS em
 * `presentation/theme.js` e injetado no ChartBuilder.
 */
export const CHART_PALETTE = Object.freeze([
  '#006a60',
  '#4a6267',
  '#6e5774',
  '#7d5260',
  '#7a5900',
  '#0061a4',
  '#3f6374',
  '#8b5000',
]);

export const DEFAULT_CHART_THEME = Object.freeze({
  income: '#146c2e',
  expense: '#ba1a1a',
  palette: CHART_PALETTE,
  text: '#3f4947',
  grid: '#bfc9c6',
  tooltipBackground: '#2e3130',
  tooltipText: '#eff1ef',
  surface: '#f1f4f2',
  fontFamily: "'Roboto Variable', 'Roboto', 'Segoe UI', system-ui, sans-serif",
});
