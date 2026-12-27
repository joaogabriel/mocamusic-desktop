# 🎵 Moca Music Desktop

> Aplicativo desktop para baixar músicas do YouTube em formato MP3, construído com Tauri + Next.js.

---

## 🖥️ Sobre o projeto

**Moca Music Desktop** é um app nativo que permite colar um link do YouTube, visualizar as informações do vídeo e baixar o áudio em MP3 diretamente para a pasta de downloads. A interface é simples, minimalista e feita para funcionar no macOS (e Windows).

---

## 🛠️ Stack

| Camada | Tecnologia |
|---|---|
| 🖼️ Frontend | Next.js 16 (App Router, static export) |
| ⚛️ UI | React 19 + Tailwind CSS v4 + Radix UI |
| 🦀 Backend | Tauri v2 + Rust |
| 📥 Download | `yt-dlp` (CLI externo) |
| 🔍 Metadados | `rusty_ytdl` |
| ✅ Validação | Zod v4 + React Hook Form |
| 🧪 Testes | Jest + Testing Library |
| 📦 Pacotes | pnpm |

---

## ⚙️ Pré-requisitos

- [Node.js](https://nodejs.org/) `v26` (use `nvm use`)
- [pnpm](https://pnpm.io/) `v12`
- [Rust](https://www.rust-lang.org/) `1.94+`
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) instalado e disponível no PATH
- [ffmpeg](https://ffmpeg.org/) instalado e disponível no PATH

---

## 🚀 Desenvolvimento

```bash
# Instalar dependências
pnpm install

# Rodar o app Tauri em modo desenvolvimento
pnpm tauri dev

# Rodar apenas o servidor Next.js (sem Tauri)
pnpm dev
```

---

## 📦 Sidecars (yt-dlp, ffmpeg, deno)

Os binários ficam em `src-tauri/binaries/` (não versionados) e são necessários para compilar e rodar o app.

```bash
# macOS (desenvolvimento local): baixa yt-dlp, deno e ffmpeg em versões fixas, com SHA-256 verificado,
# e testa se cada um executa na máquina. Sobrescreve os arquivos existentes em src-tauri/binaries/.
./scripts/download-macos-sidecars.sh
```

No Windows, o CI usa `scripts/download-windows-sidecars.ps1` (versões fixas de yt-dlp e deno, com SHA-256 publicado pelo upstream).
Para atualizar uma versão, troque a versão e o hash no topo do script correspondente.

## 🏗️ Build

```bash
# Build do app Tauri para produção
pnpm tauri build

# Build apenas do Next.js (export estático)
pnpm build
```

---

## 🧪 Testes

```bash
# Rodar testes do frontend (Jest)
pnpm test

# Rodar testes do backend (Rust)
cargo test --manifest-path src-tauri/Cargo.toml
```

A suíte tem três camadas (unitários, integração e E2E). Veja [docs/testes.md](docs/testes.md) para detalhes e como rodar cada uma.

---

## 🔍 Lint

```bash
pnpm lint
```

---

## 🎨 Ícone do app

O ícone é gerado a partir de uma imagem PNG usando o comando:

```bash
pnpm tauri icon ./app-icon.png
```

- Fonte: [flaticon.com](https://www.flaticon.com/)
- Imagens originais: `icons/original/`
- Docs: [Tauri Icons](https://tauri.app/v1/guides/features/icons/)

---

## 🔄 Ciclo de desenvolvimento

### Desenvolvimento

1. Criar uma branch a partir de `develop`
   - Features: `git checkout -b feature/[nome]`
   - Bugfixes: `git checkout -b hotfix/[nome]`

2. Fazer commits seguindo o padrão [Conventional Commits](/.claude/rules/conventional-commits.md):
   - `feat:` para novas funcionalidades
   - `fix:` para correções
   - `perf:` para performance
   - `chore:`, `refactor:`, `docs:` para outros tipos

3. Abrir um PR para `develop` no GitHub para code review

4. Após aprovação, fazer merge do PR

### Release (quando estiver pronto para publicar)

1. Garantir que `develop` está atualizado: `git pull origin develop`

2. Fazer bump da versão (atualiza `package.json`, `Cargo.toml` e `tauri.conf.json`, gera `RELEASE_NOTES.md`):
   ```bash
   pnpm run release patch   # ou minor / major
   git push origin develop  # empurra o commit de versão
   git push origin --tags   # empurra a tag vX.Y.Z
   ```

3. Abrir um PR de `develop` → `main` (ou fazer push direto se preferir)

4. Após merge em `main`, o CI/CD (GitHub Actions) detectará a tag e criará automaticamente:
   - GitHub Release com release notes geradas do `RELEASE_NOTES.md`
   - Build do executável para Windows

> **Nota:** As release notes são geradas automaticamente a partir dos commits desde a última tag, categorizando por tipo (feat, fix, perf, etc.)

---

## Commit prefixes:
feat: → ✨ Novas funcionalidades
fix: → 🐛 Correções
perf: → ⚡ Performance
refactor: → ♻️ Refatoração
docs: → 📝 Documentação
chore: → 🔧 Melhorias internas
Sem prefixo → 📌 Outros

## 📁 Estrutura principal

```
mocamusic-desktop/
├── src/                    # Frontend Next.js
│   ├── app/                # App Router (page, usecases, domain)
│   ├── components/         # Componentes UI (Radix + shadcn)
│   └── lib/                # Utilitários (schema Zod, sanitize)
├── src-tauri/              # Backend Rust + config Tauri
│   └── src/main.rs         # Comandos Tauri (fetch_video_info, download_audio_as_mp3)
└── icons/                  # Ícones do app
```

---

## 📄 Licença

Projeto privado. Todos os direitos reservados.
