Task: Fix Fresh Install Task Spaces

# Overview

Fresh-install restores of Antigravity IDE (`agy-ide`) and VS Code / VSCodium fail to
restore `r3bl-task-management` spatial context on first launch, and stale
`.vscode/task-spaces.json` entries silently fail to open tabs and wipe saved tab lists
when switched away.

**Observable success criteria:**

- On startup, `r3bl-task-management` enforces the strict 1:1 `task/*.md` contract by
  pruning orphaned Task Spaces whose `taskFile` no longer exists on disk (including stale
  `taskSpaceStackIds`, `activeTaskSpaceId`, and scoped jump points).
- Switching to or restoring a Task Space with missing tab files surfaces a status-bar
  warning instead of failing silently, and does not overwrite saved tabs when the user
  leaves without modifying tabs.
- `r3bl-workspace-state-load` pre-seeds `workspaceStorage/<hash>/` on fresh machines for
  any backed-up workspace folder that exists locally on disk, so opening a repo for the
  first time immediately restores its active Task Space, tabs, and MRU ordering.

**Root causes:**

1. `r3bl-workspace-state-load` skips any IDE or workspace lacking a pre-existing
   `workspaceStorage/<hash>/workspace.json` directory, so fresh installs drop all
   `R3BL.r3bl-task-management` state until the user manually opens each repo and re-runs
   restore.
2. `TaskSpaceManager.initialize()` calls `discoverUnlinkedTaskFiles()` for externally
   added files, but has no symmetric startup cleanup for files deleted, archived, or
   renamed outside the IDE.
3. `openSingleTab()` swallows missing-file errors to `console.log`, and
   `captureOutgoingActiveTabs()` blindly persists whatever tabs happened to open (often
   `[]`), wiping the outgoing Task Space's saved tabs.

# Direction & Guardrails

## Architectural Boundaries

- **Layer 2 (`~/repos/r3bl-vscode-extensions`, `r3bl-task-management`):** Owns strict 1:1
  startup reconciliation against `task/*.md`, visible missing-tab feedback on restore, and
  non-clobbering outgoing tab capture.
- **Layer 1 (`~/scripts`, `r3bl-workspace-state-etl.fish`):** Owns cross-machine Linux
  `workspaceStorage` pre-seeding during `r3bl-workspace-state-load`.

## Invariants & Constraints

- **Execution order:** Implement and locally test Layer 2 first while `nazmul-mobile`'s
  `~/repos/roc` is still in its broken state, then apply Layer 1 to pre-seed `roc` and all
  untouched local repos, then publish Layer 2 only after manual verification passes.
- **Strict 1:1 contract:** Every Task Space in `.vscode/task-spaces.json` must map to an
  existing `task/*.md` file on disk. Startup pruning mirrors live `onDidDelete` semantics
  unconditionally, without special-case UI badges.
- **No lingering tab-save suppression:** Track an in-memory `incompleteRestoreTaskSpaceId`
  only when a restore skips one or more missing files. Clear it synchronously inside
  `onDidChangeTabs` (immediately after the file-watcher sync check, before the 500ms
  debounce), inside `updateTaskSpaceTabs()`, on every next restore, and whenever
  `activeTaskSpaceId` changes via a centralized setter. Legitimate tab closes must always
  persist.
- **Deterministic Linux `workspaceStorage` hash:** Verified against Antigravity IDE's
  `main.js`: Linux computes `md5(fsPath + str(os.stat(fsPath).st_ino))` and uses a single
  SQLite table `ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)`. Never
  pre-seed directories for repos that do not exist locally on disk.
- **Preserve `roc` active release tabs:** Before activating strict 1:1 pruning on `roc`,
  repoint `0d1f06d9` (`task/prepare-v0.8.0-meta-task.md`, 34 live tabs) to
  `task/task_prepare_v0_8_0_meta_task.md` while keeping UUID `0d1f06d9` intact and
  removing its empty duplicate (`57e5239e`), so `nazmul-desktop` and `auto_synced` state
  remain aligned.
- **Non-goal:** Leave KDE `kwinrulesrc` untouched (KWin 6.8 -> 6.7 schema mismatch
  resolves once TUXEDO OS upgrades Plasma).

## Candidate Modules

- `packages/r3bl-task-management/src/taskSpaceManager.ts`
- `packages/r3bl-task-management/src/extension.ts`
- `packages/r3bl-task-management/src/__tests__/`
- `packages/r3bl-task-management/package.json`,
  `packages/r3bl-extension-pack/package.json`, `CHANGELOG.md`
- `~/scripts/fish/commands/individual-backup-restore/vscode/r3bl-workspace-state-etl.fish`
- `~/scripts/tests/unit/11-test-vscode-sync.fish`

# Implementation Plan

## Phase 1: Extension Resilience & Pruning

Implement strict 1:1 startup reconciliation, non-silent missing-tab warnings, and the
non-clobbering outgoing tab guard in `r3bl-task-management`.

