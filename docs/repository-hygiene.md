# Higiene do repositório

Mapa dos arquivos que **não devem** ser versionados, dos que são **gerados** e dos que
**precisam** permanecer no Git. As regras executáveis ficam em [`.gitignore`](../.gitignore).

## Arquivos sensíveis — nunca versionar

| Padrão                                       | Motivo                                          |
| -------------------------------------------- | ----------------------------------------------- |
| `.env`, `.env.*`                             | Variáveis de ambiente e segredos locais         |
| `*.local`, `*.local.*`                       | Configurações específicas da máquina            |
| `.npmrc`, `.yarnrc`, `.pnpmrc`, `.netrc`     | Tokens de registry, autenticação e credenciais  |
| `.git-credentials`                           | Credenciais Git em texto puro                   |
| `secrets*.json`, `credentials*.json`         | Chaves de API, tokens e credenciais de serviços |
| `service-account*.json`                      | Credenciais de contas de serviço                |
| `*.pem`, `*.key`, `*.p12`, `*.pfx`           | Chaves privadas e certificados                  |
| `*.jks`, `*.keystore`, `*.truststore`        | Keystores Java                                  |
| `id_rsa`, `id_ed25519`, `*.ppk`              | Chaves SSH                                      |
| `*.log`, `npm-debug.log*` e similares        | Logs que podem conter caminhos, dados e tokens  |
| `.vscode/`, `.idea/`, `.kiro/`, `.opencode/` | Configuração local de editores, IDEs e agentes  |
| `.DS_Store`, `Thumbs.db`, `desktop.ini`      | Metadados de sistema operacional                |
| `*.ofx`, `*.qfx` fora de `tests/fixtures/`   | Extratos reais com dados bancários e pessoais   |

> Se o projeto precisar de configuração compartilhada, versione um exemplo seguro, como
> `.env.example` ou `.npmrc.example`, sem valores reais.

## Arquivos gerados ou desnecessários

| Caminho / padrão                                   | Situação atual | Ação                                           |
| -------------------------------------------------- | -------------- | ---------------------------------------------- |
| `node_modules/`                                    | Gerado         | Ignorado; recriado com `npm install`           |
| `dist/`, `build/`, `out/`                          | Gerado         | Ignorado; recriado com `npm run build`         |
| `coverage/`, `.nyc_output/`                        | Gerado         | Ignorado e removido localmente                 |
| `test-results/`, `playwright-report/`              | Gerado         | Ignorado                                       |
| `.vite/`, `.cache/`, `.eslintcache`                | Cache          | Ignorado                                       |
| `dist/alpine-js/`, `dist/chart-js/`, `dist/luxon/` | Obsoleto       | Bibliotecas vendorizadas substituídas pelo npm |
| `src/css/styles.css`                               | Obsoleto       | Substituído por `src/styles/material3/`        |
| `src/js/myfin.utils.js`                            | Obsoleto       | Substituído por módulos em `src/core/`         |
| `public/assets/tip.png`                            | Não utilizado  | Removido; a dica agora é renderizada em HTML   |
| `assets/`                                          | Movido         | Conteúdo migrado para `public/assets/`         |

## Arquivos que devem ser versionados

| Caminho / arquivo                                                    | Motivo                                 |
| -------------------------------------------------------------------- | -------------------------------------- |
| `package.json`, `package-lock.json`                                  | Dependências e instalação reproduzível |
| `index.html`, `vite.config.js`                                       | Entrada e build da aplicação           |
| `src/`, `tests/`                                                     | Código-fonte e testes                  |
| `public/assets/finance-svgrepo-com.svg`                              | Ícone usado pela interface             |
| `docs/screenshot-light.png`, `docs/screenshot-dark.png`              | Capturas usadas no README              |
| `README.md`                                                          | Documentação principal                 |
| `.editorconfig`, `.gitignore`, `.prettierrc.json`, `.prettierignore` | Padronização do projeto                |
| `eslint.config.js`, `jest.config.cjs`, `babel.config.cjs`            | Qualidade e testes                     |
| `.github/workflows/ci.yml`, `playwright.config.js`                   | Pipeline de CI e testes E2E            |

## Checklist rápido

```bash
# Ver o que está ignorado e o que está pendente
git status --ignored

# Confirmar a regra aplicada a um arquivo
git check-ignore -v .env
git check-ignore -v node_modules

# Verificar se algum segredo entrou no índice
git ls-files | grep -Ei '\.env|secret|credential|\.pem|\.key|\.npmrc'
```

O comando `git ls-files` deve retornar vazio para padrões sensíveis.
