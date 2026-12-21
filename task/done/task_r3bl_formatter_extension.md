Task: R3BL Formatter Formatter Extension

# Overview

Replace `esbenp.prettier-vscode` and repo-level npm `prettier` with a minimal,
zero-runtime-npm-dependency VS Code formatter extension (`packages/r3bl-formatter`,
publisher `R3BL`, version `1.0.0`) backed directly by the standalone native Rust `oxfmt`
binary, and bundle it in `r3bl-extension-pack` (`1.6.15` → `1.7.0`).

Observable success criteria:

- `R3BL.r3bl-formatter` registers as a VS Code `DocumentFormattingEditProvider` for
  standalone `oxfmt`'s natively supported languages (`.ts`, `.tsx`, `.js`, `.jsx`,
  `.json`, `.jsonc`, `.md`, `.css`, `.scss`, `.html`, `.vue`, `.yaml`, `.graphql`,
  `.toml`), formatting saved, dirty, and untitled buffers in ~3–5ms while preserving
  cursor position, folds, and undo history.
- Zero npm formatting packages execute in the VS Code Extension Host or in repo build
  scripts (`build.sh`, root `package.json`, `packages/r3bl-theme/package.json`).
- Config discovery finds static JSON/JSONC configs (`.oxfmtrc.json`, `.oxfmtrc.jsonc`,
  `.prettierrc`, `.prettierrc.json`) walking upward from the document through `$HOME`
  (never executing JS/TS configs or workspace `node_modules`).
- When `oxfmt` is not found on the system, the extension offers a least-privilege
  `R3BL: Install / Update Oxfmt Binary` command that downloads a SHA-256-verified
  standalone binary from official `oxc-project/oxc` GitHub Releases strictly into VS
  Code's `context.globalStorageUri/bin/oxfmt` (never touching `~/.local/bin`, global
  `PATH`, or system directories).
- `install.sh` auto-purges `esbenp.prettier-vscode` via `purge_untrusted_extension`.
- Repo formatting uses `.prettierrc` (copied from `~/repos/roc/.prettierrc`) with
  standalone `oxfmt --config .prettierrc`, and full `./build.sh` (including all Jest
  suites) and `./install.sh` succeed cleanly.

# Direction & Guardrails

## Chosen Architecture

Create a standalone extension `packages/r3bl-formatter` following the
`r3bl-opened-editors` / `r3bl-semantic-config` template (TypeScript + webpack + Jest +
`r3bl-common-code` + `R3BL.r3bl-shared` dependency), wired into `r3bl-extension-pack`.

```
VS Code DocumentFormattingEditProvider (saved, dirty, or untitled buffer)
  │
  ├─► 1. Binary Resolver     r3bl-formatter.oxfmtPath ─► PATH ─► ~/.local/bin/oxfmt
  │                          ─► context.globalStorageUri/bin/oxfmt
  │                          (if missing: one-time prompt ─► Install / Update command)
  │
  ├─► 2. Ignore Gate         check real on-disk path against .prettierignore / .gitignore
  │                          (skipped for untitled / unsaved-new files)
  │
  ├─► 3. Config Discovery    walk up from document dir up to & including $HOME
  │                          (with $HOME fallback for files outside $HOME):
  │                          .oxfmtrc.json ─► .oxfmtrc.jsonc ─► .prettierrc
  │                          ─► .prettierrc.json ─► optional r3bl-formatter.configPath
  │
  ├─► 4. Isolated Runner     mkdtemp in os.tmpdir(), write buffer under original basename,
  │                          execFile(oxfmt, ["--write", "--threads=1", "--no-ignore", ...]),
  │                          read output, remove temp dir in finally
  │
  └─► 5. Minimal TextEdit    return [] if unchanged; else trimmed prefix/suffix TextEdit
```

## Ownership Boundaries

- **Binary resolver & self-installer (`packages/r3bl-formatter/src/`)**: Owns
  least-privilege binary lookup (`r3bl-formatter.oxfmtPath` → `PATH` →
  `~/.local/bin/oxfmt` → `context.globalStorageUri/bin/oxfmt`) and Option A GitHub
  Releases installer (Node built-in `fetch`, OS/arch asset mapping, cancellable
  `withProgress`, SHA-256 verification, atomic install into `globalStorageUri/bin/`,
  `oxfmt --version` validation, `Open Releases Page` error fallback).