- [x] Add startup orphan pruning in `TaskSpaceManager.initialize()` that removes Task
      Spaces whose `taskFile` is missing on disk, cleans `taskSpaceStackIds`, reconciles
      `activeTaskSpaceId`, deletes scoped jump points (initializing `jumpPointsManager`
      first), and saves once if anything changed.
- [x] Update `openSingleTab()` and `diffSwitchToTaskSpace()` to count missing files,
      surface a status-bar warning when files are skipped, and record
      `incompleteRestoreTaskSpaceId`.
- [x] Guard `captureOutgoingActiveTabs()` against clobbering `space.tabs` when
      `incompleteRestoreTaskSpaceId` matches, and clear the flag synchronously in
      `onDidChangeTabs` (pre-debounce), in `updateTaskSpaceTabs()`, and on every
      `activeTaskSpaceId` transition via centralized `setActiveTaskSpaceId()`.
- [x] Add Jest unit tests covering startup pruning, missing-tab reporting,
      incomplete-restore protection, and immediate user tab-close persistence (<500ms
      race) — 6/6 suites, 83/83 tests passing.
- [x] Bump `r3bl-task-management` (`1.8.2` → `1.8.3`) and `r3bl-extension-pack` (`1.7.2` →
      `1.7.3`), update `CHANGELOG.md`, run
      `./build.sh r3bl-task-management r3bl-extension-pack`, and install locally with
      `./install.sh`.
- [x] **Mandatory manual review**:
    - [x] `packages/r3bl-task-management/src/taskSpaceManager.ts`
    - [x] `packages/r3bl-task-management/src/extension.ts`
    - [x] `packages/r3bl-task-management/src/__tests__/startupReconciliation.test.ts`
    - [x] `packages/r3bl-task-management/package.json`
    - [x] `packages/r3bl-extension-pack/package.json`
    - [x] `CHANGELOG.md`

## Phase 2: Local Extension Verification

Test the locally installed extension against `nazmul-mobile`'s current state before
applying Layer 1.

- [x] One-time repair in `~/repos/roc/.vscode/task-spaces.json`: repoint UUID `0d1f06d9`
      to `task/task_prepare_v0_8_0_meta_task.md` (preserving its 34 tabs and UUID) and
      drop empty duplicate `57e5239e`.
- [x] Reopen `agy-ide` on `~/repos/roc` and verify startup pruning removes the 35 orphaned
      entries (including `make-0.8.0-release.md` and stale stack entries
      `fix-isatty-logic.md` / `fs-path-tests-refactor.md`) and leaves clean Task Spaces.
- [x] Manually verify missing-tab warning, non-clobbering switch away, and normal tab
      close persistence; then close `agy-ide`.
- [x] **Mandatory manual review**:
    - [x] Confirm Phase 2 manual test passed before proceeding to Phase 3.

## Phase 3: Fresh-Install State Pre-Seeding

Implement Layer 1 in `~/scripts` so fresh installs restore all local repos on first
launch.

- [x] Update `r3bl-workspace-state-load` in `r3bl-workspace-state-etl.fish` to create
      `workspaceStorage/` when an IDE's `User` directory exists and to pre-seed
      `<md5(fsPath + st_ino)>/workspace.json` + `state.vscdb` (`ItemTable`) for backed-up
      repos that exist locally on disk (skipping missing repos). Also stripped `$HOME/`
      first in `_normalize_folder_uri` so test/custom `$HOME` round-trips cleanly.
- [x] Add unit tests in `~/scripts/tests/unit/11-test-vscode-sync.fish` covering
      pre-seeding, exact hash derivation, URL-encoded spaces, skipping absent repos, and
      idempotent re-runs; verified isolated test execution against `/var/tmp`.
- [x] Run `r3bl-workspace-state-load` on `nazmul-mobile` and verify all 8 local repos are
      seeded in `~/.config/Antigravity IDE/User/workspaceStorage/` (plus 5 in Code, 2 in
      VSCodium; 4 absent repos skipped).
- [x] Reopen `agy-ide` on `~/repos/roc` (verify 34 tabs + 126 MRU restored) and on an
      untouched repo (e.g., `~/repos/roc-binaries`) to confirm first-open restoration.
- [x] Run `env-save -w`.
- [x] **Mandatory manual review**:
    - [x] `~/scripts/fish/commands/individual-backup-restore/vscode/r3bl-workspace-state-etl.fish`
    - [x] `~/scripts/tests/unit/11-test-vscode-sync.fish`

## Phase 4: Release & Publish

Publish the verified extension updates across the fleet.

- [x] Commit and push `r3bl-vscode-extensions` changes.
- [x] Run `./publish.sh` to publish `r3bl-task-management` and `r3bl-extension-pack` to VS
      Marketplace and Open VSX.
- [x] **Mandatory manual review**:
    - [x] Confirm release and archive `task/task_fix_ext_fresh_install.md`.
