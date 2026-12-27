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
- chore(deps): bump next from 16.1.6 to 16.2.6

