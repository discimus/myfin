# MyFin

Painel financeiro pessoal que roda inteiramente no navegador a partir de extratos `.ofx` e `.qfx`.
Nenhum arquivo é enviado para servidores: parsing, categorização, cálculos, gráficos e
orçamento acontecem localmente.

<p align="center">
  <img src="docs/screenshot-light.png" alt="MyFin no tema claro" width="49%" />
  <img src="docs/screenshot-dark.png" alt="MyFin no tema escuro" width="49%" />
</p>

## Recursos

- Upload por clique ou arrastar/soltar, com validação e mensagens acessíveis.
- Importação de até 20 extratos por vez, agrupados por conta, com falhas parciais, resumo,
  remoção de arquivos antes de importar e opção de sessão temporária em memória.
- Revisão da importação com conta, período, transações, duplicatas e avisos.
- Período selecionável: mês mais recente, mês anterior, últimos 3 meses, tudo ou intervalo
  personalizado.
- Comparação com o período anterior em receitas, despesas e saldo.
- Categorização automática de comerciantes e regras editáveis pelo usuário.
- Aprendizado local por comerciante: ao corrigir uma categoria, transações semelhantes
  passam a ser sugeridas com a mesma categoria, com a origem da decisão visível.
- Sugestões estatísticas só são aplicadas automaticamente com confiança ≥ 95%; abaixo disso,
  a categoria aparece com badge tracejado e um clique confirma.
- Categoria de **Investimentos** para aportes e resgates, fora das despesas, com cartão
  "Investido" e integração ao Sankey.
- Tratamento separado de transferências e estornos, com possibilidade de reclassificação.
- Transferências entre contas cadastradas são reconhecidas automaticamente, inclusive pelos
  dois lados do lançamento, e ficam fora de todos os totalizadores. Transferências de ou para
  contas não cadastradas entram normalmente como receitas ou despesas.
- Ações em lote para incluir ou excluir transações do resumo, com desfazer, total no resumo
  da seleção e indicação de quantas selecionadas estão ocultas pelo filtro atual.
- Abas de **Visão geral**, **Transações**, **Insights** e **Orçamento**.
- Busca, filtros por categoria/tipo, ordenação por coluna e exportação CSV das transações
  filtradas.
- Listagem responsiva: tabela no desktop e lista agrupada por dia no mobile, com seleção em
  lote, categorização inline por menu, atalhos de ação por linha e paginação com 10/20/50
  itens por página.
- Detalhe da transação com edição de categoria, exclusão do resumo e aplicação a transações
  semelhantes.
- Normalização de comerciantes com remoção de CNPJ, parcelas e prefixos de adquirentes,
  melhorando agrupamento e sugestões.
- Insights locais: variação de despesas, maior categoria, comerciante frequente, projeção
  simples do mês em curso, valor investido, taxa de poupança, recorrências (com custo anual e
  próxima data), gastos fora do padrão histórico, transações sem categoria, média diária e
  maior despesa.
- Detecção heurística de despesas recorrentes e possíveis assinaturas, com próximo vencimento.
- Detecção estatística de anomalias por categoria e comerciante usando mediana e MAD.
- Orçamento mensal por categoria, salvo localmente.
- Dados de exemplo com um clique, abrindo o painel direto.
- Persistência opcional da última sessão em IndexedDB e botão para apagar todos os dados
  locais.
- Tema claro e escuro, com preferência do sistema e alternância manual.
- Processamento de OFX SGML e XML, incluindo datas com fuso e entidades como `&amp;`.
- Detecção do charset do arquivo (UTF-8 ou Windows-1252) antes do parsing.
- Design System Material Design 3 com foco visível e suporte a `prefers-reduced-motion`.
- Chart.js e Luxon carregados sob demanda.
- Gráficos de fluxo por dia, distribuição por categoria, evolução mensal (receitas, despesas
  e saldo) e Sankey do dinheiro.
- Roboto variable self-hosted, sem requisições a fontes externas.

## Tecnologias

