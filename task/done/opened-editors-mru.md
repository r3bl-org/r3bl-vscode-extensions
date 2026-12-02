# Task: Switch `Alt+E` Opened Editors Popup to MRU Order (`r3bl-opened-editors`)

## Overview

Currently, pressing `Alt+E` (`Cmd+E` on macOS) invokes `r3bl-opened-editors.openedEditors`, which delegates to VS Code's built-in `workbench.action.showAllEditors` (`edt ` Quick Access). Because `showAllEditors` lists open tabs in visual tab-bar order and hardcodes initial focus to row 0 (the first tab), the currently active editor/tab is **not** preselected when the popup opens.

Switching the delegated command to `workbench.action.showAllEditorsByMostRecentlyUsed` (`edt mru `) solves this cleanly while preserving pure native delegation:

- **Preselects the active tab**: Because the active editor is the most recently used tab, it is always positioned at row 1 and preselected when the popup opens.
- **Fast MRU bounce-back**: Row 2 is always the previously active tab, making `Alt+E` → `Down` → `Enter` an instant toggle back to the prior file across any split/group.
- **Full native tab & Quick Access support**: Works seamlessly across all editor groups and every tab kind (text files, diffs, settings UI, markdown previews, webviews, notebooks, search editors) with native filename/camelCase fuzzy scoring and zero custom state or runtime dependencies.

---

## Specifications

### 1. Command Delegation (`packages/r3bl-opened-editors/src/extension.ts`)

Update the `r3bl-opened-editors.openedEditors` mapping in `activate()`:

```typescript
{
    id: "r3bl-opened-editors.openedEditors",
    targetCommand: "workbench.action.showAllEditorsByMostRecentlyUsed",
},
```

(`r3bl-opened-editors.focusOpenEditorsView` and `r3bl-opened-editors.focusSidebar` remain unchanged, delegating to `workbench.files.action.focusOpenEditorsView`.)

### 2. Unit Tests (`packages/r3bl-opened-editors/src/__tests__/extension.test.ts`)

Update the `openedEditors` unit test to verify that executing `r3bl-opened-editors.openedEditors` calls:

```typescript
expect(commands.executeCommand).toHaveBeenCalledWith(
    "workbench.action.showAllEditorsByMostRecentlyUsed",
)
```

### 3. Versioning & Documentation

- **Package versions**:
    - `packages/r3bl-opened-editors/package.json`: `1.0.1` → `1.0.2`
    - `packages/r3bl-extension-pack/package.json`: `1.6.4` → `1.6.5`
- **Documentation**:
    - `packages/r3bl-opened-editors/README.md`: Update the `Alt+E` / `Cmd+E` switcher description to note that it opens VS Code's Most Recently Used (`edt mru`) Open Editors picker (`workbench.action.showAllEditorsByMostRecentlyUsed`) with the currently active tab preselected at the top.
    - `packages/r3bl-extension-pack/README.md`: Update the Opened Editors feature/shortcut description to mention MRU ordering with the active tab preselected.
    - `CHANGELOG.md`: Add `[2026-12-02]` entry documenting `r3bl-opened-editors` `1.0.1 → 1.0.2` and `r3bl-extension-pack` `1.6.4 → 1.6.5` (no Table of Contents).

---

## Files to Create / Modify

| File | Action | Description |
| :--- | :--- | :--- |
| `task/opened-editors-mru.md` | **Create** | Task specification and implementation checklist |
| `packages/r3bl-opened-editors/src/extension.ts` | **Modify** | Delegate `r3bl-opened-editors.openedEditors` to `workbench.action.showAllEditorsByMostRecentlyUsed` |
| `packages/r3bl-opened-editors/src/__tests__/extension.test.ts` | **Modify** | Update unit test expectation for `workbench.action.showAllEditorsByMostRecentlyUsed` |
| `packages/r3bl-opened-editors/package.json` | **Modify** | Increment version `1.0.1` → `1.0.2` |
| `packages/r3bl-extension-pack/package.json` | **Modify** | Increment version `1.6.4` → `1.6.5` |
| `packages/r3bl-opened-editors/README.md` | **Modify** | Document MRU ordering and active-tab preselection for `Alt+E` / `Cmd+E` |
| `packages/r3bl-extension-pack/README.md` | **Modify** | Update Opened Editors description in the One-Stop-Shop README |
| `CHANGELOG.md` | **Modify** | Add changelog entry for `r3bl-opened-editors` `1.0.2` and `r3bl-extension-pack` `1.6.5` |

---

## Todo List

### Phase 1: Implementation & Unit Tests
- [x] Update `r3bl-opened-editors.openedEditors` target command to `workbench.action.showAllEditorsByMostRecentlyUsed` in `packages/r3bl-opened-editors/src/extension.ts`
- [x] Update unit test assertion in `packages/r3bl-opened-editors/src/__tests__/extension.test.ts`

### Phase 2: Versioning & Documentation
- [x] Bump version in `packages/r3bl-opened-editors/package.json` (`1.0.1` → `1.0.2`)
- [x] Bump version in `packages/r3bl-extension-pack/package.json` (`1.6.4` → `1.6.5`)
- [x] Update `packages/r3bl-opened-editors/README.md` to reflect MRU ordering and active-tab preselection
- [x] Update `packages/r3bl-extension-pack/README.md` to reflect MRU ordering
- [x] Add `[2026-12-02]` entry to `CHANGELOG.md`

### Phase 3: Build, Install & Verification
- [x] Run `./build.sh r3bl-opened-editors r3bl-extension-pack` and verify compilation, Jest unit tests, and `.vsix` packaging succeed
- [x] Run `./install.sh` to install the updated extensions locally across detected editors for manual testing
