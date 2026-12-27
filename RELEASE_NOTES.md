## What's Changed

### ✨ Novas funcionalidades
- adiciona splash screen na inicialização
- adiciona tela de configurações com pasta de destino

### 🐛 Correções
- baixa ffmpeg fixo no script do macOS
- zera os erros e o warning do lint (TD-19)
- mensagens de erro em português e aceita mais URLs do YouTube
- preserva títulos no nome do arquivo e valida entrada do IPC no Rust
- corrige concorrência de downloads e isola o Jest em src
- aceitar o mesmo deep link depois da janela de dedupe
- não reportar sucesso com MP3 antigo no destino

### 📝 Documentação
- atualiza requisito de Rust para 1.94
- atualiza requisitos de Node 25 e Rust 1.90

### 🔧 Melhorias internas
- limpeza de débitos pequenos (TD-15, TD-16, TD-18, TD-22, TD-23, TD-24, TD-27, TD-29)
- remove imports sem uso do rusty_ytdl
- corrige vulnerabilidades do glob e minimatch
- atualiza para Node 26 e pnpm 12
- integra develop na atualização de dependências
- atualiza Tauri para 2.13 e crates Rust
- atualiza deps JS para as versões mais recentes
- atualiza lucide-react para 1.x
- atualiza @testing-library/jest-dom para v7
- atualiza crate sentry para 0.49
- atualiza @sentry/browser para v11
- regenera schemas de permissoes do Tauri
- atualiza Next 16.4 e React 19.3
- alinha plugins JS do Tauri com os crates
- atualiza crates Rust e eleva rust-version para 1.90
- atualiza deps JS dentro dos ranges e Node 25
- ignore claude files

### 📌 Outros
- Merge pull request #31 from joaogabriel/test/suite-integracao-e2e
- Merge pull request #30 from joaogabriel/feat/splash-screen
- Merge pull request #33 from joaogabriel/chore/limpeza-debitos
- Merge pull request #29 from joaogabriel/fix/erros-e-urls
- Merge remote-tracking branch 'origin/develop' into adj/29b
- Merge pull request #28 from joaogabriel/fix/nomes-e-validacao-rust
- Merge pull request #26 from joaogabriel/feat/tela-configuracoes
- Merge pull request #27 from joaogabriel/fix/jest-roots-e-concorrencia
- Merge pull request #32 from joaogabriel/fix/ci-lint-e-sidecars
- Merge remote-tracking branch 'origin/chore/limpeza-debitos' into adj/31
- Merge remote-tracking branch 'origin/fix/erros-e-urls' into adj/33
- Merge remote-tracking branch 'origin/fix/nomes-e-validacao-rust' into adj/29
- Merge remote-tracking branch 'origin/fix/jest-roots-e-concorrencia' into adj/29
- Merge pull request #25 from joaogabriel/fix/debitos-altos
- Merge pull request #24 from joaogabriel/fix/vulnerabilidades
- Merge pull request #23 from joaogabriel/ci/atualiza-actions
- Merge pull request #22 from joaogabriel/worktree-chore-update-deps
- Merge pull request #19 from joaogabriel/dependabot/npm_and_yarn/next-16.2.6
- Merge pull request #21 from joaogabriel/develop
- chore(deps): bump next from 16.1.6 to 16.2.6

