# Testes

A suíte segue a seção [Testing](https://v2.tauri.app/develop/tests/) da documentação do Tauri v2 e tem três camadas.

| Camada | Onde | Comando | Roda no macOS | Rede / yt-dlp reais |
|---|---|---|---|---|
| Unitários (frontend) | `src/test/*.test.ts(x)` | `pnpm test:unit` | sim | não |
| Unitários (Rust) | `#[cfg(test)] mod tests` em `src-tauri/src/*.rs` | `pnpm test:rust` | sim | não |
| Integração (frontend) | `src/test/integration/` | `pnpm test:integration` | sim | não |
| Integração (Rust) | `src-tauri/src/command_tests.rs` | `pnpm test:rust` | sim | não |
| E2E (WebDriver) | `e2e/` | `pnpm test:e2e` | **não** (Windows/Linux) | não (só caminhos que falham antes da rede) |

`pnpm test` roda todos os testes Jest (unitários + integração). Cobertura: `pnpm test:coverage`
(com pnpm 12, `pnpm test -- --coverage` NÃO repassa a flag; use o script ou `pnpm exec jest --coverage`).

## Unitários

Funções puras, use cases e componentes isolados, com `jest.mock` nos módulos do Tauri. No Rust, testes inline por função.

## Integração do frontend

`src/test/integration/page-flow.integration.test.tsx` renderiza a tela principal (`Page`) com os use cases, o hook
`useDeepLink` e a API JS do Tauri **reais**; só o backend Rust é substituído, via `mockIPC` de
`@tauri-apps/api/mocks` (com `shouldMockEvents: true` para eventos). O helper `tauri-ipc-harness.ts` registra
cada `invoke` e responde por tabela de comandos. Cobre: colar URL → analisar → confirmar nome → baixar, arquivo já
existente, erros do backend e deep link (cold start e com o app aberto).

## Integração do backend (Rust)

`src-tauri/src/command_tests.rs` usa o runtime de teste `tauri::test` (`mock_builder`, `mock_context`,
`noop_assets`, `get_ipc_response`) e chama os comandos reais (`take_pending_deep_link`, `get_log_path`,
`download_audio_as_mp3`) pelo IPC. A pasta de logs é redirecionada para um diretório temporário.
`download_audio_as_mp3` é testado só até a fronteira do sidecar (arquivo existente, caminho inválido): qualquer
caminho que passe do staging executaria o `yt-dlp` real, então fica fora da suíte padrão.

## E2E (tauri-driver + WebdriverIO)

Diretório `e2e/` com `package.json` e lockfile próprios (não pesa no app). O `tauri-driver` **não funciona no
macOS** (não há driver para WKWebView); rode no Windows ou Linux, ou deixe a CI fazer isso.

Pré-requisitos locais (Windows): Rust, `cargo install tauri-driver --locked`, um `msedgedriver` compatível com o
WebView2 instalado no PATH (a CI usa [msedgedriver-tool](https://github.com/chippers/msedgedriver-tool)) e os
sidecars em `src-tauri/binaries/` (veja `.github/workflows/build-test.yml`).

```bash
pnpm --dir e2e install
pnpm test:e2e                 # compila o app em debug (sem bundle) e roda os specs
E2E_SKIP_BUILD=1 pnpm test:e2e  # reaproveita o binário já compilado
```

Na CI: workflow `.github/workflows/e2e.yml` (Windows; manual e em PRs para `develop`; não bloqueante).
