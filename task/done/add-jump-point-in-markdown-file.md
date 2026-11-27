# Plan: Fallback Line Pinning for Jump Points (`Alt+U`)

## Overview

Extend `Alt+U` (`r3bl-task-management.jumpAndRecord`) in `r3bl-task-management` so that
when the cursor is **not** on a symbol with an external definition (e.g., a line in a
Markdown file such as `task/*.md`, a comment, or a declaration with no external target),
`Alt+U` falls back to **pinning the current line directly** into the active task space's
jump points list instead of doing nothing.

### Behavior Summary

1. **Cursor on a jumpable symbol (external definition exists):**
   - Keeps current behavior: invokes `editor.action.revealDefinition` and records both
     origin (when needed) and destination in `.vscode/jump-points.json`.
2. **Cursor not on a jumpable symbol (no external definition):**
   - Queries `vscode.executeDefinitionProvider` **first** to avoid triggering VS Code's
     `"No definition found for '...'"` tooltip or accidental Peek References.
   - Falls back to recording the current line directly via `JumpPointsManager.recordPoint`.
   - Uses **anywhere deduplication**: if the exact `file:line` is already in the active
     task's jump points, moves `currentIndex` to that existing entry and shows a status
     bar message instead of adding a duplicate.
   - Uses readable **line-text labels** (`preferLineText = true`) for all pinned/fallback
     lines (still extracting `fn`/`struct`/etc. declarations on code declaration lines,
     and falling back to trimmed line text truncated to 40 chars rather than a single
     word under the cursor).
3. **Storage compatibility:**
   - Zero schema changes — stays 100% compatible with `.vscode/jump-points.json` `v3.0`.

---

## Files to Modify

| File | Action | Purpose |
| ---- | ------ | ------- |
| `packages/r3bl-task-management/src/jumpPointNavigator.ts` | **Modify** | Add `hasExternalDefinition`, `RecordPointResult`, `JumpPointsManager.recordPoint`, `preferLineText` labeling, and fallback pinning in `jumpAndRecord` |
| `packages/r3bl-task-management/src/__tests__/__mocks__/vscode.ts` | **Modify** | Add `workspace.asRelativePath` mock helper for `jumpAndRecord` unit tests |
| `packages/r3bl-task-management/src/__tests__/jumpPointNavigator.test.ts` | **Modify** | Add unit tests for `hasExternalDefinition`, `recordPoint`, `preferLineText`, and `jumpAndRecord` fallback/jump flows |
| `packages/r3bl-task-management/package.json` | **Modify** | Bump version `1.5.0 → 1.6.0` and update `jumpAndRecord` command title |
| `packages/r3bl-extension-pack/package.json` | **Modify** | Bump version `1.6.1 → 1.6.2` |
| `packages/r3bl-task-management/README.md` | **Modify** | Document fallback line pinning for `Alt+U` |
| `packages/r3bl-extension-pack/README.md` | **Modify** | Update `Alt+U` action summary |
| `CHANGELOG.md` | **Modify** | Add changelog entry for `r3bl-task-management` 1.6.0 & `r3bl-extension-pack` 1.6.2 |

---

## Checklist

- [x] Implement `hasExternalDefinition`, `JumpPointsManager.recordPoint` (anywhere dedup), `preferLineText` labeling, and `jumpAndRecord` fallback in `jumpPointNavigator.ts`
- [x] Add comprehensive unit tests in `jumpPointNavigator.test.ts`
- [x] Update `package.json` versions, command title, READMEs, and `CHANGELOG.md`
- [x] Run `./build.sh r3bl-task-management r3bl-extension-pack` and verify all tests pass
- [x] Run `./install.sh` so changes are ready to test in Antigravity IDE
