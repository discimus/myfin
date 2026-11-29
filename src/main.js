import './styles/fonts.css';
import './styles/main.css';

import { BuildDashboard } from './application/usecases/build-dashboard.js';
import { ClassifyTransactions } from './application/usecases/classify-transactions.js';
import { DetectInternalTransfers } from './application/usecases/detect-internal-transfers.js';
import { GenerateReports } from './application/usecases/generate-reports.js';
import { ParseOfxFile } from './application/usecases/parse-ofx-file.js';
import { PrepareImportBatch } from './application/usecases/prepare-import-batch.js';
import { ChartBuilder } from './infrastructure/charting/chart-builder.js';
import { DEMO_FILE } from './infrastructure/demo/demo-ofx.js';
import { OfxParser } from './infrastructure/parsers/ofx-parser.js';
import { InMemoryTransactionRepository } from './infrastructure/repositories/in-memory-transaction-repository.js';
import { InMemoryLedgerRepository } from './infrastructure/repositories/in-memory-ledger-repository.js';
import { IndexedDbLedgerRepository } from './infrastructure/storage/indexed-db-ledger-repository.js';
import { IndexedDbSessionRepository } from './infrastructure/storage/indexed-db-session-repository.js';
import { LocalPreferencesRepository } from './infrastructure/storage/local-preferences-repository.js';
import { Loader } from './presentation/components/loader.js';
import { ThemeToggle } from './presentation/components/theme-toggle.js';
import { MainView } from './presentation/views/main-view.js';

async function bootstrap() {
  const loaderElement = document.getElementById('app-loader');
  const root = document.getElementById('conteudo');
  const themeButton = document.getElementById('theme-toggle');

  if (!loaderElement || !root || !themeButton) {
    throw new Error('A estrutura HTML da aplicação está incompleta.');
  }

  const loader = new Loader(loaderElement);
  const repository = new InMemoryTransactionRepository();
  const preferencesRepository = new LocalPreferencesRepository();
  const sessionRepository = new IndexedDbSessionRepository();
  const ledgerRepository = new IndexedDbLedgerRepository();
  const demoLedgerRepository = new InMemoryLedgerRepository();
  const demoPreferencesRepository = new LocalPreferencesRepository({ storage: null });
  const temporaryLedgerRepository = new InMemoryLedgerRepository();
  const temporaryPreferencesRepository = new LocalPreferencesRepository({ storage: null });
  const parseOfxFile = new ParseOfxFile({ parser: new OfxParser(), repository });
  const prepareImportBatch = new PrepareImportBatch({ parseOfxFile });
  const classifyTransactions = new ClassifyTransactions();
  const detectInternalTransfers = new DetectInternalTransfers();
  const buildDashboard = new BuildDashboard({
    generateReports: new GenerateReports({ maxPieSlices: 8 }),
  });
  const chartBuilder = new ChartBuilder();
  const view = new MainView({
    root,
    loader,
    parseOfxFile,
    prepareImportBatch,
    classifyTransactions,
    detectInternalTransfers,
    buildDashboard,
    preferencesRepository,
    sessionRepository,
    ledgerRepository,
    demoLedgerRepository,
    demoPreferencesRepository,
    temporaryLedgerRepository,
    temporaryPreferencesRepository,
    chartBuilder,
    demoFile: DEMO_FILE,
  });
  const themeToggle = new ThemeToggle({
    button: themeButton,
    onChange: () => view.onThemeChange(),
  });

  let restored = false;

  try {
    restored = await view.restoreSession();
  } catch (error) {
    console.warn('Não foi possível restaurar a sessão anterior.', error);
  }

  view.init({ restored });
  themeToggle.init();

  // Facilita depuração e testes manuais sem acoplar a lógica ao objeto global.
  if (import.meta.env.DEV) {
    window.__myfin = {
      view,
      repository,
      preferencesRepository,
      sessionRepository,
      ledgerRepository,
      demoLedgerRepository,
      demoPreferencesRepository,
      temporaryLedgerRepository,
      temporaryPreferencesRepository,
      themeToggle,
    };
  }
}

function start() {
  bootstrap().catch((error) => {
    console.error('Falha ao iniciar o MyFin.', error);
    const loader = document.getElementById('app-loader');
    const text = loader?.querySelector('[data-loader-text]');

    if (loader && text) {
      loader.hidden = false;
      text.textContent =
        'Não foi possível iniciar o MyFin. Recarregue a página para tentar novamente.';
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