- **Config & ignore layer (`packages/r3bl-formatter/src/`)**: Owns upward static
  JSON/JSONC config discovery through `$HOME` and real-path `.prettierignore`/`.gitignore`
  gating so `/tmp` temp paths never break workspace config or ignore rules.
- **Isolated format runner (`packages/r3bl-formatter/src/`)**: Owns `os.tmpdir()`
  temp-file round-trip via `execFile`, `--threads=1`, timeout/cancellation handling, and a
  clean transport seam for future `--stdin-filepath` adoption.
- **VS Code provider & UI layer (`packages/r3bl-formatter/src/`)**: Owns
  `DocumentFormattingEditProvider` registration, minimal `TextEdit` diffing,
  `R3BL Formatter` OutputChannel diagnostics, commands
  (`R3BL: Install / Update Oxfmt Binary`, `R3BL: Show Oxfmt Output`), and transient
  feedback via `r3bl-common-code` (`showStatusBarMessage`).
- **Monorepo build & distribution (`script_lib.sh`, `build.sh`, `install.sh`,
  `publish.sh`, `packages/r3bl-extension-pack/`)**: Owns versioning, test-gated `.vsix`
  packaging, cross-editor installation, `esbenp.prettier-vscode` purge, marketplace
  publishing, and repo-wide `oxfmt --config .prettierrc` formatting.

## Invariants & Constraints

- **Supply-chain isolation (zero runtime npm deps)**: Bundle only extension TypeScript,
  `r3bl-common-code`, and Node.js built-ins. Never load workspace `node_modules` or
  execute JS/TS configs (`.prettierrc.js`/`.cjs`/`.mjs`, `oxfmt.config.ts`).
- **Principle of Least Privilege**: Extension-managed downloads write exclusively inside
  `context.globalStorageUri/bin/`. Never mutate `~/.local/bin`, global `PATH`, or system
  package managers (`brew`), and never download binaries silently without explicit user
  action.
- **Integrity-verified downloads**: Option A installer fetches only from official
  `oxc-project/oxc` GitHub Releases over HTTPS, verifies the SHA-256 digest (fail closed
  on mismatch), validates `oxfmt --version` before swapping into place, and cleans up temp
  download artifacts in `finally`.
- **No shell execution**: Always invoke `oxfmt` (and archive extraction helpers if needed)
  via `child_process.execFile` with explicit argument arrays (never `exec` or shell
  interpolation).
- **No workspace temp files**: Temp files live exclusively inside unique `os.tmpdir()`
  directories cleaned up in `finally`, preserving the document's basename/extension so
  `oxfmt` infers the exact parser without triggering workspace file watchers,
  `git status`, `tsc`, or `rust-analyzer`.
- **Low-overhead, cancellable execution**: Pass `--threads=1` for single-file saves; hook
  `vscode.CancellationToken` and a bounded timeout to kill hung child processes.
- **Safe failure modes**: Syntax errors during format-on-save return `[]` cleanly (no
  buffer corruption, no modal popups) with details logged to `R3BL Formatter`
  OutputChannel. Missing binary prompts once per window with `Install Oxfmt` |
  `Configure Path` | `Dismiss`.
- **Lazy activation**: Declare explicit `onLanguage:<id>` activation events for each
  supported language (plus commands) for zero startup cost in Rust-only workspaces.
- **Documentation requirements**: `packages/r3bl-formatter/README.md` (and
  `packages/r3bl-extension-pack/README.md`) must explicitly explain both (1) the npm
  supply-chain security motivation for replacing `prettier-vscode` and (2) how the
  extension adheres to the Principle of Least Privilege via `context.globalStorageUri`
  isolation. No TOC blocks in any `README.md` or `CHANGELOG.md`.

## Explicit Non-Goals & Rejected Traps

- **No `prettier-vscode` fork**: Rejected because replacing `ModuleResolver` and
  `PrettierMainThreadInstance` removes ~90% of upstream code while carrying rebase drag
  and npm dependencies.
