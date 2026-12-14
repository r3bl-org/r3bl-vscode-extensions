---
name: code-review
description: Interactively review code changes chunk by chunk with explicit user approval
---

<!-- R3BL-MANAGED-SKILL: Canonical source in r3bl-vscode-extensions -->

# Interactive Code Review Workflow

Use this skill when the user runs the `/code-review` slash command or uses any of these
natural language triggers:

- "show me the code changes you made here, one chunk at a time interactively. i will type
  'good' if i approve"
- "review the code changes chunk by chunk"
- "interactive code review"
- "review changes interactively"

## Purpose

Provides a structured, low-cognitive-load, interactive code review experience in chat,
paired with opening each file in `antigravity-ide`. Instead of dumping multi-page diffs,
changes are broken into small, single-screen, item-level **chunk-lets** presented one turn
at a time.

## Workflow

### 1. Collect Files & Partition into Item-Level Chunk-lets

1. Collect the ordered list of `M` modified files (from `git diff` or the active
   `task/<name>.md` manual-review checklist).
2. Enforce a strict **single-screen line budget** for every presented snippet:
    - **Target size:** `~30–70` lines per snippet (**hard ceiling: `~90` lines**, roughly
      1–2 terminal screens). Never dump multi-page diffs.
    - **Small files (`<= ~80` diff lines):** Present as a single chunk
      (`### File F of M`).
    - **Larger files (`> ~80` diff lines):** Split into `k` **item-level chunk-lets**
      (`### File F of M (Part c of k)`) in top-to-bottom file order, showing one logical
      AST item at a time:
        1. Module docs (`//!` or top-of-file docblock — split by `# Heading` sections if
           the docblock itself exceeds `~80` lines) + `use` / `import` statements.
        2. One `pub fn` or exported `macro_rules!` per chunk-let (or 2 tiny `<15`-line
           sibling helpers).
        3. One `struct`, `enum`, `trait`, `class`, or `interface` paired with its `impl`
           block (if an `impl` block exceeds `~80` lines, split constructors/core methods
           from trait `impl`s and trivial accessors).
        4. One error type or cohesive `mod *_error` block (`<= ~80` lines; split per error
           enum/struct if larger).
        5. Constants and lookup tables (`mod constants`).
        6. One `#[test]` function (or a test fixture + single test) per chunk-let.

### 2. Present Chunk-lets Iteratively (One Turn per Chunk-let)

For each file `F` of `M` (and part `c` of `k` when split):

1. **Enforce Top-to-Bottom `.rs` File Layout (Once per `.rs` File Before Part 1, Catch-All
   if `/check-code-quality` Was Not Run)**: Before opening or presenting a `.rs` source
   file (excluding `mod.rs` coordinators), check whether its items follow
   progressive-disclosure top-to-bottom order:
    1. `#![...]` / `//!` module docs and `use` imports.
    2. Public API near the top (`pub fn`, exported macros, `pub enum`, `pub struct`).
    3. `impl` blocks immediately following their `enum` or `struct` (then error types and
       private helpers).
    4. Constants and lookup tables (grouped in `mod constants { ... }` when appropriate).
    5. `#[cfg(test)] mod tests` at the bottom. If out of order, non-destructively move
       whole items into place (even if this adds moved-line noise to raw `git diff`) while
       strictly upholding two invariants:
    - **Whole-item moves**: Keep every attached `///` rustdoc block, `#[...]` attribute,
      and `// XMARK:` marker intact with its item (zero deleted comments or logic
      changes).
    - **`macro_rules!` textual scope**: Keep non-exported intra-file `macro_rules!`
      definitions above any items in the same file that invoke them. Run the workspace's
      fast check and formatter from `AGENTS.md` (e.g., `./check.fish --quick` and
      `cargo fmt --all`) after reordering before presenting Part 1 of that file.
