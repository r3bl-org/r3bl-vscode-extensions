# Change Log

All notable changes to the R3BL VSCode Extensions will be documented in this file.

The format is based on [Keep a Changelog](http://keepachangelog.com/) and this project
adheres to [Semantic Versioning](http://semver.org/).

## [2026-12-26] - Strict 1:1 Startup Pruning & Missing-Tab Restore Guard

### Package Versions

- **R3BL Task Management**: 1.8.2 → 1.8.3
- **R3BL Extension Pack**: 1.7.2 → 1.7.3

### Changes

- **R3BL Task Management 1.8.3**: Hardened startup reconciliation and tab restore against
  missing files and stale workspace entries
    - Added `pruneOrphanedTaskSpaces()` during `TaskSpaceManager.initialize()` to enforce
      the strict 1:1 `task/*.md` contract on startup (pruning missing-`taskFile` entries,
      cleaning `taskSpaceStackIds`, reconciling `activeTaskSpaceId`, and pruning scoped
      jump points after initializing `jumpPointsManager` first)
    - Updated `openSingleTab()` and `diffSwitchToTaskSpace()` to surface a status-bar
      warning (`Skipped N missing file(s) on restore`) instead of failing silently
    - Added in-memory `incompleteRestoreTaskSpaceId` guard in `captureOutgoingActiveTabs()`
      so leaving a partially or totally un-restorable Task Space untouched does not clobber
      saved tabs, cleared synchronously in `onDidChangeTabs` (pre-debounce), in
      `updateTaskSpaceTabs()`, and on every `activeTaskSpaceId` transition
- **R3BL Extension Pack 1.7.3**: Bumped extension pack version to include
  `r3bl-task-management` 1.8.3

## [2026-12-24] - Use Exact Task Filename as Single Source of Truth

### Package Versions

- **R3BL Task Management**: 1.8.1 → 1.8.2
- **R3BL Extension Pack**: 1.7.1 → 1.7.2

### Changes

- **R3BL Task Management 1.8.2**: Eliminated divergence between task filenames and UI
  display names by dropping `TaskSpace.name` and using `path.basename(taskFile)` directly
  everywhere
    - Removed `TaskSpace.name` from `types.ts` and made `taskFile: string` required; UI
      labels, status bar, Jump Points, and prompts all display the exact `.md` filename
      (e.g., `task_release_0_8_0_plan.md`) with zero string mangling
    - Removed redundant `| <filename>.md` suffix from QuickPick descriptions and fixed
      singular/plural tab counts (`1 tab` vs `2 tabs`)
    - Updated `renameTaskSpace()` to rename the actual `task/*.md` file on disk and update
      saved tab references atomically (watcher-safe with rollback on error)
    - Simplified `createTaskSpaceFromFile()` and Dashboard creation flows to operate
      directly on `task/*.md` filenames via `normalizeTaskFileName()` (preserving `-`,
      `_`, `.` without forced `task_` prefixing)
    - Added automatic `v6.0 → v7.0` migration in `Storage.migrateIfNeeded()` to scrub
      legacy `"name"` fields from existing `.vscode/task-spaces.json` files
- **R3BL Extension Pack 1.7.2**: Bumped extension pack version to include
  `r3bl-task-management` 1.8.2

## [2026-12-23] - Recommend R3BL Patched Fonts in Theme & Extension Pack Docs

### Package Versions

- **R3BL Theme**: 1.1.8 → 1.1.9
- **R3BL Extension Pack**: 1.7.0 → 1.7.1

### Changes

- **R3BL Theme 1.1.9**: Added `### Recommended Fonts` section to README recommending
  [R3BL Patched Fonts](https://github.com/r3bl-org/r3bl-patched-fonts)
  (`Julia Nerd Font R3BL` and `Fantasque Sans Nerd Font R3BL`, SIL OFL 1.1) with one-line
  Linux/macOS installer and `settings.json` font configuration snippet
- **R3BL Extension Pack 1.7.1**: Added `### Recommended Fonts` section to extension pack
  and repository READMEs linking `r3bl-org/r3bl-patched-fonts`

## [2026-12-21] - Add R3BL Formatter & Migrate Off npm Prettier

### Package Versions

- **R3BL Formatter**: New extension (`1.0.0`)
- **R3BL Extension Pack**: 1.6.15 → 1.7.0

### Changes

- **R3BL Formatter 1.0.0**: New zero-runtime-npm-dependency VS Code formatter extension
  powered by the Oxc project's standalone native Rust `oxfmt` binary
    - Eliminates npm supply-chain attack surfaces from unsandboxed JS formatters
      (`esbenp.prettier-vscode`) by never loading workspace `node_modules` or executable
      JS/TS configs (`.prettierrc.js`/`.cjs`/`.mjs`, `oxfmt.config.ts`)
    - Formats 14 natively supported languages (`javascript`, `javascriptreact`,
      `typescript`, `typescriptreact`, `json`, `jsonc`, `markdown`, `css`, `scss`, `html`,
      `vue`, `yaml`, `graphql`, `toml`) via isolated `os.tmpdir()` buffers with minimal
      `TextEdit` diffing that preserves cursor position, folds, and undo history
    - Discovers static JSON/JSONC configs (`.oxfmtrc.json`, `.oxfmtrc.jsonc`,
      `.prettierrc`, `.prettierrc.json`) walking upward through `$HOME`, and respects
      `.prettierignore` / `.gitignore` against the real on-disk path
    - Adds least-privilege `R3BL Formatter: Install / Update Oxfmt Binary` command that
      downloads a SHA-256-verified official `oxc-project/oxc` GitHub Release binary
      strictly into VS Code's private `context.globalStorageUri/bin/` directory (never
      touching `~/.local/bin` or global `PATH`)
    - Contributes declarative `configurationDefaults` setting `R3BL.r3bl-formatter` as the
      soft default formatter for all 14 supported languages without ever writing to user
      `settings.json`
    - Adds `R3BL Formatter: Format Document` (`r3bl-formatter.formatDocument`) command for
      direct formatting when multiple formatters are installed, plus one-time
      missing-binary prompt and `R3BL Formatter` Output panel diagnostics

- **R3BL Extension Pack 1.7.0**: Added `R3BL.r3bl-formatter` to `extensionPack`

- **Monorepo Tooling**: Replaced npm `prettier` with standalone
  `oxfmt --config .prettierrc`
    - Added repo-root `.prettierrc`, removed `"prettier"` from root `package.json` and
      `packages/r3bl-theme/package.json`, and migrated `build.sh` and `r3bl-theme` build
      scripts to standalone `oxfmt`
    - Updated `install.sh` to auto-purge `esbenp.prettier-vscode` alongside
      `nicholashsiang.vscode-opened-editors`

## [2026-12-20] - Update Extension Icons to Canonical R3BL Cube Logo

### Package Versions

- **R3BL Shared**: 1.0.2 → 1.0.3
- **R3BL Theme**: 1.1.7 → 1.1.8
- **R3BL Auto Insert Copyright**: 1.3.5 → 1.3.6
- **R3BL Semantic Config**: 1.5.0 → 1.5.1
- **R3BL Task Management**: 1.8.0 → 1.8.1
- **R3BL Copy Selection Path and Range**: 1.5.1 → 1.5.2
- **R3BL Fuzzy Search**: 1.4.5 → 1.4.6
- **R3BL Opened Editors**: 1.0.2 → 1.0.3
- **R3BL Extension Pack**: 1.6.14 → 1.6.15

### Changes

- **All 9 Extensions**: Updated extension icon to the canonical
  `r3bl-logo-cube-with-white-inner-outline.png` (`512×512`) for crisp visibility on both
  light and dark themes across VS Code Marketplace, Open VSX, and IDE sidebars
    - Replaced outdated `r3bl-cube-logo.png` (and unused
      `packages/r3bl-theme/r3bl-cube-logo.svg`) with the synced canonical cube icon
      featuring crisp `#ffffff` inner face seams and clean geometry
    - Updated `packages/r3bl-fuzzy-search/src/searchPanel.ts` webview panel icon path to
      `r3bl-logo-cube-with-white-inner-outline.png`
    - Rewrote `packages/r3bl-theme/.vscodeignore` as a clean denylist excluding build,
      test, and screenshot directories (`dist/`, `images/`, `src/`, `jest.config.js`)

## [2026-12-14] - Simplify Bundled Skills to Task-Management Tier Only

### Package Versions

- **R3BL Task Management**: 1.7.4 → 1.8.0
- **R3BL Extension Pack**: 1.6.13 → 1.6.14

### Changes

- **R3BL Task Management 1.8.0**: Narrowed bundled `.agents/skills/` templates from 26
  skills (42 files) to the 3 task-management skills (`r3bl-task`, `audit-task`,
  `fix-issue`)
    - Established a 3-tier skill model: Tier 1 extension-synced task-management skills
      (`r3bl-task`, `audit-task`, `fix-issue` in `.agents/skills/`), Tier 2 machine-global
      skills (`~/.gemini/antigravity-cli/skills/`), and Tier 3 repo-local skills
      (`<workspace>/.agents/skills/` without `R3BL-MANAGED-SKILL`)
    - Updated `codingAgentIntegration.test.ts` frontmatter and marker tests to assert
      exact bundled skill directories (`audit-task`, `fix-issue`, `r3bl-task`) and 3
      markdown files
    - Updated `AGENTS.md`, `packages/r3bl-task-management/README.md`,
      `packages/r3bl-extension-pack/README.md`, and `package.json` descriptions

- **R3BL Extension Pack 1.6.14**: Pack version update for `r3bl-task-management` 1.8.0

## [2026-12-14] - Refine `[RAII]` Drop Guard vs. Pattern Rules in Bundled Skills

### Package Versions

- **R3BL Task Management**: 1.7.3 → 1.7.4
- **R3BL Extension Pack**: 1.6.12 → 1.6.13

### Changes

- **R3BL Task Management 1.7.4**: Updated bundled `write-documentation`,
  `design-philosophy`, and `concurrency-safety` skills, and added dirty-skill overwrite
  prompt on manual sync
    - **Manual skill sync** (`syncCodingAgentSkillsManual`): Added a modal confirmation
      prompt (`Overwrite`) when `Task Management: Sync Coding Agent Skills` encounters
      skills with uncommitted git changes, while keeping automatic startup and
      task-creation sync non-interactive (skipping dirty skills with a status bar warning)
    - **`write-documentation`** (`SKILL.md`): Expanded the `[RAII]` natural prose guidance
      to cover the `an [RAII]` indefinite article rule and distinguish guard/handle types
      (`via an [RAII] drop guard`) from non-guard domain objects
      (`via the [RAII] pattern`); updated pedagogical link examples to match number
      (`when the guard goes out of scope`)
    - **`design-philosophy`** (`SKILL.md` and `patterns.md`): Qualified `RAII acquisition`
      → `RAII guard acquisition` and `RAII setup` → `RAII guard setup`
    - **`concurrency-safety`** (`SKILL.md`): Qualified `Unit Structs for RAII` →
      `Unit Structs for RAII Guards`

- **R3BL Extension Pack 1.6.13**: Pack version update for `r3bl-task-management` 1.7.4

## [2026-12-14] - Fix `[RAII]` Prose Grammar in `write-documentation` Skill

### Package Versions

- **R3BL Task Management**: 1.7.2 → 1.7.3
- **R3BL Extension Pack**: 1.6.11 → 1.6.12

### Changes

- **R3BL Task Management 1.7.3**: Updated bundled `write-documentation` skill (`SKILL.md`
  and `link-patterns.md`)
    - Replaced ungrammatical `via [RAII]` phrasing with `via an [RAII] drop guard` across
      examples and updated the `[RAII]` natural prose rule to disallow bare `via [RAII]`
      without a guard/pattern noun

- **R3BL Extension Pack 1.6.12**: Pack version update for `r3bl-task-management` 1.7.3

## [2026-12-13] - Update `check-test-coverage`, `write-documentation`, & `design-philosophy` Skills

### Package Versions

- **R3BL Task Management**: 1.7.1 → 1.7.2
- **R3BL Extension Pack**: 1.6.10 → 1.6.11

### Changes

- **R3BL Task Management 1.7.2**: Updated bundled `check-test-coverage`,
  `write-documentation`, and `design-philosophy` skills
    - **`check-test-coverage`** (`SKILL.md` and `examples.md`): Promoted targeted
      `cargo-llvm-cov` execution and AST-model intersection into the core audit workflow
      (6-step workflow, Step 5) with a static-only fallback when `cargo-llvm-cov` is
      unavailable; flipped invocation priority to portable `cargo llvm-cov test` commands
      (with repo wrappers like `fish run.fish cov` as optional shortcuts); removed
      hardcoded repository script and crate names (`check.fish`, `r3bl_tui`,
      `tui/src/...`)
    - **`write-documentation`** (`SKILL.md`): Clarified pedagogical acronym link styling
      (plain-text `[RAII]` for design patterns vs backticked ``[`SemVer`]`` for spec
      identifiers) and added natural prose usage rules for `[RAII]`
    - **`design-philosophy`** (`SKILL.md` and `patterns.md`): Refined transparent sum-type
      error-enum guidance to unite flat atomic leaf error structs instead of nesting enums
      inside enums (avoiding unreachable variants)

- **R3BL Extension Pack 1.6.11**: Pack version update for `r3bl-task-management` 1.7.2

## [2026-12-13] - Refine `code-review` Skill with Single-Screen Item-Level Chunk-lets

### Package Versions

- **R3BL Task Management**: 1.7.0 → 1.7.1
- **R3BL Extension Pack**: 1.6.9 → 1.6.10

### Changes

- **R3BL Task Management 1.7.1**: Updated bundled `code-review` skill
  (`templates/skills/code-review/SKILL.md`) to prevent multi-page diff dumps
    - Enforced a single-screen line budget (`~30–70` lines target, `~90` lines hard
      ceiling) and AST item-level chunk-let splitting (`//!` doc sections + imports,
      individual `pub fn`/macros, `struct`/`enum` + `impl`, error types, `mod constants`,
      and single `#[test]` functions)
    - Replaced scrambled raw `git diff` hunks on reordered or brand-new files with clean
      per-item diffs/snippets and explicit `modified in place` / `brand-new` /
      `moved unchanged` / `moved + modified` summaries
    - Standardized two-level `File F of M (Part c of k)` progress headings with line-range
      links, once-per-file `antigravity-ide <file_path>` invocation, and incremental
      per-file task checklist check-offs

- **R3BL Extension Pack 1.6.10**: Pack version update for `r3bl-task-management` 1.7.1

## [2026-12-13] - Bundle Unified `.agents/skills/` & Standardize on `AGENTS.md`

### Package Versions

- **R3BL Task Management**: 1.6.0 → 1.7.0
- **R3BL Copy Selection Path and Range**: 1.5.0 → 1.5.1
- **R3BL Fuzzy Search**: 1.4.4 → 1.4.5
- **R3BL Extension Pack**: 1.6.8 → 1.6.9

### Changes

- **R3BL Task Management 1.7.0**: Consolidated 26 reusable coding agent skills into the
  extension and standardized exclusively on `AGENTS.md` and `.agents/skills/`
    - Bundled 26 unified skills (42 files) under `templates/skills/`, tagged with a
      searchable `<!-- R3BL-MANAGED-SKILL: Canonical source in r3bl-vscode-extensions -->`
      provenance comment (including the modernized `/r3bl-task` skill reading
      `.vscode/task-spaces.json` tabs/Task Stack head and `.vscode/jump-points.json` jump
      points, plus workflow and Rust engineering skills)
    - Replaced legacy `.agent/commands/r3bl-task.md` single-file copying and modal install
      prompt with workspace-scoped, project-aware default-on SHA-256 directory sync
      (triggers when `AGENTS.md`, `.agents/`, `task/`, or `.vscode/task-spaces.json`
      exists, or when creating a Task Space)
    - Added `r3bl-task-management.autoSyncAgentSkills` setting (default `true`; set
      `false` in `.vscode/settings.json` to opt out), retitled manual command to
      `R3BL Task Management: Sync Coding Agent Skills`, added git dirty-tree guard to
      prevent clobbering uncommitted local skill edits, and auto-removed clean legacy
      `.agent/commands/r3bl-task.md`
    - Fixed `task/` non-task file exclusion across `getTaskFiles()`, `handleFileCreate()`,
      and `promptTaskSpaceDetails()` using shared `["AGENTS.md", "README.md"]` list
      (dropped `CLAUDE.md` and `GEMINI.md`)
    - Added Jest unit tests in `src/__tests__/codingAgentIntegration.test.ts` including
      `js-yaml` frontmatter validation and `R3BL-MANAGED-SKILL` marker verification across
      all bundled skill files (73/73 tests passing in `r3bl-task-management`)
    - Updated `package.json` keywords, `README.md`, and `AGENTS.md` for `AGENTS.md` and
      LLM coding agents (`agy-cli`), and removed obsolete legacy install screenshots

- **R3BL Copy Selection Path and Range 1.5.1**: Standardized `package.json` keywords and
  `README.md` on `AGENTS.md` and LLM coding agents (`agy-cli`)

- **R3BL Fuzzy Search 1.4.5**: Standardized `README.md` on LLM coding agents (`agy-cli`)

- **R3BL Extension Pack 1.6.9**: Standardized `package.json` keywords and `README.md` on
  `AGENTS.md`, `.agents/skills/`, and `agy-cli`; pack version update for
  `r3bl-task-management` 1.7.0, `r3bl-copy-selection-path-and-range` 1.5.1, and
  `r3bl-fuzzy-search` 1.4.5

## [2026-12-08] - Rename Interactive Search Command to Fuzzy Search

### Package Versions

- **R3BL Fuzzy Search**: 1.4.3 → 1.4.4
- **R3BL Extension Pack**: 1.6.7 → 1.6.8

### Changes

- **R3BL Fuzzy Search 1.4.4**: Renamed Command Palette title for
  `r3bl-fuzzy-search.searchInFiles` from `R3BL: Interactive Search` to
  `R3BL: Fuzzy Search`
- **R3BL Extension Pack 1.6.8**: Pack version update for `r3bl-fuzzy-search` 1.4.4

## [2026-12-02] - Improve R3BL 2027 Breadcrumbs & Sticky Scroll Contrast

### Package Versions

- **R3BL Theme**: 1.1.6 → 1.1.7
- **R3BL Extension Pack**: 1.6.6 → 1.6.7

### Changes

- **R3BL Theme 1.1.7**: Improved visual separation between breadcrumbs, sticky scroll, and
  the editor canvas in `R3BL 2027 Theme` (and `R3BL 2027 Theme (No Italic)`), and
  refreshed theme screenshots
    - Deepened `breadcrumb.background` (`#16171f` → `#07080b`) and tinted
      `breadcrumb.foreground` (`#cdd6f4cc` → `#b5a270`) for clear contrast against the
      sticky scroll header
    - Set `editorStickyScroll.background` to `#121219` (matching the sidebar mantle tier)
      and `editorStickyScroll.shadow` to `#00000073` for a crisp yet subtle drop shadow
      above the `#16171f` editor canvas
    - Updated `r3bl-2027-theme.png`, `r3bl-2026-theme.png`, and `r3bl-theme.png` in
      `packages/r3bl-theme/images/`

- **R3BL Extension Pack 1.6.7**: Pack version update for `r3bl-theme` 1.1.7

## [2026-12-02] - Refresh R3BL Theme Screenshots with Lossless PNGs

### Package Versions

- **R3BL Theme**: 1.1.5 → 1.1.6
- **R3BL Extension Pack**: 1.6.5 → 1.6.6

### Changes

- **R3BL Theme 1.1.6**: Replaced README screenshots with crisp, lossless PNG captures
    - Replaced `r3bl-2027-theme.jpg`, `r3bl-2026-theme.jpg`, and `r3bl-theme.jpg` with
      lossless `r3bl-2027-theme.png`, `r3bl-2026-theme.png`, and `r3bl-theme.png` images
      accurately showing each theme's current palette, semantic highlighting, active
      bracket guides, bundled R3BL 2027 Icons, and pill-tinted inlay hints
    - Updated image URLs and captions in `packages/r3bl-theme/README.md`

- **R3BL Extension Pack 1.6.6**: Pack version update for `r3bl-theme` 1.1.6

## [2026-12-02] - Switch Opened Editors Popup to MRU Order (`Alt+E`)

### Package Versions

- **R3BL Opened Editors**: 1.0.1 → 1.0.2
- **R3BL Extension Pack**: 1.6.4 → 1.6.5

### Changes

- **R3BL Opened Editors 1.0.2**: Switched `r3bl-opened-editors.openedEditors` (`Alt+E` /
  `Cmd+E`) to VS Code's Most Recently Used open editors picker
    - Changed the delegated target command from `workbench.action.showAllEditors` to
      `workbench.action.showAllEditorsByMostRecentlyUsed` (`edt mru`) so the currently
      active tab is always preselected at the top of the popup and the previously visited
      tab sits immediately below it
    - Updated Jest unit tests in
      `packages/r3bl-opened-editors/src/__tests__/extension.test.ts`
    - Updated `packages/r3bl-opened-editors/README.md` and
      `packages/r3bl-extension-pack/README.md` to document MRU ordering and active-tab
      preselection

- **R3BL Extension Pack 1.6.5**: Pack version update for `r3bl-opened-editors` 1.0.2

## [2026-11-27] - Clarify R3BL Theme README Screenshot Captions

### Package Versions

- **R3BL Theme**: 1.1.4 → 1.1.5
- **R3BL Extension Pack**: 1.6.3 → 1.6.4

### Changes

- **R3BL Theme 1.1.5**: Clarified the Screenshots section in
  `packages/r3bl-theme/README.md`
    - Clarified that the three screenshots showcase the regular themes (with italic
      styling for keywords and emphasis) alongside their matching `(No Italic)` variants
    - Removed redundant `"Also available as ... (No Italic)."` and stale inlay-hint text
      from the per-screenshot captions

- **R3BL Extension Pack 1.6.4**: Pack version update for `r3bl-theme` 1.1.5

## [2026-11-27] - Deepened R3BL 2027 Theme Background Palette & Refreshed Screenshots

### Package Versions

- **R3BL Theme**: 1.1.3 → 1.1.4
- **R3BL Extension Pack**: 1.6.2 → 1.6.3

### Changes

- **R3BL Theme 1.1.4**: Proportionally darkened the 3-tier workbench background palette in
  `R3BL 2027 Theme` and `R3BL 2027 Theme (No Italic)` and refreshed all theme comparison
  screenshots
    - **Deepened 3-Tier Workbench Surface Ramp** (`r3bl-2027.edition.json`):
        - Base (editor, gutter, active tab, panel, breadcrumbs): `#1e1e2e` → `#16171f`
        - Mantle (sidebar, inactive tabs, hover/suggest/peek/notification widgets):
          `#181825` → `#121219`
        - Crust (activity bar, title bar, status bar, tab strip header, badge/button
          text): `#11111b` → `#0c0d12`
        - Tab helpers: `tab.hoverBackground` `#28283d` → `#1d1f29` and
          `tab.unfocusedInactiveBackground` `#0e0e16` → `#0a0b0f`
    - **Refreshed Documentation & Screenshots**: Replaced `r3bl-2027-theme.jpg`,
      `r3bl-2026-theme.jpg`, and `r3bl-theme.jpg` with consistent side-by-side comparison
      captures and updated `packages/r3bl-theme/README.md`
    - **Unit Tests**: Updated `generateThemes.test.ts` assertions for the new Base,
      Mantle, and Crust workbench colors

- **R3BL Extension Pack 1.6.3**: Pack version update for `r3bl-theme` 1.1.4

## [2026-11-26] - Fallback Line Pinning for Jump Points (`Alt+U`)

### Package Versions

- **R3BL Task Management**: 1.5.0 → 1.6.0
- **R3BL Extension Pack**: 1.6.1 → 1.6.2

### Changes

- **R3BL Task Management 1.6.0**: Added fallback line pinning to `Alt+U`
  (`Jump to Definition or Pin Line as Jump Point`)
    - **Definition Pre-Check (`hasExternalDefinition`)**: Queries
      `vscode.executeDefinitionProvider` before calling `editor.action.revealDefinition`
      so pressing `Alt+U` on non-jumpable lines (e.g., Markdown files, comments, or
      sitting directly on a declaration) cleanly pins the line without flashing VS Code's
      "No definition found" tooltip or opening Peek References
    - **Standalone Point Recording with Anywhere Deduplication (`recordPoint`)**: Appends
      pinned lines directly to the active task space's jump points list
      (`.vscode/jump-points.json` `v3.0`, no schema changes); re-pinning an existing
      `file:line` moves `currentIndex` to that entry instead of adding a duplicate
    - **Readable Line-Text Labels**: Pinned fallback lines prefer trimmed line text (up to
      40 chars) over a single cursor word while continuing to extract code declarations
      (`fn`, `struct`, `enum`, etc.) when present
    - **Unit Tests & Documentation**: Added unit tests for `hasExternalDefinition`,
      `recordPoint`, `preferLineText` labeling, and `jumpAndRecord` fallback flows, and
      updated extension READMEs

- **R3BL Extension Pack 1.6.2**: Pack version and README update for `r3bl-task-management`
  1.6.0

## [2026-11-19] - Unified Editor & Terminal Cursor Colors Across All R3BL Themes

### Package Versions

- **R3BL Theme**: 1.1.2 → 1.1.3
- **R3BL Extension Pack**: 1.6.0 → 1.6.1
- **r3bl-common-code**: 1.1.1 → 1.1.2

### Changes

- **R3BL Theme 1.1.3**: Unified editor and terminal cursor foreground/background colors
  across all 6 R3BL theme variants
    - Moved `editorCursor.background` (`#ffffff`), `editorCursor.foreground` (`#fc40d9`),
      `terminalCursor.background` (`#f70b6a`), and `terminalCursor.foreground` (`#dc8add`)
      into the shared static overlay (`SHARED_CURSOR_COLORS`) in `r3bl-common-code`
      applied during theme generation
    - Updated `R3BL 2027 Theme` and `R3BL 2027 Theme (No Italic)` from the Catppuccin
      Mocha cursor defaults (`#1e1e2e` / `#f5e0dc`) to match `R3BL Theme` and
      `R3BL 2026 Theme`

- **R3BL Extension Pack 1.6.1**: Pack version update for `r3bl-theme` 1.1.3

## [2026-11-15] - Explicit Task Stack, Per-Task Jump Point Navigation, & Spatial Context

### Package Versions

- **R3BL Task Management**: 1.4.3 → 1.5.0
- **R3BL Semantic Configuration**: 1.4.0 → 1.5.0
- **R3BL Extension Pack**: 1.5.2 → 1.6.0

### Changes

- **R3BL Task Management 1.5.0**: Added an explicit workspace **Task Stack** with a pure
  typestate control plane and adopted per-task **Jump Point Navigation** to preserve full
  **Spatial Context** across tasks
    - **Explicit Task Stack (`task-spaces.json` `v6.0`) & Typestate Control Plane**:
      Retired `nextQueueIds` and replaced implicit stack pushes on switch with an explicit
      workspace-wide LIFO call stack (`taskSpaceStackIds`, ordered bottom-to-head)
      governed by a pure 4-state machine (`taskStackStateMachine.ts`: `EmptyStackState`,
      `OnStackState`, `BrowsingStackState`, `ParkedStackState`)
    - **Non-Destructive Stack Browsing & Parked Stack Heads**: Flat-switching (`Enter` in
      `Alt+Shift+T`) never pops or mutates the stack—selecting a paused caller lets you
      browse stack frames freely (`browsing-stack`), while switching to an unrelated task
      parks the stack with its `[Head]` intact (`parked`); `Alt+Shift+J` (`popTaskSpace`)
      returns to `[Head]` when browsing/parked and pops only when at `[HEAD]` (`on-stack`)
    - **Actions-First `Alt+Shift+T` Dashboard & Explicit Push/Finish Commands**: Placed
      `Actions` (`Create New Task Space`, `Push New Subtask` for clean detours with only
      `task/<name>.md`, `Pop Task Stack` / `Resume`, `Finish Current Task`,
      `Close Current Task Space`) at the top of `Alt+Shift+T`, added inline
      `Push onto Stack` buttons and `Task Management: Push Task onto Stack...`, and
      updated `Finish Current Task` (`Alt+Shift+F`) to pop back to stacked callers or
      close cleanly to `No Task Space`
    - **Per-Task Jump Point Navigation (`Alt+U` / `Alt+Shift+U`)**: Moved
      `jumpPointNavigator.ts` (`JumpPointsManager`) and unit tests from
      `r3bl-semantic-config` to `r3bl-task-management`, persisting isolated jump points
      per `taskSpaceId` in `.vscode/jump-points.json` (`v3.0`, with automatic
      `v1.0`/`v2.0` migration, cross-IDE `FileSystemWatcher` + SHA-256 checksum
      deduplication, workspace-relative URI resolution, active-task warning guard, and
      automatic pruning on task finish/delete)
    - **Standardized Terminology & Documentation**: Standardized **Spatial Context**
      (Opened Tabs + Jump Point Navigation) and **Jump Point Navigation** across QuickPick
      UI, `.code-search` export, `package.json`, `AGENTS.md`, module JSDoc, and
      reorganized `README.md`, and ignored `.vscode/task-spaces.json` &
      `.vscode/jump-points.json` in `.gitignore`

- **R3BL Semantic Configuration 1.5.0**: Removed Jump Point Navigation commands and
  keybindings (moved to `r3bl-task-management`)

- **R3BL Extension Pack 1.6.0**: Pack version and README update for `r3bl-task-management`
  1.5.0 and `r3bl-semantic-config` 1.5.0

## [2026-11-12] - Unified Current-Line Highlight Across All R3BL Themes

### Package Versions

- **R3BL Theme**: 1.1.1 → 1.1.2
- **R3BL Extension Pack**: 1.5.1 → 1.5.2
- **r3bl-common-code**: 1.1.0 → 1.1.1

### Changes

- **R3BL Theme 1.1.2**: Unified current-line highlight across all 6 R3BL theme variants
    - Moved `editor.lineHighlightBackground` (`#37d9ca30`) and
      `editor.lineHighlightBorder` (`#f9cf0140`) into the shared static overlay
      (`SHARED_LINE_HIGHLIGHT_COLORS`) applied during theme generation
    - Updated `R3BL 2027 Theme` and `R3BL 2027 Theme (No Italic)` from the Catppuccin
      Mocha default current-line style to match `R3BL Theme` and `R3BL 2026 Theme`
    - Removed redundant "Comparison with Other Themes" section from `r3bl-theme` README

- **R3BL Extension Pack 1.5.2**: Pack version update for `r3bl-theme` 1.1.2

## [2026-11-11] - Streamlined Theme Screenshots Across All 3 R3BL Themes

### Package Versions

- **R3BL Theme**: 1.1.0 → 1.1.1
- **R3BL Extension Pack**: 1.5.0 → 1.5.1

### Changes

- **R3BL Theme 1.1.1**: Updated and streamlined theme screenshots
    - Replaced the 9 outdated single-theme screenshots with 3 side-by-side comparison hero
      screenshots covering **R3BL 2027 Theme** (with bundled **R3BL 2027 Icons**), **R3BL
      2026 Theme**, and **R3BL Theme** on the same Rust file (showcasing rustdoc comments,
      semantic highlighting, rainbow bracket guides, and pill-tinted inlay hints)
    - Documented the matching `(No Italic)` variants alongside each theme preview

- **R3BL Extension Pack 1.5.1**: Pack version update for `r3bl-theme` 1.1.1

## [2026-11-10] - R3BL 2027 Theme, Bundled R3BL 2027 Icons & Shared Theme Pipeline

### Package Versions

- **R3BL Theme**: 1.0.43 → 1.1.0
- **R3BL Semantic Configuration**: 1.3.2 → 1.4.0
- **R3BL Extension Pack**: 1.4.6 → 1.5.0
- **r3bl-common-code**: 1.0.0 → 1.1.0

### Changes

- **R3BL Theme 1.1.0**: Added `R3BL 2027 Theme`, `R3BL 2027 Theme (No Italic)`, and
  bundled `R3BL 2027 Icons`
    - **R3BL 2027 Theme & No Italic Variant**: Combines the Catppuccin Mocha (workbench
      colors, TextMate grammar, and Neovim rainbow bracket colors) with R3BL semantic
      token rules, pill-tinted inlay hints, and ErrorLens diagnostic foregrounds.
    - **Bundled `R3BL 2027 Icons` (`r3bl-2027-icons`)**: Self-contained file and folder
      icon theme (from Catppuccin Icons) bundled directly inside `r3bl-theme` for
      convenience (with no external extension dependencies).
    - **Unified Cross-Theme Overlays & Build Generator**: Centralized shared inlay hint
      colors, ErrorLens colors, default `dim` (`#8B949E`) comment rules, and semantic
      token rules across all 6 R3BL theme files via a deterministic build-time theme file
      generator and Jest test suite.

- **R3BL Semantic Configuration 1.4.0**: R3BL 2027 Theme integration & automatic icon
  switching
    - **Automatic `R3BL 2027 Icons` Activation**: Selecting `R3BL 2027 Theme` or
      `R3BL 2027 Theme (No Italic)` automatically switches `workbench.iconTheme` to
      `r3bl-2027-icons` (while leaving `workbench.iconTheme` untouched when switching away
      to other themes).
    - **6-Theme Comment Brightness & Semantic Sync**: Extended `r3bl.commentBrightness`
      (`dim`, `medium`, `bright`), `R3BL: Set Comment Brightness...`, and
      italic/non-italic semantic rule synchronization across all 6 R3BL themes.

- **R3BL Extension Pack 1.5.0**: Pack and documentation update

## [2026-11-09] - Toggle Inlay Hints Command

### Package Versions

- **R3BL Semantic Configuration**: 1.3.1 → 1.3.2
- **R3BL Extension Pack**: 1.4.5 → 1.4.6

### Changes

- **R3BL Semantic Configuration 1.3.2**: Added Toggle Inlay Hints command
    - **Toggle Inlay Hints (`Ctrl+Alt+I` / `r3bl-semantic-config.toggleInlayHints`)**:
      Quickly toggle editor inlay hints (`editor.inlayHints.enabled`) globally between
      `"on"` and `"off"`.
    - Automatically transitions `"off"`, `false`, and modifier states
      (`"offUnlessPressed"` / `"onUnlessPressed"`) to `"on"`, and `"on"` or `true` to
      `"off"`.
    - Displays a transient status bar notification displaying the new state.

- **R3BL Extension Pack 1.4.6**: Pack and documentation update

## [2026-11-03] - Refine Inlay Hint Colors (15% Brighter Backgrounds)

### Package Versions

- **R3BL Theme**: 1.0.39 → 1.0.43
- **R3BL Extension Pack**: 1.4.1 → 1.4.5

### Changes

- **R3BL Theme 1.0.43**: Inlay hint color refinements across all 4 themes
    - Preserved pale, desaturated foreground colors for readability against syntax tokens
    - Brightened background colors by 15% so inlay hint pills have balanced definition
      against dark canvases without glowing
    - Updated all 4 variants: R3BL Theme, R3BL Theme (No Italic), R3BL 2026 Theme, and
      R3BL 2026 Theme (No Italic)

## [2026-10-28] - Remove Table of Contents from Extension READMEs

### Package Versions

- **R3BL Semantic Configuration**: 1.3.0 → 1.3.1
- **R3BL Task Management**: 1.4.2 → 1.4.3
- **R3BL Opened Editors**: 1.0.0 → 1.0.1
- **R3BL Extension Pack**: 1.4.0 → 1.4.1

### Changes

- **R3BL Semantic Configuration 1.3.1, R3BL Task Management 1.4.3, R3BL Opened Editors
  1.0.1**: Cleaned up README documentation
    - Removed bulky Table of Contents sections and `DocToc` blocks from READMEs and
      `CHANGELOG.md` so extension content and features appear immediately above the fold
      in VS Code Marketplace and Open VSX listings

## [2026-10-28] - Jump Point Navigation

### Package Versions

- **R3BL Semantic Configuration**: 1.2.18 → 1.3.0
- **R3BL Extension Pack**: 1.3.35 → 1.4.0

### Changes

- **R3BL Semantic Configuration 1.3.0**: Added Jump Point Navigation
    - **Jump & Record (`Alt+U` / `r3bl-semantic-config.jumpAndRecord`)**: Jumps to
      definition via `editor.action.revealDefinition` and appends the stop to an ordered
      in-memory jump point stack. Automatically captures both the starting origin (`#1`)
      and destination (`#2`) on the first jump so you can backtrack all the way to where
      you started.
    - **Jump Point Navigation Popup (`Alt+Shift+U` /
      `r3bl-semantic-config.showJumpPoints`)**: Displays all recorded jump points in
      chronological order (`1..N`), marks and pre-selects the current step (`→`) for fast
      `Up`/`Down` + `Enter` backtracking and forward-tracking, and includes per-item
      `[🗑️]` removal buttons.
    - **Search Editor Export (`.code-search`) & Clear All**: Includes bottom action rows
      in the QuickPick popup to dump all jump points (with surrounding context lines) into
      a `.code-search` Search Editor tab or clear all jump points.

- **R3BL Extension Pack 1.4.0**: Pack and documentation update
    - Updated dependencies and keyboard shortcut documentation to include
      `r3bl-semantic-config` 1.3.0 (`Alt+U` and `Alt+Shift+U`).

## [2026-10-27] - Synchronize Cursor Colors for R3BL 2026 Themes

### Package Versions

- **R3BL Theme**: 1.0.38 → 1.0.39
- **R3BL Extension Pack**: 1.3.34 → 1.3.35

### Changes

- **R3BL Theme 1.0.39**: Synchronized cursor colors for R3BL 2026 themes
    - Updated `editorCursor.foreground` to bright magenta/pink (`#fc40d9`) and added
      `editorCursor.background: "#ffffff"` in `R3BL 2026 Theme` and
      `R3BL 2026 Theme (No Italic)`.
    - Updated `terminalCursor.foreground` (`#dc8add`) and `terminalCursor.background`
      (`#f70b6a`) in both 2026 variants to match classic R3BL themes.

- **R3BL Extension Pack 1.3.35**: Pack update
    - Updated dependencies to include `r3bl-theme` 1.0.39.

- **Internal / Tooling**:
    - Replaced legacy `@vscode/test-electron` test runner with lightweight headless Jest
      tests in `r3bl-task-management`.
    - Removed unused `@vscode/test-electron` configuration from
      `r3bl-auto-insert-copyright`, reclaiming ~350MB of disk space.
    - Updated root `package.json` test script to
      `"npm run test --workspaces --if-present"` to run all unit tests in parallel
      headlessly without launching Electron desktop windows.

## [2026-10-08] - Proprietary Closed Source License Option for Auto Insert Copyright

### Package Versions

- **R3BL Auto Insert Copyright**: 1.3.4 → 1.3.5
- **R3BL Extension Pack**: 1.3.33 → 1.3.34

### Changes

- **R3BL Auto Insert Copyright 1.3.5**: Added Proprietary (Closed Source) License option
    - Added `"proprietary"` option to `copyrighter.license` setting in `package.json` with
      display label `"Proprietary (Closed Source)"`.
    - Updated `Proprietary` license header template to match the clean multi-line
      copyright format:
        ```text
        /*
         * Copyright (c) <year> <author>. All rights reserved.
         *
         * This file is proprietary and confidential.
         * Unauthorized copying of this file, via any medium is strictly prohibited.
         */
        ```
    - Updated documentation in extension README.

- **R3BL Extension Pack 1.3.34**: Pack update
    - Updated extension pack to bundle `r3bl-auto-insert-copyright` 1.3.5.
    - Updated extension pack README settings example with `proprietary` license option.

## [2026-10-07] - Comment Brightness Levels and R3BL 2026 Darker Editor & Sidebar Background

### Package Versions

- **R3BL Theme**: 1.0.37 → 1.0.38
- **R3BL Semantic Configuration**: 1.2.17 → 1.2.18
- **R3BL Extension Pack**: 1.3.32 → 1.3.33

### Changes

- **R3BL Theme 1.0.38**: Updated 2026 editor/sidebar background and comment defaults
    - Darkened the editor panel and left sidebar backgrounds in `R3BL 2026 Theme` and
      `R3BL 2026 Theme (No Italic)` to `#0e0f10` (matching VS Code 2026 Dark+ theme).
    - Updated `editor.background`, `sideBar.background`,
      `sideBarSectionHeader.background`, `activityBar.background`,
      `editorGutter.background`, `breadcrumb.background`, `editorStickyScroll.background`,
      `tab.activeBackground`, `tab.hoverBackground`, and `agents.background` to `#0e0f10`.
    - Added `editorGroupHeader.noTabsBackground: "#0e0f10"` to eliminate background bleed
      when editor tabs are hidden.
    - Updated default comment color to Dim (`#8B949E`) across all 4 themes (`R3BL Theme`,
      `R3BL Theme (No Italic)`, `R3BL 2026 Theme`, and `R3BL 2026 Theme (No Italic)`).

- **R3BL Semantic Configuration 1.2.18**: Added Comment Brightness Levels feature
    - Added `r3bl.commentBrightness` setting (`"dim" | "medium" | "bright"`, default
      `"dim"`).
    - Added `R3BL: Set Comment Brightness...`
      (`r3bl-semantic-config.setCommentBrightness`) command displaying an interactive
      QuickPick with descriptions and color codes.
    - Dynamically generates and applies theme-scoped `editor.tokenColorCustomizations` for
      all 4 R3BL themes without affecting non-R3BL themes.
    - Preserves existing non-R3BL theme customizations when adjusting comment brightness.
    - Added full unit test coverage for brightness level color mapping and customization
      generation.

- **R3BL Extension Pack 1.3.33**: Pack update
    - Updated dependencies to include `r3bl-theme` 1.0.38 and `r3bl-semantic-config`
      1.2.18.
    - Documented comment brightness setting and commands in extension pack README.

## [2026-10-07] - Toned Down Comment Colors for R3BL 2026 Themes

### Package Versions

- **R3BL Theme**: 1.0.36 → 1.0.37
- **R3BL Extension Pack**: 1.3.31 → 1.3.32

### Changes

- **R3BL Theme 1.0.37**: Toned down comment color for R3BL 2026 themes
    - Changed comment foreground color from `#E8DCF4` to `#ABACAC` in `R3BL 2026 Theme`
      and `R3BL 2026 Theme (No Italic)`.
    - Softened comment brightness to a muted slate/silver gray for improved eye comfort.

## [2026-10-02] - Non-Italic Theme Variants (4 Themes Total)

### Package Versions

- **R3BL Theme**: 1.0.35 → 1.0.36
- **R3BL Semantic Configuration**: 1.2.16 → 1.2.17
- **R3BL Extension Pack**: 1.3.30 → 1.3.31

### Changes

- **R3BL Theme 1.0.36**: Added Non-Italic variants for R3BL Theme and R3BL 2026 Theme
    - Added `R3BL Theme (No Italic)` (`themes/r3bl-theme-no-italic-color-theme.json`).
    - Added `R3BL 2026 Theme (No Italic)` (`themes/r3bl-2026-theme-no-italic.json`).
    - Replaced all italic font styles (emphasis, markdown quotes, invalid) with standard
      font styles for users who prefer non-italic typography.
    - Expanded theme offering to 4 distinct dark theme variants.

- **R3BL Semantic Configuration 1.2.17**: Support for Non-Italic semantic highlighting
    - Added non-italic semantic token rule set (`SEMANTIC_CONFIG_NO_ITALIC`).
    - Updated theme watcher and auto-activation to detect all 4 themes (`R3BL Theme`,
      `R3BL Theme (No Italic)`, `R3BL 2026 Theme`, `R3BL 2026 Theme (No Italic)`).
    - Dynamically applies matching semantic rules (italic vs non-italic) on theme
      activation and theme switch.

## [2026-10-01] - Standard Compiler Syntax for Copy Selection

### Package Versions

- **R3BL Copy Selection Path and Range**: 1.4.1 → 1.5.0
- **R3BL Extension Pack**: 1.3.29 → 1.3.30

### Changes

- **R3BL Copy Selection Path and Range 1.5.0**: Standard compiler syntax for copied paths
    - Updated multi-line selection copy output from `@path#Lstart-end` to standard
      compiler syntax `path:start-end` (e.g. `foo/bar.rs:500-506`).
    - Removed `@` prefix across all selection types (including outside-workspace files).
    - Preserved single-line / cursor behavior copying in `path:line` format.
    - Updated documentation and extension metadata to reflect standard compiler syntax.

## [2026-09-04] - Dynamic Status Bar Icons for Rust Targets

### Package Versions

- **R3BL Semantic Configuration**: 1.2.15 → 1.2.16
- **R3BL Extension Pack**: 1.3.28 → 1.3.29

### Changes

- **R3BL Semantic Configuration 1.2.16**: Dynamic status bar icons & project-scoped safety
    - Added dynamic platform icons for the `rust-analyzer` status bar item:
        - 🍎 Apple / macOS targets (`apple`, `darwin`)
        - 🐧 Linux targets (`linux`)
        - 🪟 Windows targets (`windows`)
        - 🌐 WebAssembly targets (`wasm`)
        - `$(chip)` Host / Default / unmapped targets
    - Enforced **strictly project-scoped** configuration: target selection writes
      exclusively to `.vscode/settings.json` and never pollutes global User settings.
    - Added workspace guard: switching targets requires an open project folder/workspace
      to prevent unintentional machine-wide changes.
    - Multi-scope cleanup on reset: selecting Host / Default clears all scopes
      (WorkspaceFolder, Workspace, and legacy Global) so stale global settings cannot
      shadow native host compilation.
    - Added comprehensive unit tests for `getTargetIcon`, `hasOpenWorkspace`, and scope
      clearing.

- **R3BL Extension Pack 1.3.29**: Updated dependencies and documentation
    - Updated `r3bl-semantic-config` dependency to 1.2.16.
    - Updated documentation for dynamic target status bar icons and project-scoped safety.

## [2026-09-03] - Switch rust-analyzer Cargo Target Feature

### Package Versions

- **R3BL Semantic Configuration**: 1.2.14 → 1.2.15
- **R3BL Extension Pack**: 1.3.27 → 1.3.28

### Changes

- **R3BL Semantic Configuration 1.2.15**: Switch rust-analyzer Cargo Target
    - Added `r3bl-semantic-config.switchRustTarget` command to switch active
      `rust-analyzer.cargo.target` via a curated QuickPick dropdown.
    - Curated target options include Host/Default (clears setting), macOS Apple Silicon
      (`aarch64-apple-darwin`), Linux 64-bit (`x86_64-unknown-linux-gnu`), Windows
      MinGW/GNU (`x86_64-pc-windows-gnu`), Windows MSVC (`x86_64-pc-windows-msvc`), and
      custom target input prompt.
    - Highlights current active target with `$(check)` and `(Current)` indicators.
    - Added clickable status bar item showing active compilation target
      (`$(chip) <Platform>`) with instant access to target switching.
    - Configurable status bar visibility via
      `r3bl-semantic-config.rustTarget.showInStatusBar`.
    - Automatically executes `rust-analyzer.reloadWorkspace` upon target change.

- **R3BL Extension Pack 1.3.28**: Updated dependencies
    - Updated `r3bl-semantic-config` dependency to 1.2.15.
    - Updated documentation for Rust development target switcher.

## [2026-09-03] - Add R3BL Opened Editors and Update Extension Pack

### Package Versions

- **R3BL Opened Editors**: Initial Release → 1.0.0
- **R3BL Extension Pack**: 1.3.26 → 1.3.27

### Changes

- **R3BL Opened Editors 1.0.0**: Initial release of high-speed opened editors switcher
    - Added `r3bl-opened-editors.openedEditors` command to trigger searchable QuickPick
      list of all open editors across editor groups.
    - Added `r3bl-opened-editors.focusOpenEditorsView` command to focus the vertical Open
      Editors sidebar panel.
    - Added default keybindings for `Alt+E` (Linux/Windows) and `Cmd+E` (macOS).
    - Zero external runtime npm dependencies; ultra-lightweight (1.5 KB bundle).

- **R3BL Extension Pack 1.3.27**: Added R3BL Opened Editors to extension pack
    - Added `R3BL.r3bl-opened-editors` to `extensionPack` dependency list.
    - Updated documentation and shortcut guides for the complete R3BL suite.

## [2026-07-28] - Git Diff Search Editor Enhancements and Label Cleanups

### Package Versions

- **R3BL Fuzzy Search**: 1.4.2 → 1.4.3
- **R3BL Extension Pack**: 1.3.24 → 1.3.25

### Changes

- **R3BL Fuzzy Search 1.4.3**: Git Diff Search Editor enhancements and command label
  cleanups
    - Updated command titles in Command Palette to avoid redundant "R3BL" prefixes
      (`R3BL: Fuzzy Search: Interactive Search`,
      `R3BL: Fuzzy Search: Git Diff Search Editor`,
      `R3BL: Fuzzy Search: Refresh Git Diff Search Editor`).
    - Added support for untracked workspace files in Git Diff Search Editor, previewing up
      to `<n>` lines for text files.
    - Added automatic folding/collapsing of `Staged Changes` file entries upon document
      open and refresh.
    - Added `r3blFuzzySearch.gitDiffMaxLinesPerFile` configuration setting (default 5) to
      cap diff and preview lines output per file hunk.
    - Standardized section ordering: `Unstaged Changes` → `Staged Changes` →
      `Untracked Files`.
    - Unified document content builder and expanded context line scan to top 20 lines for
      reliable refresh behavior.

## [2026-08-04] - Close Current Task Space Command

### Package Versions

- **R3BL Task Management**: 1.4.1 → 1.4.2
- **R3BL Extension Pack**: 1.3.25 → 1.3.26

### Changes

- **R3BL Task Management 1.4.2**: Added Close Current Task Space command
    - Introduced `r3bl-task-management.closeCurrentTaskSpace` command bound to
      `Alt+Shift+C`.
    - Automatically saves open tabs for the active task space before deactivating.
    - Clears active task space state and closes open editor tabs to leave a clean
      workspace slate.
    - Added QuickPick option in `Alt+Shift+T` dialog to close active task space.

## [2026-07-25] - R3BL Theme Dialog & Popup Borders Update

### Package Versions

- **R3BL Theme**: 1.0.28 → 1.0.35
- **R3BL Extension Pack**: 1.3.17 → 1.3.24

### Changes

- **R3BL Theme 1.0.35**: Zeroed contrastActiveBorder & synced tab selection tokens
    - Set `contrastActiveBorder: "#00000000"` (previously `#ff6edb55` magenta/purple
      outline), eliminating the high-contrast purple border box around active selected
      tabs in `R3BL Theme`.
    - Synchronized all `tab.selectedBackground`, `tab.selectedForeground`,
      `tab.hoverBackground`, and unfocused tab tokens from `R3BL 2026 Theme`.
    - Changed `editorGroupHeader.tabsBorder` from purple (`#574473`) to dark slate cyan
      (`#253340`).
    - Explicitly set `tab.activeBorder`, `tab.activeFocusedBorder`,
      `tab.focusedHoverBorder`, `tab.unfocusedActiveBorder`, `tab.unfocusedHoverBorder`,
      and `tab.selectedBorder` to `#00000000`.
    - Synchronized `tab.activeBackground` to the current line highlight dark cyan/teal
      color (`#15393a`) and `tab.activeBorderTop` to `#e9c940`.
    - Restored `tab.activeForeground` to `#f8f8f2` for optimal contrast and legibility
      over the dark teal active tab background.
    - Converted translucent tab backgrounds (`tab.activeBackground`,
      `tab.selectedBackground`, `editorStickyScroll.background`) to 100% solid, opaque
      colors (`#744790`) for improved contrast, sharp text, and consistent rendering
      across displays.
    - Added popup/dialog border definitions (`widget.border`, `quickInput.border`,
      `menu.border`, `commandCenter.border`) tailored to R3BL Theme's `#6272a4` palette.
    - Added form control borders (`checkbox.border`, `button.border`,
      `button.secondaryBorder`, `settings.dropdownBorder`, `panelInput.border`).
    - Added AI/Agent widget borders (`agentsPanel.border`, `agentsChatInput.border`,
      `agentsChatInput.focusBorder`, `agentsNewSessionButton.border`).
    - Added structural section borders (`sideBar.border`, `sideBarSectionHeader.border`,
      `titleBar.border`, `terminal.border`, `editorStickyScroll.border`).

## [2026-07-18] - R3BL 2026 Theme Editor Tab Update

### Package Versions

- **R3BL Theme**: 1.0.22 → 1.0.23
- **R3BL Semantic Configuration**: 1.2.13 → 1.2.14
- **R3BL Extension Pack**: 1.3.11 → 1.3.12

### Changes

- **R3BL Theme 1.0.23**: Tab style update
    - Synchronized editor tab styling (active background, active foreground, unfocused
      states) from the original `R3BL Theme` into `R3BL 2026 Theme` for a consistent R3BL
      aesthetic.

## [2026-07-16] - R3BL 2026 Theme, Documentation Updates, and Color Fix

### Package Versions

- **R3BL Theme**: 1.0.18 → 1.0.22
- **R3BL Semantic Configuration**: 1.2.10 → 1.2.13
- **R3BL Extension Pack**: 1.3.7 → 1.3.11

### Changes

- **R3BL Theme 1.0.22**: Theme, documentation, and color fixes
    - Added R3BL 2026 Theme. Derived from the VS Code built-in Dark 2026 theme with
      customized comment colors.
    - Added precise R3BL Theme color choices for selection highlights, current line
      highlights, and inlay hints.
    - Fully standalone without internal VS Code dependencies.
    - Updated marketplace descriptions and documentation to properly highlight both
      available themes.
    - **Fixed**: Synchronized base `tokenColors` from `R3BL Theme` into `R3BL 2026 Theme`
      to eliminate the orange syntax flash before semantic highlighting loads.
    - **Fixed**: Synchronized `statusBar` and notification colors from `R3BL Theme` into
      `R3BL 2026 Theme` for consistent R3BL Task Management integration.

- **R3BL Semantic Configuration 1.2.13**: Support for R3BL 2026 Theme
    - Added automated semantic highlight injection for the new R3BL 2026 Theme.
    - Updated marketplace descriptions.

## [2026-07-21] - Peek View Colors Update for R3BL 2026 Theme

### Package Versions

- **R3BL Theme**: 1.0.23 → 1.0.28
- **R3BL Extension Pack**: 1.3.12 → 1.3.17

### Changes

- **R3BL Theme 1.0.28**: Updated peek view colors for better contrast
    - Updated `peekViewEditor.background` to deep GitHub dark blue (`#0d1117`)
    - Updated `peekViewResult.background` to GitHub's darkest shade (`#010409`)
    - Enhanced contrast between the main editor and the two vertical panels in the peek
      view

## [2026-06-24] - Rustdoc Link Reference Definition Auto-Insertion

### Package Versions

- **R3BL Semantic Configuration**: 1.2.9 → 1.2.10
- **R3BL Extension Pack**: 1.3.6 → 1.3.7

### Changes

- **R3BL Semantic Configuration 1.2.10**: Added automatic rustdoc link reference
  definition insertion
    - New command "Insert Rustdoc Link Definition" (default: `Ctrl+Shift+L` in Rust files)
    - Places cursor in or on a link like ``[`OSC`]`` and automatically fetches and inserts
      its definition from the workspace
    - Smart selection automatically extracts the term under the cursor if no text is
      explicitly selected
    - Fast ripgrep-powered codebase search for existing definitions (`//!` or `///`)
    - Shows a QuickPick menu of unique definitions found in the workspace
    - Automatically appends the chosen definition to the end of the current rustdoc block
      with the correct `///` or `//!` prefix

## [2026-05-12] - Scroll Current Line to Top Feature

### Package Versions

- **R3BL Semantic Configuration**: 1.2.8 → 1.2.9
- **R3BL Extension Pack**: 1.3.5 → 1.3.6

### Changes

- **R3BL Semantic Configuration 1.2.9**: New editor utility
    - Added "Scroll Current Line to Top" feature (Ctrl+M)
    - Quickly scrolls the editor viewport so that the current line is at the top
    - Works in any file type (general editor utility)

## [2026-04-03] - Extension Pack Metadata Update and Search Feature Discovery

### Package Versions

- **R3BL Fuzzy Search**: 1.4.1 → 1.4.2
- **R3BL Extension Pack**: 1.3.4 → 1.3.5

### Changes

- **R3BL Fuzzy Search 1.4.2**: Enhanced search feature discovery
    - Updated keywords with "code review", "git diff", "git history", "coding agent",
      "claude code", and "gemini cli"
    - Improved extension description to highlight Git functionality and recent commits
      review

- **R3BL Extension Pack 1.3.5**: Improved marketplace discoverability
    - Consolidated and deduplicated keywords and categories from all bundled R3BL
      extensions
    - Added comprehensive keyword set for better search indexing (AI coding agents, git,
      search, theme, etc.)

## [2026-04-03] - README Documentation Refresh

### Package Versions

- **R3BL Auto Insert Copyright**: 1.3.3 → 1.3.4
- **R3BL Copy Selection Path and Range**: 1.4.0 → 1.4.1
- **R3BL Fuzzy Search**: 1.4.0 → 1.4.1
- **R3BL Semantic Configuration**: 1.2.7 → 1.2.8
- **R3BL Shared**: 1.0.1 → 1.0.2
- **R3BL Task Management**: 1.4.0 → 1.4.1
- **R3BL Theme**: 1.0.17 → 1.0.18
- **R3BL Extension Pack**: 1.3.3 → 1.3.4

### Changes

- **All Extensions**: README documentation cleanup and improvements
    - Cleaned up and standardized README.md files across all extensions
    - Improved clarity and consistency of documentation for Marketplace listings

## [2026-04-02] - Dashboard Workflow and Extension Stabilization

### Package Versions

- **R3BL Task Management**: 1.3.0 → 1.4.0
- **R3BL Semantic Configuration**: 1.2.5 → 1.2.7
- **R3BL Extension Pack**: 1.3.0 → 1.3.3

### Changes

- **R3BL Task Management 1.4.0**: Dashboard Workflow
    - New fluid, non-linear task management methodology for individual developers and
      AI-agent collaboration
    - 1:1 mapping: every task space is backed by a `.md` file in the `task/` directory
    - Next Queue (FIFO) and Previous Stack (LIFO) for fluid task routing
    - Auto-pickup: new `.md` files in `task/` are automatically discovered and queued
    - Auto-discovery on startup: existing unlinked `.md` files are picked up on activation
    - Finish task (`Alt+Shift+F`): archives task file to `task/done/` and jumps to next
    - Move to backlog: moves task file to `task/pending/` and removes from dashboard
    - Pause and jump to next (`Alt+Shift+J`): context-switches to next queued task
    - Migration persists to disk immediately (version 4.0)
    - Empty task spaces auto-seed with their task file tab on first jump
    - Active task correctly removed from all queues when jumped to

- **R3BL Semantic Configuration 1.2.7**: Fixed Flycheck command registration
    - Added missing initialization call for debounced flycheck in activation
    - Improved extension deactivation by properly disposing of the status bar item
    - Fixed 'R3BL: Run Flycheck (Debounced)' command not found after activation

## [2026-03-30] - Multi-Agent Support for Task Management

### Package Versions

- **R3BL Task Management**: 1.2.6 → 1.3.0
- **R3BL Extension Pack**: 1.2.12 → 1.3.0

### Changes

- **R3BL Task Management 1.3.0**: Multi-agent support and `.agent` folder integration
    - Generalized "Claude Code" integration to "AI Agent" integration.
    - Added support for `.gemini/commands`, `.claude/commands`, and `.agent/commands`
      directories for custom slash commands.
    - When installing the `/r3bl-task` command, the extension now checks for existing
      agent folders and prompts the user to choose one if none exist (defaulting to
      `.agent`).
    - Automatic detection and upgrade of the `/r3bl-task` command across all supported
      directories.
    - Updated all UI labels, notifications, and documentation to use generic "AI Agent"
      terminology.
    - Excluded `AGENTS.md` from task file discovery (similar to `CLAUDE.md` and
      `README.md`).
    - Added "gemini cli" and "ai coding agent" keywords for better marketplace
      discoverability.

## [2026-03-30] - Git Diff Search Editor Refresh Support

### Package Versions

- **R3BL Fuzzy Search**: 1.3.1 → 1.4.0
- **R3BL Extension Pack**: 1.2.11 → 1.2.12

### Changes

- **R3BL Fuzzy Search 1.4.0**: Refresh support for Git Diff Search Editor
    - Added `Ctrl+R` (`Cmd+R` on macOS) shortcut to refresh the content of an open Git
      Diff Search Editor tab.
    - Refreshing updates the tab with the latest git diff state (uncommitted changes or
      specific commit) without having to re-select from the picker.
    - Improved metadata tracking in `.code-search` headers to support contextual
      refreshing.

## [2026-03-27] - Fuzzy Search Documentation Overhaul

### Package Versions

- **R3BL Fuzzy Search**: 1.3.0 → 1.3.1
- **R3BL Extension Pack**: 1.2.10 → 1.2.11

### Changes

- **R3BL Fuzzy Search 1.3.1**: Documentation Overhaul
    - Expanded "Use Case" section to include High-Speed Code Exploration and Large-Scale
      Refactoring scenarios.
    - Improved feature descriptions to highlight Live Preview and Smart Result Ranking.
    - Streamlined usage workflows for both Interactive Search and Git Diff Search Editor.

## [2026-03-27] - Extension Pack Documentation Overhaul

### Package Versions

- **R3BL Extension Pack**: 1.2.9 → 1.2.10

### Changes

- **R3BL Extension Pack 1.2.10**: Comprehensive Documentation Overhaul
    - Completely redesigned the "One-Stop Shop" README experience.
    - Added a full table of all keyboard shortcuts across the entire extension suite.
    - Added a "Configuration Highlights" section with critical settings for all
      extensions.
    - Clarified third-party attribution for `rust-analyzer`.
    - Expanded use cases for AI-assisted development and Multi-IDE workflows.
    - Updated development guide (CLAUDE.md) with maintenance rules for the extension pack.

## [2026-03-27] - Git Diff Search Editor Commit Selection and Copy Selection Absolute Path Support

### Package Versions

- **R3BL Fuzzy Search**: 1.2.0 → 1.3.0
- **R3BL Copy Selection Path and Range**: 1.3.4 → 1.4.0
- **R3BL Extension Pack**: 1.2.7 → 1.2.9

### Changes

- **R3BL Copy Selection Path and Range 1.4.0**: Absolute path support
    - When copying a path for a file outside of the VS Code workspace, the extension now
      provides the full absolute path instead of an error message.
    - Maintains AI-agent compatible formatting (`@` prefix and line ranges) for absolute
      paths.
    - Ensures consistent forward-slash normalization for all paths.

- **R3BL Fuzzy Search 1.3.0**: Recent commit selection in Git Diff Search Editor ... -
  Added a QuickPick menu when running the Git Diff Search Editor command - Choose between
  "Uncommitted Changes" or a list of recent commits - Configurable history limit via
  `r3blFuzzySearch.commitHistoryLimit` (default 10) - Full multi-root workspace support
  (aggregated commits from all repositories) - Unified Search Editor format for commit
  diffs (using `git show`) - Automatically handles merge commits correctly with
  `--first-parent` - Renamed command to "R3BL Fuzzy Search: Git Diff Search Editor"

## [2026-03-25] - Use Statement Folding Control

### Package Versions

- **R3BL Semantic Configuration**: 1.2.4 → 1.2.5
- **R3BL Extension Pack**: 1.2.6 → 1.2.7

### Changes

- **R3BL Semantic Configuration 1.2.5**: Added setting to control `use` statement folding
    - New setting `r3bl-semantic-config.autoFoldUseStatementsOnOpen` (boolean, default:
      `false`)
    - When `true`, automatically folds all Rust `use` statements at the top of a file upon
      opening.
    - Provides explicit user control over whether `use` statements are auto-folded.
    - Addresses user feedback regarding unwanted auto-collapsing of `use` statements when
      `editor.foldingStrategy: "auto"` is active.
    - The folding range provider for `use` statements is always registered, so manual
      fold/unfold is always available regardless of this setting.
    - Detects conflicting `editor.foldingImportsByDefault: true` setting and shows a
      one-time warning with a link to open settings.
    - Added recommended settings section to README.

## [2026-03-25] - Git Diff Search Editor

### Package Versions

- **R3BL Fuzzy Search**: 1.1.3 → 1.2.0
- **R3BL Extension Pack**: 1.2.5 → 1.2.6

### Changes

- **R3BL Fuzzy Search 1.2.0**: Git Diff Search Editor command
    - New command `Ctrl+Shift+G` opens a Search Editor tab showing all uncommitted git
      changes
    - Two clearly separated sections: unstaged changes on top, staged changes below
    - Uses VSCode's `search-result` language for folding, click-to-navigate, and syntax
      highlighting
    - Only shows added lines and context — pure-deletion hunks are omitted since they
      can't be navigated to
    - Timestamped output files (`/tmp/git-diff-<timestamp>.code-search`) so previous
      results are preserved
    - Multi-root workspace support with folder-prefixed file paths
    - Git dependency check with installation guide
    - Added Jest unit test infrastructure with 10 tests covering the diff parser

## [2026-03-17] - Simplified Task Command Format

### Package Versions

- **R3BL Task Management**: 1.2.5 → 1.2.6
- **R3BL Extension Pack**: 1.2.4 → 1.2.5

### Changes

- **R3BL Task Management 1.2.6**: Simplified `/r3bl-task` slash command format
    - Task files now use checkbox format (`[x]`/`[ ]`) instead of verbose status codes
      (COMPLETE, WORK_IN_PROGRESS, BLOCKED, DEFERRED)
    - "create" command produces concise plans: short overview + flat checkboxes under
      phase headers, referencing `task/CLAUDE.md` for format
    - "load" command finds first unchecked `[ ]` step instead of scanning for status
      markers
    - Aligns task file format across all projects using the `/r3bl-task` command

## [2026-03-16] - Use Statement Folding and Unit Test Infrastructure

### Package Versions

- **R3BL Semantic Configuration**: 1.2.3 → 1.2.4
- **R3BL Extension Pack**: 1.2.3 → 1.2.4

### Changes

- **R3BL Semantic Configuration 1.2.4**: Fold `use` statements at top of Rust files
    - All `use`/import statements at the top of each Rust file are now detected as a
      single foldable region
    - Folds/unfolds together with rustdoc blocks via `Ctrl+-` / `Ctrl+=`
    - Native VSCode fold gutter arrow appears next to the import block
    - Handles multi-line `use` statements with braces spanning lines
    - Handles blank lines and comments between `use` groups
    - Only folds top-of-file imports (inner module `use` statements are ignored)
    - Requires at least 2 lines of imports to create a fold region
    - Auto-fold on open also folds imports (when enabled)
    - Added Jest unit test infrastructure with 44 tests covering all pure detection logic
    - Build pipeline (`build.sh`) now runs tests before packaging — failures block builds

## [2026-03-11] - Rustdoc Auto-Fold Default Changed to Disabled

### Package Versions

- **R3BL Semantic Configuration**: 1.2.2 → 1.2.3
- **R3BL Extension Pack**: 1.2.2 → 1.2.3

### Changes

- **R3BL Semantic Configuration 1.2.3**: Change auto-fold rustdocs default to disabled
    - `autoFoldRustdocsOnOpen` now defaults to `false` instead of `true`
    - Preserves navigation targets when using "Go to Definition" — the destination line
      remains visible instead of being collapsed inside a folded block
    - Users who prefer auto-folding can re-enable it in settings
    - Manual fold/unfold with `Ctrl+-` / `Ctrl+=` remains available

## [2026-03-07] - Generalize "Claude Code" references to "AI coding agent"

### Package Versions

- **R3BL Copy Selection Path and Range**: 1.3.3 → 1.3.4
- **R3BL Task Management**: 1.2.4 → 1.2.5
- **R3BL Extension Pack**: 1.2.1 → 1.2.2

### Changes

- **R3BL Copy Selection Path and Range 1.3.4**: Generalize documentation for AI coding
  agents
    - Replaced "Claude Code" references with "AI coding agent" in README and package
      description
    - The `@path#L<start>-<end>` format works with any terminal-based AI coding agent
      (Claude Code, Gemini CLI, etc.)
    - Added "gemini cli" and "ai coding agent" keywords for marketplace discoverability

- **R3BL Task Management 1.2.5**: Generalize workflow documentation for AI coding agents
    - Updated collaboration, workflow, and power-user sections to reference AI coding
      agents generically
    - Claude Code-specific features (like `/r3bl-task` slash command installation) remain
      clearly attributed
    - Added "gemini cli" and "ai coding agent" keywords for marketplace discoverability

## [2026-03-07] - Rustdoc Navigator: Document keybinding customization

### Package Versions

- **R3BL Semantic Configuration**: 1.2.1 → 1.2.2
- **R3BL Extension Pack**: 1.2.0 → 1.2.1

### Changes

- **R3BL Semantic Configuration 1.2.2**: Documentation improvement
    - Added command ID (`r3bl-semantic-config.navigateRustdocs`) and keybinding
      customization example to the README, making it easy for users to remap the shortcut

## [2026-03-07] - Rustdoc Navigator: TOP, BOTTOM, and LINK REF DEFS Navigation

### Package Versions

- **R3BL Semantic Configuration**: 1.2.0 → 1.2.1
- **R3BL Extension Pack**: 1.1.9 → 1.2.0

### Changes

- **R3BL Semantic Configuration 1.2.1**: Enhanced rustdoc structure navigator with
  structural navigation
    - Added `<TOP>` entry to navigate to the very first line of the rustdoc block
    - Added `<BOTTOM>` entry to navigate to the very last line of the rustdoc block
    - Added `<LINK REF DEFS>` entry to jump to the start of markdown link reference
      definitions (e.g., `/// [label]: URL`) at the bottom of a rustdoc block, only shown
      when link ref defs are present
    - Headings are now shown between separators for clearer visual hierarchy
    - The navigator now always shows navigation options even when a block has no headings

## [2026-03-03] - Rustdoc Structure Navigator

### Package Versions

- **R3BL Semantic Configuration**: 1.1.9 → 1.2.0
- **R3BL Extension Pack**: 1.1.8 → 1.1.9

### Changes

- **R3BL Semantic Configuration 1.2.0**: New rustdoc structure navigator command
    - Added `Navigate Rustdoc Structure` command (`Ctrl+Shift+Y`) for quick navigation
      within and across rustdoc blocks
    - When cursor is inside a rustdoc block: shows a QuickPick with all headings (`#`,
      `##`, `###`, etc.) in that block, with visual indentation reflecting heading
      hierarchy
    - When cursor is outside any rustdoc block: shows a QuickPick listing all rustdoc
      blocks in the file for coarse navigation to a specific block
    - Selecting an item navigates directly to that line and centers it in the viewport
    - Works with both `///` (item-level) and `//!` (module-level) rustdoc blocks

## [2026-02-11] - Brighter Comment Color

### Package Versions

- **R3BL Theme**: 1.0.16 → 1.0.17
- **R3BL Extension Pack**: 1.1.7 → 1.1.8

### Changes

- **R3BL Theme 1.0.17**: Brightened comment foreground color
    - Changed comment color from `#D4C4E8` to `#E8DCF4` for improved readability
    - Applies to all comment scopes including line comments, block comments, and doc
      comments

## [2026-01-24] - Rustdoc Folding Reliability and Navigation Improvements

### Package Versions

- **R3BL Semantic Configuration**: 1.1.8 → 1.1.9
- **R3BL Extension Pack**: 1.1.6 → 1.1.7

### Changes

- **R3BL Semantic Configuration 1.1.9**: Major improvements to rustdoc folding reliability
    - **Fixed navigation history pollution**: Auto-fold now only runs on first file open,
      not when switching back to an already-open tab. This preserves "Go Back" navigation.
    - **Fixed `//!` module docs not folding**: Discovered rust-analyzer doesn't register
      `//!` blocks as foldable regions. Now uses `editor.createFoldingRangeFromSelection`
      for reliable folding of both `///` and `//!` blocks.
    - **Fixed `///` folding wrong regions**: `editor.fold` with `selectionLines` was
      folding containing code blocks (like `mod`, `impl`) instead of comment blocks.
      Switched to selection-based folding for accuracy.
    - **Fixed viewport not scrolling to cursor**: Manual fold/unfold now properly reveals
      cursor position using `Default` reveal type instead of `InCenterIfOutsideViewport`.
    - **Cleaner auto-fold**: Silent mode skips cursor save/restore, letting VSCode handle
      cursor positioning naturally (reduces jumpiness).
    - **Document tracking cleanup**: Properly removes documents from tracking set when
      tabs are closed, so reopening a file will auto-fold again.

---

## [2026-01-06] - Task Command Flexibility Improvement

### Package Versions

- **R3BL Task Management**: 1.2.3 → 1.2.4
- **R3BL Extension Pack**: 1.1.5 → 1.1.6

### Changes

- **R3BL Task Management 1.2.4**: Improved `/r3bl-task done` command flexibility
    - The "done" command now offers two options instead of requiring the VS Code
      extension:
        - **Option A**: Use VS Code extension (recommended if you have a task space) -
          automatic archiving and cleanup
        - **Option B**: Move file directly - Claude Code moves the file to `task/done/`
          immediately
    - Gives users flexibility to complete tasks without relying on the VS Code extension
    - Handles filename collisions in Option B by adding numeric suffix if needed

---

## [2026-01-01] - Rustdoc Auto-Fold Improvements

### Package Versions

- **R3BL Semantic Configuration**: 1.1.7 → 1.1.8
- **R3BL Extension Pack**: 1.1.4 → 1.1.5

### Changes

- **R3BL Semantic Configuration 1.1.8**: Improved rustdoc auto-fold behavior
    - Fixed race condition when switching tabs rapidly
    - Auto-fold now silent (no status bar messages) - manual fold still shows feedback
    - Cursor and viewport position preserved when auto-folding
    - Removed `autoFoldDelayMs` setting - now uses purpose-specific delays internally:
        - 50ms for tab switching (allows VSCode to restore cursor position)
        - 100ms for startup (allows editor to initialize)
    - Multi-cursor selection approach for faster, smoother folding
    - Only folds rustdoc blocks (`///` and `//!`), not impl blocks or other code

---

## [2025-12-24] - Rustdoc Folding and Task File Naming Improvements

### Package Versions

- **R3BL Semantic Configuration**: 1.1.4 → 1.1.7
- **R3BL Task Management**: 1.2.0 → 1.2.3
- **R3BL Extension Pack**: 1.1.0 → 1.1.4

### Changes

- **R3BL Semantic Configuration 1.1.7**: Rustdoc folding commands
    - New command: "Fold All Rustdocs" (`Ctrl+-`) - collapses all `///` and `//!`
      documentation blocks
    - New command: "Unfold All Rustdocs" (`Ctrl+=`) - expands all rustdoc blocks
    - Auto-fold on file open: rustdocs are automatically folded when opening a Rust file
    - Configurable delay (`autoFoldDelayMs`) for larger files (default 500ms)
    - Regular comments (`//`) are not affected
    - Code remains unfolded
    - Works only in Rust files

- **R3BL Task Management 1.2.3**: Simplified task file naming in Claude Code integration
    - Removed the `task_` prefix requirement from the `/r3bl-task` slash command
    - Task files are now simply `*.md` files in the `task/` directory
    - Example: `/r3bl-task create auth-feature` now creates `task/auth-feature.md`
      (previously would create `task/task_auth-feature.md`)
    - Loading tasks no longer prepends `task_` to the filename

## [2025-12-12] - Task File Discovery and Delete Dialog Improvements

### Package Versions

- **R3BL Task Management**: 1.1.9 → 1.2.0
- **R3BL Extension Pack**: 1.0.58 → 1.1.0

### Changes

- **R3BL Task Management 1.2.0**: Improved task file discovery and delete dialog UX
    - **Fixed task file discovery**: "Create Task Space from Task File" command now finds
      all `.md` files in both `task/` and `task/pending/` directories (previously only
      found files with `task_` prefix in `task/` directory)
    - **Excluded non-task files**: `CLAUDE.md` and `README.md` are now excluded from the
      task file picker
    - **Improved delete dialog**: When deleting a task space with a linked file, the
      dialog now offers three clear options:
        - "Close without moving" - deletes task space but leaves the file in place
        - "Close and move" - moves the file to `task/done/` and deletes task space
        - "Cancel" - aborts the operation
    - Better UX with clearer button labels (changed "Move and close" to "Close and move")

## [2025-12-08] - Multi-IDE Task Space Support and Documentation

### Package Versions

- **R3BL Task Management**: 1.1.7 → 1.1.9
- **R3BL Extension Pack**: 1.0.56 → 1.0.58

### Changes

- **R3BL Task Management 1.1.9**: Multi-IDE task space support
    - **Breaking change**: Storage format upgraded from v2.0 to v3.0 (automatic migration)
    - Different IDEs (VS Code, VS Code Insiders, VSCodium) can now have different task
      spaces active on the same project folder
    - `activeTaskSpaceId` moved from `task-spaces.json` (shared) to VSCode workspaceState
      (per-IDE instance)
    - Task space definitions still sync across all IDEs (create/delete/rename/tabs)
    - Fixed race condition when switching task spaces that could overwrite target space
      tabs
    - Added auto-save suppression during task space switches
    - Added `clearActiveIfDeleted()` to handle external task space deletion
    - Updated README with multi-IDE workflow documentation explaining VS Code's one-window
      -per-folder limitation and how to use multiple IDEs as a workaround
    - Added CLAUDE.md architecture guide documenting event lifecycle and race condition
      prevention

## [2025-11-29] - Diff View Color Change

### Package Versions

- **R3BL Theme**: 1.0.15 → 1.0.16
- **R3BL Extension Pack**: 1.0.55 → 1.0.56

### Changes

- **R3BL Theme 1.0.16**: Redesigned diff view colors for better visual distinction
    - Added lines now use vibrant blue (`#4488ff`) instead of green
    - Removed lines now use elegant pink/magenta (`#8b3a70`) instead of red
    - Added new diff editor settings: `insertedLineBackground`, `removedLineBackground`
    - Added gutter colors: `diffEditorGutter.insertedLineBackground`,
      `diffEditorGutter.removedLineBackground`
    - Added overview ruler colors for diff navigation
    - Creates a more visually appealing and distinctive diff experience

## [2025-11-26] - Documentation Update

### Package Versions

- **R3BL Task Management**: 1.1.6 → 1.1.7
- **R3BL Extension Pack**: 1.0.54 → 1.0.55

### Changes

- **R3BL Task Management 1.1.7**: Documentation update
    - Added `autoSaveDebounceMs` setting to README documentation
    - Enhanced `autoSaveCurrentTaskSpace` setting description in README

## [2025-11-26] - Multi-Instance Sync and Architecture Improvements

### Package Versions

- **R3BL Task Management**: 1.1.5 → 1.1.6
- **R3BL Extension Pack**: 1.0.53 → 1.0.54

### Changes

- **R3BL Task Management 1.1.6**: Major improvements to multi-VS Code instance sync
    - Fixed race condition when multiple VS Code instances have same project open
    - Added checksum-based change detection (replaces timing-based approach)
    - Added auto-save suppression during file watcher sync to prevent sync loops
    - Fixed active tab not being restored when only activeTab changed in task-spaces.json
    - Refactored to use diff-based switching for all task space changes (smoother UX)
    - Renamed methods for clarity: `switchToTaskSpaceFromUserAction`,
      `switchToTaskSpaceFromFileWatcher`
    - Added manual save command: "R3BL: Task Management: Save Current Task Space"
    - Added `autoSaveDebounceMs` setting (default: 500ms, range: 100-5000ms)
    - Improved `autoSaveCurrentTaskSpace` setting description for "view-only" mode use
      case
    - Removed dead code (`closeAllTabs`, `openTabs` methods)
    - Added comprehensive architecture documentation in source code

## [2025-11-21] - Fixed CHANGELOG Links in Marketplace Listings

### Package Versions

- **R3BL Task Management**: 1.1.3 → 1.1.4
- **R3BL Auto Insert Copyright**: 1.3.2 → 1.3.3
- **R3BL Copy Selection Path and Range**: 1.3.2 → 1.3.3
- **R3BL Fuzzy Search**: 1.1.2 → 1.1.3
- **R3BL Semantic Config**: 1.1.3 → 1.1.4
- **R3BL Theme**: 1.0.14 → 1.0.15
- **R3BL Extension Pack**: 1.0.51 → 1.0.52

### Changes

- **All Extensions**: Fixed CHANGELOG links in marketplace listings
    - Changed relative links `../../CHANGELOG.md` to absolute GitHub URL
    - Correct link:
      `https://github.com/r3bl-org/r3bl-vscode-extensions/blob/main/CHANGELOG.md`
    - Ensures CHANGELOG is accessible from VSCode Marketplace pages
    - Improves user experience for viewing release history

## [2025-11-21] - Documentation Updates and Branding Improvements

### Package Versions

- **R3BL Task Management**: 1.1.1 → 1.1.2
- **R3BL Auto Insert Copyright**: 1.3.1 → 1.3.2
- **R3BL Copy Selection Path and Range**: 1.3.1 → 1.3.2
- **R3BL Fuzzy Search**: 1.1.1 → 1.1.2
- **R3BL Semantic Config**: 1.1.2 → 1.1.3
- **R3BL Shared Services Infrastructure**: 1.0.0 → 1.0.1
- **R3BL Extension Pack**: 1.0.49 → 1.0.50

### Changes

- **All Extensions**: Fixed documentation links and improved marketplace presentation
    - Updated "Shared Infrastructure" section links to point to marketplace instead of
      GitHub
    - All R3BL Shared documentation links now direct users to the published extension page
    - Improved consistency across all extension README files

- **R3BL Task Management 1.1.2**: Table of Contents updated
    - Added "Shared Infrastructure" entry to README table of contents
    - Ensures all sections are discoverable in the marketplace listing

- **R3BL Shared Services Infrastructure 1.0.1**: Branding and visual improvements
    - Renamed from "R3BL Shared Utilities" to "R3BL Shared Services Infrastructure"
    - Added R3BL cube logo for better visual consistency in the marketplace
    - Enhanced professional presentation alongside other R3BL extensions
    - README title updated to match new display name

## [2025-11-21] - Task Management Bug Fix

### Package Versions

- **R3BL Task Management**: 1.0.14 → 1.0.15
- **R3BL Extension Pack**: 1.0.40 → 1.0.41

### Changes

- **R3BL Task Management 1.0.15**: Fixed task file not opening when creating task space
  from file
    - Task file now opens as a pinned tab when creating a task space from an existing task
      file
    - Task file appears as the leftmost tab in the editor
    - Task file automatically receives focus if no other active tab is specified
    - Improves workflow by immediately showing the task file associated with the new task
      space

## [2025-11-20] - Task Management Storage Architecture Improvement

### Package Versions

- **R3BL Task Management**: 1.0.12 → 1.0.13
- **R3BL Extension Pack**: 1.0.34 → 1.0.35

### Changes

- **R3BL Task Management 1.0.13**: Split storage architecture to eliminate git noise
    - **Eliminated git noise**: `lastAccessed` timestamps now stored in VSCode workspace
      state instead of `.vscode/task-spaces.json`
    - **Clean git history**: Task space definitions remain in version control, but
      frequent timestamp updates no longer pollute commits
    - **Preserved functionality**: "Last accessed" sorting and display still work
      perfectly
    - **Persistent timestamps**: Access times still persist across VSCode sessions
    - **Split storage**: Task space definitions in `.vscode/task-spaces.json`
      (git-friendly), metadata in VSCode workspace state (not version controlled)
    - **Developer benefit**: Task space files only change when you actually modify spaces
      (create/delete/rename), not on every switch

## [2025-11-20] - Fuzzy Search Improvements and Notification Auto-Dismiss

### Package Versions

- **R3BL Fuzzy Search**: 1.0.5 → 1.0.6
- **R3BL Copy Selection Path and Range**: 1.0.9 → 1.1.0
- **R3BL Extension Pack**: 1.0.33 → 1.0.34

### Changes

- **R3BL Fuzzy Search 1.0.6**: Critical bug fix and interactive search with live preview
    - **Fixed critical bug**: Search results now use absolute file paths instead of
      relative paths, enabling navigation from `/tmp/` saved results
    - **New interactive search with live preview**: Type query and see real-time results
      (Alt+Shift+D)
    - Press Enter to save all results to a .code-search file and open in editor
    - Debounced search (300ms) for smooth typing experience
    - Toggle gitignore respect and modify exclude patterns on the fly during search
    - Simplified to single search mode - removed separate static/interactive modes

- **R3BL Copy Selection Path and Range 1.1.0**: Auto-dismiss notifications
    - **Configurable auto-dismiss**: Notifications now automatically dismiss after a
      configurable timeout (default: 60 seconds)
    - Set timeout via `r3blCopySelectionPathAndRange.notificationTimeoutMs` setting
    - Set to 0 to disable auto-dismiss and keep original behavior
    - Prevents screen clutter when using the extension frequently

## [2025-11-19] - Theme Warning Colors and Debounced Flycheck Feature

### Package Versions

- **R3BL Theme**: 1.0.11 → 1.0.12
- **R3BL Semantic Configuration**: 1.0.6 → 1.0.7
- **R3BL Extension Pack**: 1.0.28 → 1.0.30

### Changes

- **R3BL Theme 1.0.12**: Added status bar warning colors
    - Added `statusBarItem.warningBackground` (`#b58900` - amber/gold)
    - Added `statusBarItem.warningForeground` (`#f8f8f2` - white)
    - Fixes contrast issues with status bar warning indicators

- **R3BL Semantic Configuration 1.0.7**: New debounced flycheck feature
    - **Intelligent flycheck timing**: Automatically runs `rust-analyzer.runFlycheck`
      after a configurable period of typing inactivity
    - **Replaces checkOnSave**: Provides continuous feedback without save-triggered
      interruptions
    - **Live status bar countdown**: Shows "Flycheck in 0.8s..." with real-time countdown
    - **Status bar spinner**: Shows "Running flycheck..." during execution
    - **Global debounce timer**: All Rust file changes share one timer (workspace-wide
      check)
    - **Manual trigger command**: `R3BL: Run Flycheck (Debounced)` cancels pending and
      runs immediately
    - **Auto-disable checkOnSave**: Automatically sets `rust-analyzer.checkOnSave` to
      `false` with notification
    - **Configurable settings**:
        - `enabled`: Enable/disable feature (default: true)
        - `delayMs`: Delay before flycheck (default: 1000ms, range: 100-10000)
        - `languages`: Languages to monitor (default: ["rust"])
        - `autoDisableCheckOnSave`: Auto-disable rust-analyzer checkOnSave (default: true)
    - **Recommended keybinding**: `Ctrl+R` for manual flycheck trigger

## [2025-11-18] - Copy Selection Path and Range: Republish

### Package Versions

- **R3BL Copy Selection Path and Range**: 1.0.8 → 1.0.9
- **R3BL Extension Pack**: 1.0.27 → 1.0.28

### Changes

- **R3BL Copy Selection Path and Range 1.0.9**: Version bump to resolve marketplace
  verification
    - Republished to push through stuck verification status
    - No functional changes from 1.0.8

## [2025-11-18] - Task Management: Pinned Tabs, Tab Ordering, and Diff-Based Sync

### Package Versions

- **R3BL Task Management**: 1.0.5 → 1.0.7
- **R3BL Extension Pack**: 1.0.22 → 1.0.24

### Changes

- **R3BL Task Management 1.0.7**: Major improvements to tab state management
    - **Pinned tabs preserved**: When switching task spaces or restarting VS Code, pinned
      tabs maintain their pinned state
    - **Tab ordering preserved**: Tabs maintain their exact order when switching or
      restarting
    - **Smart startup restore**: Skips restore if current tabs already match saved state
      (no jarring close/reopen)
    - **Diff-based sync**: Only applies minimal changes (close/open/move/pin) instead of
      full restore
    - **Cross-IDE sync**: Changes in one VS Code instance reflect in another via file
      watcher
    - **Data format upgrade**: Storage format upgraded from v1.0 to v2.0 with automatic
      migration
    - **New TabInfo structure**: Tabs now store both path and pinned state
    - **New configuration option**: `r3bl-task-management.restoreTabsOnStartup` (default:
      true)

## [2025-11-18] - Documentation and Screenshot Updates

### Package Versions

- **R3BL Copy Selection Path and Range**: 1.0.4 → 1.0.5
- **R3BL Fuzzy Search**: 1.0.2 → 1.0.3
- **R3BL Task Management**: 1.0.4 → 1.0.5
- **R3BL Extension Pack**: 1.0.20 → 1.0.21

### Changes

- **R3BL Copy Selection Path and Range 1.0.5**: Enhanced README with comprehensive
  documentation
    - Added screenshots demonstrating single-line and multi-line selection formats
    - Improved documentation clarity for Claude Code integration

- **R3BL Fuzzy Search 1.0.3**: Updated README documentation
    - Improved usage instructions and examples

- **R3BL Task Management 1.0.5**: Updated README documentation
    - Enhanced documentation for task space features

## [2025-11-17] - Extension Pack Documentation Update

### Package Versions

- **R3BL Extension Pack**: 1.0.16 → 1.0.17

### Changes

- **R3BL Extension Pack 1.0.17**: Updated README with complete extension list
    - Added missing R3BL Fuzzy Search to README
    - Improved "What you get" section with all features
    - Enhanced descriptions for task management and fuzzy search
    - Complete and accurate documentation of all included extensions

## [2025-11-17] - Theme and Semantic Configuration Integration

### Package Versions

- **R3BL Theme**: 1.0.7 → 1.0.8
- **R3BL Semantic Configuration**: 1.0.3 → 1.0.4
- **R3BL Extension Pack**: 1.0.15 → 1.0.16

### Changes

- **R3BL Theme 1.0.8**: Formalized dependency on semantic configuration
    - Added `extensionDependencies` to automatically install R3BL Semantic Configuration
    - Updated README to explain the relationship between theme and semantic config
    - Users installing the theme now automatically get optimized semantic highlighting

- **R3BL Semantic Configuration 1.0.4**: Clarified relationship with R3BL Theme
    - Updated README to clearly indicate this extension is a companion to R3BL Theme
    - Documented automatic installation when theme is installed
    - Improved documentation on how the extensions work together

## [2025-11-17] - Marketplace Metadata Improvements

### Package Versions

- **R3BL Task Management**: 1.0.3 → 1.0.4
- **R3BL Theme**: 1.0.6 → 1.0.7
- **R3BL Auto Insert Copyright**: 1.2.3 → 1.2.4
- **R3BL Semantic Configuration**: 1.0.2 → 1.0.3
- **R3BL Copy Selection Path and Range**: 1.0.3 → 1.0.4
- **R3BL Fuzzy Search**: 1.0.1 → 1.0.2
- **R3BL Extension Pack**: 1.0.14 → 1.0.15

### Changes

- **All Extensions**: Improved marketplace discoverability
    - Fixed categories: 5 extensions moved from "Other" to appropriate categories
      (Productivity, Formatters, Programming Languages, Themes)
    - Added comprehensive keywords to all extensions for better search results
    - **R3BL Task Management**: Added 9 keywords (task management, workspace, tabs,
      context switching, workflow, task spaces, claude code, productivity, organization)
    - **R3BL Theme**: Added 6 keywords (theme, color theme, dark theme, rust, syntax
      highlighting, r3bl)
    - **R3BL Auto Insert Copyright**: Expanded keywords from 2 to 8 (copyright, license,
      header, automatic, mit, apache, gpl, legal)
    - **R3BL Semantic Configuration**: Added 5 keywords (semantic highlighting, syntax
      highlighting, configuration, rust, settings)
    - **R3BL Copy Selection Path and Range**: Expanded keywords from 5 to 9 (copy,
      selection, path, range, claude, claude code, file reference, line numbers,
      clipboard)
    - **R3BL Fuzzy Search**: Expanded keywords from 5 to 8 (search, fzf, fuzzy, ripgrep,
      find, file search, fuzzy finder, grep)

## [2025-11-17] - Claude Code Integration for Task Management

### Package Versions

- **R3BL Task Management**: 1.0.2 → 1.0.3
- **R3BL Extension Pack**: 1.0.13 → 1.0.14

### Changes

- **R3BL Task Management 1.0.3**: Claude Code integration and UX improvements
    - **Install Claude Code Integration** command installs `/r3bl-task` slash command
        - Creates `.claude/commands/r3bl-task.md` with task management commands
        - Supports `/r3bl-task create|update|load [task_name]` workflow
        - Enables managing task files from Claude Code CLI
    - **Create Task Space from Task File** command for easy task space creation
        - Quick pick shows ONLY unlinked task files (no longer shows already-linked files)
        - Clear messaging when all files are linked or no files exist
        - Pre-fills task space name from filename
        - Creates task space and switches to it in one action
        - **Fixed race condition bug**: Task space now properly activates when created
          from file
    - **Smart prompting** when creating task spaces with linked files
        - Non-intrusive notification offers to install Claude Code integration
        - "Don't Ask Again" option respects user preference
        - Only shows if `.claude/commands/r3bl-task.md` doesn't exist
    - **Silent missing file handling**: Files that can't be opened (e.g., on different
      branch) are silently skipped with console logging instead of showing error
      notifications
    - **Save lifecycle documentation**: Added comprehensive section to README explaining
      when task-spaces.json is saved
    - **Power-user workflow**: Run multiple Claude Code instances in parallel (terminal
      tabs/tmux panes), each working on different tasks, coordinated through a single VS
      Code instance with task spaces
    - New helper methods for task file management in `TaskSpaceManager`

## [2025-11-17] - Task Management Enhancement

### Package Versions

- **R3BL Task Management**: 1.0.1 → 1.0.2
- **R3BL Extension Pack**: 1.0.12 → 1.0.13

### Changes

- **R3BL Task Management 1.0.2**: Move task files to done folder on deletion
    - When deleting a task space with an associated task file, the file is automatically
      moved from `task/` to `task/done/`
    - Creates `task/done/` directory if it doesn't exist
    - Handles filename collisions by adding numeric suffixes (e.g., `task_foo_2.md`,
      `task_foo_3.md`)
    - Shows warning if file cannot be moved but continues with task space deletion
    - Updated deletion confirmation dialog to inform users about file relocation
    - Task files are optional - if no file is associated with a task space, deletion works
      normally without any file operations

## [2025-11-16] - Auto Insert Copyright Bug Fix

### Package Versions

- **R3BL Auto Insert Copyright**: 1.2.2 → 1.2.3
- **R3BL Extension Pack**: 1.0.10 → 1.0.11

### Changes

- **R3BL Auto Insert Copyright 1.2.3**: Fixed duplicate license insertion bug
    - Fixed critical bug where MIT licenses were repeatedly inserted on every tab switch
    - Improved copyright detection to scan first 30 lines for copyright/license keywords
    - Now properly detects MIT license format where "Copyright" appears on line 3
    - Prevents duplicate license headers from being added to files that already have them
    - Enhanced detection logic with hybrid approach: checks single-line formats and scans
      multi-line comment blocks
    - All license formats now properly detected: MIT, Apache2, Apache2OneLine, GPL3

## [2025-11-16] - New Extension: R3BL Fuzzy Search

### Package Versions

- **R3BL Fuzzy Search**: NEW → 1.0.0
- **R3BL Extension Pack**: 1.0.9 → 1.0.10

### Changes

- **R3BL Fuzzy Search 1.0.0**: Initial release of fuzzy search extension
    - Fuzzy search across file contents using fzf and ripgrep
    - Smart search with typo tolerance (e.g., "exprt" finds "export")
    - Results displayed in VS Code's Search Editor format with clickable navigation
    - Results automatically saved to `/tmp/` with query-based filename (spaces →
      underscores)
    - Configurable exclude patterns for files and directories (default: node_modules,
      .git, .vscode, target)
    - Configurable result limit (default: 100, range: 1-10000)
    - Toggle .gitignore respect on/off (enabled by default)
    - Automatically respects .gitignore, .ignore, and .rgignore files
    - Custom keybinding: `Alt+Shift+D` (same for macOS and Linux)
    - Clean UI with visual indicators (■/.□ for gitignore status)
    - Icon buttons for toggling settings and modifying exclude patterns
    - Platform support: macOS and Linux only (Windows not supported)
    - Requires ripgrep (rg) and fzf to be installed on the system

- **R3BL Extension Pack 1.0.10**: Updated to include R3BL Fuzzy Search
    - Added R3BL Fuzzy Search 1.0.0 to extension pack
    - Now provides complete development experience including fuzzy file content search

## [2025-11-14] - Sublime Merge Color Integration

### Package Versions

- **R3BL Theme**: 1.0.5 → 1.0.6
- **R3BL Extension Pack**: 1.0.8 → 1.0.9

### Changes

- **R3BL Theme 1.0.6**: Sublime Merge color scheme integration
    - Updated sidebar background to `#121c26` (exact color from Sublime Merge theme)
    - Changed explorer selection color from blue (`#094771`) to magenta-purple (`#563044`)
    - Updated hover state to `#634a54` for better visual feedback
    - Changed inactive selection to `#46273a` for clearer state differentiation
    - Updated text colors: foreground to `#aaa`, headings to `#ddd`
    - Integrated color palette from custom Sublime Merge theme for consistent aesthetic
    - Enhances overall sidebar visibility and provides a more cohesive color experience

## [2026-04-02] - Dashboard Workflow Major Release

### Package Versions

- **R3BL Task Management**: 1.3.0 → 1.4.0
- **R3BL Extension Pack**: 1.3.2 → 1.3.3

### Changes

- **R3BL Task Management 1.4.0**: Introduction of the **Dashboard Workflow**
    - **Methodology by Nazmul Idris**: A fluid, non-linear task management methodology
      designed for individual developers and AI coding agents.
    - **Active Task Pointer**: Each IDE instance now has an independent "Active Task"
      (HEAD) pointer while sharing the global task definitions.
    - **Next Queue & Previous Stack**: Tasks move dynamically between a FIFO "Next Queue"
      and a LIFO "Previous Stack" (Paused tasks).
    - **1:1 Mapping**: Enforced a strict 1:1 mapping where every Task Space is tied to a
      real `.md` file in the `task/` directory.
    - **Auto-Pickup**: New `.md` files dropped into the `task/` folder are automatically
      detected and added to the Next Queue.
    - **Backlog Support**: Moved tasks to `task/pending/` are relegated to the backlog and
      ignored by the dashboard.
    - **New UI sections**: The `Alt+Shift+T` dialog now clearly separates tasks into
      Active, Next, Paused, and Other sections.
    - **New Commands**:
        - `Alt+Shift+F`: Finish Current Task (Archives `.md` and picks next from queues).
        - `Alt+Shift+J`: Pause current and jump to the first task in the Next Queue.
        - `Move Current Task to Backlog`: Quickly relegate work to `task/pending/`.
    - **Migration Support**: Automatically migrates v3.0 storage to v4.0 and generates
      missing `.md` files for legacy task spaces.

### Package Versions

- **R3BL Copy Selection Path and Range**: 1.0.2 → 1.0.3
- **R3BL Theme**: 1.0.4 → 1.0.5
- **R3BL Extension Pack**: 1.0.7 → 1.0.8

### Changes

- **R3BL Copy Selection Path and Range 1.0.3**: Clickable notification feature
    - Added "Open" button to notification when copying file path and range
    - Click button to navigate directly to the copied file and selection in editor
    - Improves workflow by allowing quick navigation back to copied locations

- **R3BL Theme 1.0.5**: Improved tree structure visibility
    - Updated `tree.indentGuidesStroke` color to `#b58fa399` for better visibility
    - Enhances file explorer tree navigation experience

## [2025-09-08] - Theme Color Refinements

### Package Versions

- **R3BL Theme**: 1.0.1 → 1.0.2
- **R3BL Extension Pack**: 1.0.1 → 1.0.2

### Changes

- **R3BL Theme 1.0.2**: Enhanced UI color refinements for better visual hierarchy
    - Updated tab border and inactive tab background from `#253340` to darker `#202530`
      for improved contrast
    - Changed title bar colors from `#253340` to darker `#1a1f26` for better visual
      separation
    - These subtle color adjustments create a more refined and cohesive dark theme
      experience
    - Improved overall visual hierarchy while maintaining the signature R3BL aesthetic

- **R3BL Extension Pack 1.0.2**: Updated to include latest theme refinements
    - Updated to include R3BL Theme 1.0.2 with improved UI colors
    - Maintains complete development experience with latest visual enhancements

## [2025-01-29] - Semantic Configuration Enhancement

### Package Versions

- **R3BL Semantic Configuration**: 1.0.0 → 1.0.1
- **R3BL Extension Pack**: 1.0.0 → 1.0.1

### Changes

- **R3BL Semantic Configuration 1.0.1**: Enhanced settings management
    - Added duplicate `editor.semanticHighlighting.enabled` detection to prevent conflicts
    - Shows warning if multiple entries found in settings.json (can happen with
      language-specific overrides)
    - Helps prevent configuration conflicts by guiding users to consolidate entries
    - Improved reliability of semantic highlighting configuration

- **R3BL Extension Pack 1.0.1**: Updated to include latest Semantic Configuration
    - Updated dependency to R3BL Semantic Configuration 1.0.1
    - Maintains complete development experience with latest enhancements

## [2025-01-20] - Copyright and Theme Updates

### Package Versions

- **R3BL Auto Insert Copyright**: 1.1.0 → 1.2.0
- **R3BL Theme**: 1.0.0 → 1.0.1

### Changes

- **R3BL Auto Insert Copyright 1.2.0**: New Apache 2.0 one-line license template
    - Added `Apache2OneLine` license option for concise copyright headers
    - Generates single-line format:
      `// Copyright (c) {year} {author}. Licensed under Apache License, Version 2.0.`
    - Alternative to the traditional multi-line Apache 2.0 license block
    - Available in VS Code settings under "Apache 2.0 License (One Line)"
    - Improved copyright detection for all license formats:
        - Fixed `hasCopyright` function to properly detect both single-line and multi-line
          copyright headers
        - Now checks both line 0 (for single-line formats like Apache2OneLine) and line 1
          (for multi-line formats like MIT/Apache2/GPL3)
        - Prevents duplicate copyright insertion when using different license formats

- **R3BL Theme 1.0.1**: Significantly improved comment visibility and readability
    - Updated comment colors from dull `#6272A4`/`#9C8CB2` to bright `#D4C4E8` for better
      contrast
    - Fixed all comment color definitions including:
        - General comments (`comment`, `punctuation.definition.comment`)
        - GraphQL line comments (`comment.line.graphql`)
        - GraphQL documentation strings (`string.block.description.graphql.DOCSTRING`)
        - Unused and wildcard comments
    - Enhanced readability for Rust code comments and all supported languages

## [2025-01-12] - New Extensions Added

### Package Versions

- **R3BL Semantic Configuration**: Initial release 1.0.0
- **R3BL Extension Pack**: Initial release 1.0.0
- **R3BL Auto Insert Copyright**: 1.0.0 → 1.1.0

### Changes

- **R3BL Semantic Configuration 1.0.0**: New extension for enhanced Rust syntax
  highlighting
    - Automatically detects when R3BL Theme is active
    - Offers to apply semantic highlighting automatically
    - Provides commands to enable/disable enhanced highlighting
    - Works seamlessly with rust-analyzer
    - Comprehensive semantic token customizations for Rust development

- **R3BL Extension Pack 1.0.0**: Complete development experience in one package
    - Includes all R3BL extensions plus rust-analyzer
    - Simplified installation process
    - Zero manual configuration required
    - One-click setup for complete R3BL development environment

- **R3BL Auto Insert Copyright 1.1.0**: Updated visual identity
    - Updated logo to unified R3BL cube design
    - Improved consistency across extension family
    - Maintained all existing functionality

### Infrastructure

- **New Build System**:
    - Added `build.sh` script to build all .vsix files without installing
    - Updated `install.sh` to call `build.sh` then install extensions
    - Separated build and install processes for better CI/CD support
- **Enhanced Documentation**: Updated README with detailed build and install instructions
- **Maintainer Guidelines**: Added section for keeping .vsix files up-to-date after
  changes
- **Optimized File Sizes**: Removed large redundant icon files to reduce extension sizes
- **Improved Installation Process**: Extension pack now properly references and installs
  all individual extensions

## [2024-12-04] - Initial Release

### Package Versions

- **R3BL Theme**: Initial release 1.0.0
- **R3BL Auto Insert Copyright**: Initial release 1.0.0

### Changes

- **R3BL Theme 1.0.0**: Custom VSCode theme designed for Rust development
    - Dark theme optimized for code readability
    - R3BL brand styling and colors
    - Support for all major programming languages
    - Professional appearance with carefully selected color palette

- **R3BL Auto Insert Copyright 1.0.0**: Automatic copyright header insertion
    - Automatically adds copyright notices to new files
    - Support for multiple license types (MIT, Apache 2.0, GPL 3.0, custom)
    - Manual command: `Prepend Copyright`
    - Configurable file type support
    - Support for C, C++, C#, CSS, Go, Java, JavaScript, Objective-C, Rust, SCSS, Swift,
      TypeScript, TypeScript React, Vue
    - Full license template support
    - Configurable settings for author and license type

### Infrastructure

- Monorepo structure using npm workspaces
- Unified build and packaging system
- Automated install script for local development
- Shared VSCode configuration and tooling
- Comprehensive documentation with extension icons
