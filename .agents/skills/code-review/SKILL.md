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
paired with opening each chunk's file in `antigravity-ide`. Instead of dumping large
diffs, changes are broken into small, logical, self-contained diff chunks presented one
turn at a time.

## Workflow

### 1. Collect & Partition Diff Chunks

1. Run `git diff` on the current working tree (or inspect specific target files).
2. Partition the changes into small, logical, self-contained chunks:
    - Separate by file whenever possible.
    - For larger files, divide into logical functional blocks (e.g., imports, core logic,
      tests).
3. Determine total chunk count (N).

### 2. Present Chunks Iteratively (One Turn per Chunk)

For each chunk (e.g., Chunk X of N):

1. **Enforce Top-to-Bottom `.rs` File Layout (Catch-All if `/check-code-quality` Was Not
   Run)**: Before opening or presenting a `.rs` source file (excluding `mod.rs`
   coordinators), check whether its items follow progressive-disclosure top-to-bottom
   order:
    1. `#![...]` / `//!` module docs and `use` imports.
    2. Public API near the top (`pub fn`, exported macros, `pub enum`, `pub struct`).
    3. `impl` blocks immediately following their `enum` or `struct` (then error types and
       private helpers).
    4. Constants and lookup tables (grouped in `mod constants { ... }` when appropriate).
    5. `#[cfg(test)] mod tests` at the bottom. If out of order, non-destructively move
       whole items into place (even if this adds moved-line noise to the diff) while
       strictly upholding two invariants:
    - **Whole-item moves**: Keep every attached `///` rustdoc block, `#[...]` attribute,
      and `// XMARK:` marker intact with its item (zero deleted comments or logic
      changes).
    - **`macro_rules!` textual scope**: Keep non-exported intra-file `macro_rules!`
      definitions above any items in the same file that invoke them. Run the workspace's
      fast check and formatter from `AGENTS.md` (e.g., `./check.fish --quick` and
      `cargo fmt --all`) after reordering before presenting the chunk.
2. **Open File in IDE**: Before presenting the chunk, open the file in `antigravity-ide`
   so the user can view surrounding context alongside the diff:

    ```bash
    antigravity-ide <file_path>
    ```

    - Invoke `antigravity-ide` directly as a standalone command with a literal path so
      prefix-based auto-approval works (use `BypassSandbox: true` if host PATH / desktop
      IPC is blocked by the sandbox).
    - Skip opening if the file was deleted in this chunk.

3. **Heading & File Link**: `### Chunk X of N: path/to/file.rs` (use clickable markdown
   file links).
4. **Context & Rationale**: Provide a concise 1-2 sentence explanation of what changed in
   this chunk and why.
5. **Test Coverage Verification**: For `.rs` files (or whenever `check-test-coverage`
   applies), invoke the `check-test-coverage` skill for the modified file; for other
   languages, apply the same branch-targeted coverage check:
    - Verify that all custom logic branches, state transitions, and error paths in this
      file/chunk are covered by tests.
    - Confirm zero test bloat (no redundant tests asserting standard library behaviors,
      compiler derives, or third-party macros).
    - Report a concise 1-line coverage status.
6. **Diff Snippet**: Provide a clean `diff` code block containing only the relevant hunk.
7. **Approval Prompt**: Ask:
   `Please reply with **"good"** to approve and move to Chunk X+1.`
8. **STOP and WAIT**: Do NOT output subsequent chunks in the same turn. Yield control and
   wait for user input.

### 3. Handle User Feedback

- **Approved ("good", "ok", "lgtm")**: Advance to the next chunk and present it.
- **Requested Changes / Corrections**:
    1. Make surgical edits to the code using native file editing tools.
    2. Run the workspace's fast check command from `AGENTS.md` (e.g.,
       `./check.fish --quick` or `npm run compile`) to verify correctness.
    3. Re-present the revised chunk to the user with the updated diff.
    4. Wait for approval before proceeding.

### 4. Completion & Checklist Update

Once all N chunks have been explicitly approved:

1. If working on a task file (e.g., `task/<name>.md`), check off the corresponding files
   in the "Mandatory manual review" checklist.
2. Run the workspace formatter from `AGENTS.md` (e.g., `./check.fish --fmt` or
   `prettier --write`) on changed files.
3. Notify the user that all chunks have been reviewed and approved, and ask how to proceed
   with next steps.

## Related Skills

- `check-test-coverage` - For branch-targeted test coverage and zero bloat verification
- `check-code-quality` - Comprehensive quality checks
- `run-clippy` - Clippy linting and formatting
- `write-documentation` - Rustdoc formatting and intra-doc link validation