2. **Open File in IDE (Once When Entering File `F`)**: Before presenting Part 1 of a file,
   open it in `antigravity-ide` so the user can view surrounding context alongside each
   chunk-let:

    ```bash
    antigravity-ide <file_path>
    ```

    - Invoke `antigravity-ide` directly as a standalone command with a literal path so
      prefix-based auto-approval works (use `BypassSandbox: true` if host PATH / desktop
      IPC is blocked by the sandbox).
    - Do **not** re-run `antigravity-ide` on Parts `2..k` of the same file unless the file
      changed externally or the user asks.
    - Skip opening if the file was deleted.

3. **Heading & Line-Range File Link**:
    - Single-part file: `### File F of M: [file.rs](file:///abs/path/to/file.rs)`
    - Multi-part file:
      `### File F of M (Part c of k): [file.rs](file:///abs/path/to/file.rs#Lstart-Lend) — <Symbol or Section>`
4. **Context & Rationale**: Provide a concise 1–2 sentence explanation of what changed in
   this item and why, explicitly noting whether the item is **modified in place**,
   **brand-new**, **moved unchanged**, or **moved + modified** (calling out the semantic
   delta).
5. **Test Coverage Verification**: On `.rs` files (or whenever `check-test-coverage`
   applies), invoke the `check-test-coverage` skill for the file; for other languages,
   apply the same branch-targeted coverage check:
    - Verify that all custom logic branches, state transitions, and error paths in the
      current item/file are covered by tests (naming the covering test function(s) on
      production items).
    - Confirm zero test bloat (no redundant tests asserting standard library behaviors,
      compiler derives, or third-party macros).
    - Report a concise 1-line coverage status.
6. **Code / Diff Snippet (Unscrambled & Single-Screen)**:
    - **In-place edits:** Provide a clean `diff` block containing **only** the hunk for
      the current item.
    - **Reordered items or brand-new files:** Never paste scrambled raw `git diff` output
      that interleaves `-OldItemA` deletions with `+NewItemB` additions. Instead, either
      show a clean per-item before/after `diff` comparing the item against its own prior
      definition, or show the clean current item in a syntax-highlighted code block (e.g.,
      `rust`) paired with the exact semantic delta in **Context & Rationale**.
7. **Approval Prompt**: Ask:
   `Please reply with **"good"** to approve and move to <next part or File F+1>.`
8. **STOP and WAIT**: Do NOT output subsequent chunk-lets in the same turn. Yield control
   and wait for user input.

### 3. Handle User Feedback

- **Approved ("good", "ok", "lgtm")**:
    - If working on a task file (`task/<name>.md`) and the user just approved the **final
      part** of File `F` (or a single-part File `F`), immediately check off `- [x]` that
      file in the task's "Mandatory manual review" checklist so progress is persisted
      incrementally.
    - Advance to the next chunk-let and present it.
- **Requested Changes / Corrections**:
    1. Make surgical edits to the code using native file editing tools.
    2. Run the workspace's fast check command from `AGENTS.md` (e.g.,
       `./check.fish --quick` or `npm run compile`) to verify correctness.
    3. Re-present the revised chunk-let to the user with the updated snippet/diff.
    4. Wait for approval before proceeding.

### 4. Completion & Final Checklist Update

Once all `M` files (and all their chunk-lets) have been explicitly approved:

1. If working on a task file (e.g., `task/<name>.md`), ensure all parent group checkboxes
   in the "Mandatory manual review" checklist are checked off.
2. Run the workspace formatter from `AGENTS.md` (e.g., `./check.fish --fmt` or
   `prettier --write`) on changed files.
3. Notify the user that all files have been reviewed and approved, and ask how to proceed
   with next steps.

## Related Skills

- `check-test-coverage` - For branch-targeted test coverage and zero bloat verification
- `check-code-quality` - Comprehensive quality checks
- `run-clippy` - Clippy linting and formatting
- `write-documentation` - Rustdoc formatting and intra-doc link validation
