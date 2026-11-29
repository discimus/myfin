# MyFin

Visualizador de extratos `.ofx` que roda inteiramente no navegador. Nenhum arquivo é
enviado para servidores: parsing, cálculos, gráficos e tabela acontecem localmente.

<p align="center">
  <img src="docs/screenshot-light.png" alt="MyFin no tema claro" width="49%" />
  <img src="docs/screenshot-dark.png" alt="MyFin no tema escuro" width="49%" />
</p>

## Recursos

- Upload por clique ou arrastar/soltar, com validação de extensão e mensagens acessíveis.
- Resumo de receitas, despesas e saldo em cards tonais.
- Gráfico de fluxo diário e gráfico de distribuição com alternância entre receitas e despesas.
- Tabela responsiva com data, valor, descrição e tipo de cada transação.
- Tema claro e escuro, com detecção da preferência do sistema e alternância manual.
- Processamento de OFX SGML e XML, incluindo datas com fuso e entidades como `&amp;`.
- Design System Material Design 3 com tokens de cor, tipografia, forma, elevação, estado
  e movimento; foco visível e suporte a `prefers-reduced-motion`.
- Chart.js e Luxon carregados sob demanda, somente depois da importação do extrato.
- Roboto variable self-hosted, sem requisições a fontes externas.

## Tecnologias

- JavaScript (ES Modules), HTML e CSS.
- [Vite](https://vite.dev/) para desenvolvimento e build.
- [Chart.js](https://www.chartjs.org/) para gráficos.
- [Luxon](https://moment.github.io/luxon/) para datas OFX.
- [Jest](https://jestjs.io/) para testes de domínio, parser e casos de uso.
- ESLint e Prettier.

## Como executar

```bash
npm install
npm run dev
```

O Vite abre a aplicação em `http://localhost:5173`.

### Scripts

| Script                  | Descrição                                  |
| ----------------------- | ------------------------------------------ |
| `npm run dev`           | Servidor de desenvolvimento com hot reload |
| `npm run build`         | Build de produção em `dist/`               |
| `npm run preview`       | Pré-visualiza o build de produção          |
| `npm run lint`          | Executa o ESLint                           |
| `npm run lint:fix`      | Corrige problemas automáticos do ESLint    |
| `npm run format`        | Formata o projeto com Prettier             |
| `npm run format:check`  | Verifica a formatação sem alterar arquivos |
| `npm test`              | Executa os testes do Jest                  |
| `npm run test:watch`    | Executa os testes em modo watch            |
| `npm run test:coverage` | Gera relatório de cobertura                |

## Estrutura

```text
src/
├── core/
│   ├── domain/          # Transaction, BankAccount, FinancialSummary
│   ├── ports/           # Contratos de parser e repositório
│   ├── utils/           # Datas, números e cores
│   └── errors.js
├── application/
│   └── usecases/        # ParseOfxFile, GenerateReports
├── infrastructure/
│   ├── parsers/         # OfxParser e data OFX com Luxon lazy
│   ├── charting/        # ChartBuilder e paleta MD3
│   └── repositories/    # Repositório em memória
├── presentation/
│   ├── components/      # Chart, FileInput, Loader, ThemeToggle
│   ├── views/           # MainView
│   └── theme.js         # Leitura dos tokens para o Chart.js
└── styles/
    ├── fonts.css        # Roboto variable self-hosted
    └── material3/       # tokens, base e componentes
```

## Arquitetura

O código segue uma separação em camadas:

- **Domínio** não conhece DOM, Alpine, Chart.js ou detalhes de arquivo.
- **Aplicação** orquestra casos de uso e depende apenas de portas e entidades.
- **Infraestrutura** implementa o parser OFX, o repositório em memória e o ChartBuilder.
- **Apresentação** renderiza a interface e injeta os casos de uso.

O parser OFX não usa `DOMParser`: ele interpreta SGML/XML com expressões regulares e
pode ser testado diretamente no Node. Chart.js e Luxon são importados dinamicamente para
manter o carregamento inicial leve.

## Design System

Os tokens Material Design 3 ficam em `src/styles/material3/tokens.css`:

- Cores: papéis claros e escuros (`primary`, `surface-container-*`, `error`, `inverse-surface`,
  `scrim`) e extensões semânticas para receita, despesa e paleta de gráficos.
- Tipografia: escala completa (`display`, `headline`, `title`, `body`, `label` ×
  `large/medium/small`) com peso, altura de linha e `letter-spacing`.
- Elevação: `--md-sys-elevation-level0` a `level5`, com aliases de compatibilidade.
- Formas: `--md-sys-shape-corner-*`, de `none` a `full`.
- Estado e movimento: opacidades de state layer, durações e easings oficiais.

Os componentes usam variantes MD3 de card (elevated, filled e outlined), botões filled,
tonal, outlined e text, chips, segmented buttons, banner, progresso linear e indicador
circular indeterminado.

## Privacidade

O MyFin não possui backend. Todo o conteúdo do arquivo é lido e processado no navegador,
e nenhuma transação é persistida ou transmitida.

## Higiene do repositório

O mapa de arquivos sensíveis, artefatos gerados e arquivos que devem continuar versionados
está em [docs/repository-hygiene.md](docs/repository-hygiene.md). As regras executáveis
ficam no [`.gitignore`](.gitignore).