- **No global installer / `brew` terminal runner (Option C)**: Rejected as unnecessary
  complexity and a least-privilege violation (users who want a global CLI binary install
  it themselves).
- **No `formatSelection` (range formatting)** and **no `.mdx` support**: Neither is
  supported by standalone `oxfmt` `0.83.0`.
- **No bash shim delegation**: Calling standalone `oxfmt` directly avoids shell overhead,
  cross-platform fragility, and `/tmp` config-lookup mismatch.
- **No `.oxfmtrc.json` required for this repo**: Use standard `.prettierrc` (copied from
  `~/repos/roc/.prettierrc`) passed via `--config .prettierrc`.

## Candidate Files & Modules

- New extension: `packages/r3bl-formatter/` (`package.json`, `tsconfig.json`,
  `webpack.config.js`, `jest.config.js`, `.vscodeignore`, `LICENSE`, `README.md`, icon,
  `src/` modules, `src/__tests__/`).
- Extension pack & docs: `packages/r3bl-extension-pack/package.json`,
  `packages/r3bl-extension-pack/README.md`, `README.md`, `AGENTS.md`, `CHANGELOG.md`.
- Build/install/publish scripts: `script_lib.sh`, `build.sh`, `install.sh`, `publish.sh`.
- Repo formatter migration: `.prettierrc` (copied from `~/repos/roc/.prettierrc`),
  `package.json`, `package-lock.json`, `packages/r3bl-theme/package.json`.

# Implementation Plan

## Phase 1: Scaffold & Implement `r3bl-formatter`

- [x] Scaffold `packages/r3bl-formatter/` metadata, icon, build/webpack/tsconfig/jest
      configs, and `package.json` (settings, commands including
      `r3bl-formatter.formatDocument`, `onLanguage:*` activation events, declarative
      `configurationDefaults` for all 14 supported languages, `R3BL.r3bl-shared` +
      `r3bl-common-code` deps)
- [x] Implement least-privilege binary resolver (`oxfmtPath` → `PATH` →
      `~/.local/bin/oxfmt` → `globalStorageUri/bin/oxfmt`), upward static JSON/JSONC
      config discovery through `$HOME`, and real-path ignore gate
- [x] Implement isolated `os.tmpdir()` `execFile` runner with `--threads=1`, timeout,
      `CancellationToken` abort, and `finally` cleanup
- [x] Implement Option A self-installer (`R3BL: Install / Update Oxfmt Binary`)
      downloading official `oxc-project/oxc` GitHub Release archives with SHA-256
      verification and atomic install into `context.globalStorageUri/bin/`
- [x] Implement `DocumentFormattingEditProvider`, `R3BL: Format Document with Oxfmt`
      command, minimal `TextEdit` diff helper, `R3BL Formatter` OutputChannel diagnostics,
      one-time missing-binary prompt, and extension activation wiring
- [x] Add Jest unit tests covering binary resolution precedence, config discovery (repo +
      `$HOME` + outside-`$HOME` fallback + JS config rejection), ignore gating, installer
      platform mapping & SHA-256 verification, temp-file cleanup on error/cancel, minimal
      edit diffing, manifest `configurationDefaults`/`activationEvents`, and end-to-end
      formatting against local standalone `oxfmt`
- [x] Verify `cd packages/r3bl-formatter && npm run build && npm test` passes cleanly (5
      suites, 34/34 tests pass; 28.4 KiB production bundle, zero third-party runtime deps)