- JavaScript (ES Modules), HTML e CSS.
- [Vite](https://vite.dev/) para desenvolvimento e build.
- [Chart.js](https://www.chartjs.org/) para gráficos, com
  [chartjs-chart-sankey](https://chartjs-chart-sankey.pages.dev/) para o fluxo do dinheiro.
- [Luxon](https://moment.github.io/luxon/) para datas OFX.
- [Jest](https://jestjs.io/) para testes de domínio, parser, casos de uso e utilitários.
- [Playwright](https://playwright.dev/) para testes dos fluxos críticos no navegador.
- GitHub Actions para lint, testes, cobertura, build e E2E.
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
| `npm run test:e2e`      | Executa os fluxos críticos com Playwright  |

## Estrutura

```text
src/
├── core/
│   ├── domain/          # Transaction, BankAccount, FinancialSummary, categoria e memória de comerciante
│   ├── ports/           # Contratos de parser, repositórios e preferências
│   ├── utils/           # Datas, números, cores e períodos
│   └── errors.js
├── application/
│   └── usecases/        # Parse, classificação, dashboard, relatórios e insights
├── infrastructure/
│   ├── parsers/         # OfxParser e data OFX com Luxon lazy
│   ├── charting/        # ChartBuilder e paleta MD3
│   ├── repositories/    # Repositório em memória
│   ├── storage/         # IndexedDB e preferências locais
│   └── demo/            # Extrato OFX de demonstração
├── presentation/
│   ├── components/      # Tabela, gráficos, dialogs, tabs, snackbar, orçamento
│   ├── presenters/      # Apresentação do resumo e dos gráficos do dashboard
│   ├── views/           # MainView
│   ├── utils/           # Exportação CSV e filtros de transações
│   └── theme.js         # Leitura dos tokens para o Chart.js
└── styles/
    ├── fonts.css        # Roboto variable self-hosted
    └── material3/       # tokens, base e componentes
```

## Arquitetura

O código segue uma separação em camadas:

- **Domínio** não conhece DOM, Chart.js, IndexedDB ou detalhes de arquivo.
- **Aplicação** orquestra casos de uso e depende apenas de portas e entidades.
- **Infraestrutura** implementa parser OFX, IndexedDB, preferências locais, demo e ChartBuilder.
- **Apresentação** renderiza a interface e injeta os casos de uso.

A classificação de transações segue esta precedência:

1. override explícito do usuário;
2. regra personalizada por palavra-chave;
3. memória local de comerciante (correspondência exata ou fuzzy);
4. regra padrão do catálogo;
5. fallback pelo sinal da transação (entrada vira "Outras receitas").

A memória usa uma média posterior bayesiana `(k + 1) / (n + 2)`, onde `k` é o número de
confirmações da categoria vencedora e `n` o total de confirmações do comerciante. Ela só é
aplicada automaticamente com confiança ≥ 95% e amostra mínima; abaixo disso, vira uma
sugestão provisória clicável. Categorias de receita, despesa e investimento não se misturam:
a inferência respeita o sinal e as flags de transferência/estorno. A origem e a confiança da
categoria ficam visíveis no detalhe da transação.

Casos de uso principais:

- `ParseOfxFile`: valida o arquivo, converte registros em entidades e remove duplicatas por
  `FITID`.
- `ClassifyTransactions`: aplica categorias, regras, comerciantes e flags de transferência
  e estorno.
- `BuildDashboard`: filtra o período, compara com a janela anterior e gera relatórios,
  insights e recorrências.
- `DetectRecurring`: identifica possíveis despesas recorrentes por intervalo e estabilidade
  de valor.
- `GenerateInsights`: produz observações neutras e acionáveis.

O parser OFX não usa `DOMParser`: interpreta SGML/XML com expressões regulares e pode ser
testado diretamente no Node.

## Privacidade e armazenamento

- Nenhum dado sai do navegador. Não há backend, login ou sincronização em nuvem.
- A última sessão só é salva se o usuário marcar **“Lembrar este extrato neste navegador”**
  na revisão da importação.
- Sessões usam IndexedDB; categorias, regras, orçamentos e tema usam `localStorage`.
- O botão **Apagar dados locais** remove a sessão salva, categorias personalizadas e
  orçamentos; o tema é mantido.
- Limpar os dados do site no navegador também apaga tudo.

## Limitações atuais

- A importação em lote aceita até 20 arquivos e 50 MB no total por vez.
- O pareamento entre contas usa valor e data com tolerância de 3 dias; transferências com
  descrições fora do padrão podem exigir classificação manual. Transferências externas só
  são ignoradas se o usuário marcar explicitamente “Fora do resumo”.
- A detecção de recorrências é heurística e deve ser tratada como sugestão.
- Valores em moedas diferentes não são convertidos.
- Apenas arquivos OFX são aceitos.

## Design System

Os tokens Material Design 3 ficam em `src/styles/material3/tokens.css`:

- Cores: papéis claros e escuros (`primary`, `surface-container-*`, `error`, `inverse-surface`,
  `scrim`) e extensões semânticas para receita, despesa e paleta de gráficos.
- Tipografia: escala completa (`display`, `headline`, `title`, `body`, `label` ×
  `large/medium/small`) com peso, altura de linha e `letter-spacing`.
- Elevação: `--md-sys-elevation-level0` a `level5`, com aliases de compatibilidade.
- Formas: `--md-sys-shape-corner-*`, de `none` a `full`.
- Estado e movimento: opacidades de state layer, durações e easings oficiais.

Os componentes usam variantes MD3 de card, botões filled/tonal/outlined/text, chips,
segmented buttons, tabs, dialogs, banner, snackbar, progresso linear e indicador circular
indeterminado.

## Higiene do repositório

O mapa de arquivos sensíveis, artefatos gerados e arquivos que devem continuar versionados
está em [docs/repository-hygiene.md](docs/repository-hygiene.md). As regras executáveis
ficam no [`.gitignore`](.gitignore).
