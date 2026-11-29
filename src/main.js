import './styles/fonts.css';
import './styles/main.css';

import { GenerateReports } from './application/usecases/generate-reports.js';
import { ParseOfxFile } from './application/usecases/parse-ofx-file.js';
import { ChartBuilder } from './infrastructure/charting/chart-builder.js';
import { OfxParser } from './infrastructure/parsers/ofx-parser.js';
import { InMemoryTransactionRepository } from './infrastructure/repositories/in-memory-transaction-repository.js';
import { Loader } from './presentation/components/loader.js';
import { ThemeToggle } from './presentation/components/theme-toggle.js';
import { MainView } from './presentation/views/main-view.js';

function bootstrap() {
  const loaderElement = document.getElementById('app-loader');
  const root = document.getElementById('conteudo');
  const themeButton = document.getElementById('theme-toggle');

  if (!loaderElement || !root || !themeButton) {
    throw new Error('A estrutura HTML da aplicação está incompleta.');
  }

  const loader = new Loader(loaderElement);
  const repository = new InMemoryTransactionRepository();
  const parseOfxFile = new ParseOfxFile({ parser: new OfxParser(), repository });
  const generateReports = new GenerateReports({ maxPieSlices: 8 });
  const chartBuilder = new ChartBuilder();
  const view = new MainView({
    root,
    loader,
    parseOfxFile,
    generateReports,
    chartBuilder,
  });
  const themeToggle = new ThemeToggle({
    button: themeButton,
    onChange: () => view.onThemeChange(),
  });

  view.init();
  themeToggle.init();

  // Facilita depuração e testes manuais sem acoplar a lógica ao objeto global.
  if (import.meta.env.DEV) {
    window.__myfin = { view, repository, themeToggle };
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