- **Mandatory manual review**:
    - [ ] `packages/r3bl-formatter/package.json`
    - [ ] `packages/r3bl-formatter/tsconfig.json`
    - [ ] `packages/r3bl-formatter/webpack.config.js`
    - [ ] `packages/r3bl-formatter/jest.config.js`
    - [ ] `packages/r3bl-formatter/.vscodeignore`
    - [ ] `packages/r3bl-formatter/LICENSE`
    - [ ] `packages/r3bl-formatter/src/binaryResolver.ts`
    - [ ] `packages/r3bl-formatter/src/configDiscovery.ts`
    - [ ] `packages/r3bl-formatter/src/oxfmtRunner.ts`
    - [ ] `packages/r3bl-formatter/src/installer.ts`
    - [ ] `packages/r3bl-formatter/src/extension.ts`
    - [ ] `packages/r3bl-formatter/src/__tests__/binaryResolver.test.ts`
    - [ ] `packages/r3bl-formatter/src/__tests__/configDiscovery.test.ts`
    - [ ] `packages/r3bl-formatter/src/__tests__/oxfmtRunner.test.ts`
    - [ ] `packages/r3bl-formatter/src/__tests__/installer.test.ts`
    - [ ] `packages/r3bl-formatter/src/__tests__/extension.test.ts`

## Phase 2: Wire Monorepo Scripts, Pack & Docs

- [x] Add `r3bl-formatter` to `script_lib.sh`, `build.sh` (with `npm test`), `install.sh`
      (including `purge_untrusted_extension "esbenp.prettier-vscode"`), and `publish.sh`
- [x] Add `R3BL.r3bl-formatter` to `packages/r3bl-extension-pack/package.json` and bump
      version (`1.6.15` → `1.7.0`)
- [x] Write `packages/r3bl-formatter/README.md` (explicitly documenting npm supply-chain
      security motivation, Principle of Least Privilege via `globalStorageUri`,
      declarative `configurationDefaults`, and `R3BL: Format Document with Oxfmt`), and
      update root `README.md`, `packages/r3bl-extension-pack/README.md`, `AGENTS.md`, and
      `CHANGELOG.md` (zero TOC blocks)
- **Mandatory manual review**:
    - [ ] `script_lib.sh`
    - [ ] `build.sh`
    - [ ] `install.sh`
    - [ ] `publish.sh`
    - [ ] `packages/r3bl-extension-pack/package.json`
    - [ ] `packages/r3bl-formatter/README.md`
    - [ ] `packages/r3bl-extension-pack/README.md`
    - [ ] `README.md`
    - [ ] `AGENTS.md`
    - [ ] `CHANGELOG.md`

## Phase 3: Migrate Repo Tooling Off npm `prettier`

- [x] Add repo-root `.prettierrc` (matching `~/repos/roc/.prettierrc`) and verify diff
      cleanliness with `oxfmt --config .prettierrc --check` across `.ts`, `.js`, `.json`,
      and `.md` files
- [x] Remove `"prettier"` from root `package.json` and `packages/r3bl-theme/package.json`
      (refreshing `package-lock.json` via `npm install --offline`), update
      `format`/`format:check` and `packages/r3bl-theme` `build` scripts to invoke
      standalone `oxfmt --config <root>/.prettierrc`, and update `build.sh` formatting
      hooks (plus `oxfmt` check in `script_lib.sh`)
- [x] Verify `packages/r3bl-theme` rebuilds all 6 themes (1ms, zero diff) and passes
      zero-drift Jest tests (20/20 pass) without npm `prettier`
- **Mandatory manual review**:
    - [ ] `.prettierrc`
    - [ ] `package.json`
    - [ ] `package-lock.json`
    - [ ] `packages/r3bl-theme/package.json`

## Phase 4: Build, Install & End-to-End Verification

- [x] Run `./build.sh` across the full monorepo and verify all compilations, Jest test
      suites, and `.vsix` bundles succeed (`r3bl-formatter-1.0.0.vsix` = 56.44 KB,
      `r3bl-extension-pack-1.7.0.vsix` = 49.54 KB)
- [x] Run `./install.sh` across all 5 detected editors (`code`, `code-insiders`, `codium`,
      `codium-insiders`, `antigravity-ide`), purging `esbenp.prettier-vscode` and
      installing `R3BL.r3bl-formatter` + `R3BL.r3bl-extension-pack`
- [ ] Manually smoke-test formatting in restarted VS Code across saved, dirty, untitled,
      ignored, syntax-error, `R3BL: Format Document with Oxfmt`, and missing-binary
      install flows (removing any stale `"esbenp.prettier-vscode"` entry from your
      `settings.json`)
- **Mandatory manual review**:
    - [ ] Review final `git status` and diff before committing
