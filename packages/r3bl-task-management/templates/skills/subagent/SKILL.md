---
name: subagent
description:
    Spawn a fresh background worker pinned to gemini-4-neon-xhigh to execute <text>. Use
    via /subagent <text>.
disable-model-invocation: true
---

<!-- R3BL-MANAGED-SKILL: Canonical source in r3bl-vscode-extensions -->

# Subagent (`gemini-4-neon-xhigh`)

This skill executes when the user invokes `/subagent <text>`.

Built-in `invoke_subagent` only accepts coarse model tiers (`inherit`, `flash_lite`,
`flash`, `pro`) and cannot target an explicit model slug. Therefore, this skill explicitly
authorizes calling the native `swarm` tool to spawn one fresh background worker pinned to
`gemini-4-neon-xhigh` per `/subagent <text>` directive.

## Procedure

### 1. Parse `/subagent` Directives

1. Extract every `/subagent <text>` directive from the user's message.
2. If the user submits multiple `/subagent <text>` lines in one multi-line prompt, treat
   each `/subagent <text>` line as an independent directive that spawns its own fresh
   `gemini-4-neon-xhigh` worker.
3. If `<text>` is empty or missing, ask the user what task the `gemini-4-neon-xhigh`
   subagent should perform and stop.

### 2. Assign Unique Roster Name(s)

1. If a swarm is already active in this conversation, call `swarm{action: "status"}` first
   and collect all existing member names across `waiting`, `working`, `stopped`, and
   `killed` states (killed roster names cannot be reused in the same conversation).
2. For each directive, derive a short, descriptive lowercase kebab-case worker name
   `<job>` (`a-z`, `0-9`, `-`, starting with a letter or digit, max 20 chars). Never use
   reserved names (`all`, `coordinator`, `narrator`, `monitor`).
3. If `<job>` already exists in the roster, append `-2`, `-3`, etc. to guarantee
   uniqueness.

### 3. Spawn Fresh `gemini-4-neon-xhigh` Worker(s)

1. For each directive, call `swarm` with:
    - `action`: `"add"`
    - `name`: `"<job>"`
    - `model`: `"gemini-4-neon-xhigh"`
    - `workspace`: `"inherit"` (unless the user explicitly requested `"share"` or
      `"branch"` isolation)
    - `brief`: A self-contained assignment containing:
        - **Task**: The exact `<text>` instruction from the user.
        - **Context**: Any relevant file paths, symbols, or constraints from the current
          conversation (each fresh worker starts with an empty conversation history).
        - **Workspace Rules**: Instruction to follow `AGENTS.md` guardrails (run the
          workspace's fast check command from `AGENTS.md`, e.g., `./check.fish --quick` or
          `npm run compile`; do not run autonomous heavy checks unless `<text>` explicitly
          asks for them).
        - **Completion Protocol**: Instruction to post
          `@coordinator [done] <concise summary of findings, modified files, and verification results>`
          when finished, or `@coordinator [blocked] <question or blocker>` if blocked on
          user input.
2. Keep the swarm minimal: do **not** add `narrator`, `monitor`, or extra verifier
   workers.
3. **Model and Quota Guard**:
    - If `swarm{action: "add"}` rejects `"gemini-4-neon-xhigh"` (due to quota exhaustion
      or model catalog slug naming), call `swarm{action: "models", all: true}` to inspect
      the exact Gemini 4 Neon Extra-High slug and live `quota_remaining` / `quota_resets`.
    - If a matching Neon Extra-High identifier exists with available quota, retry `add`
      once with that exact identifier.
    - If quota is exhausted or Neon Extra-High is unavailable on the account, report the
      exact status to the user and do **not** silently fall back to another model.

### 4. Confirm Launch and Park

1. Reply concisely listing each spawned `<job>` worker and confirming it is pinned to
   `gemini-4-neon-xhigh`.
2. If the `swarm` result includes a non-empty `open_board` string, place it verbatim on
   its own line at the end of your reply (users can also inspect the board with
   `<kbd>Alt</kbd>+<kbd>S</kbd>`).
3. End your turn immediately without polling so the CLI prompt remains interactive while
   worker(s) execute.

### 5. Handle Reactive Wakeup (`@coordinator`)

When woken by a board post mentioning `@coordinator`:

1. Call `read_board` starting from the last sequence number you saw.
2. For each worker that posted `[done]`:
    - If that worker ran with `workspace: "share"` or `workspace: "branch"`, integrate or
      verify its committed changes before killing it (`kill` deletes isolated workspaces).
    - Call `swarm{action: "kill", name: "<job>"}` to terminate only that finished worker
      while leaving any other active workers untouched.
    - Emit a desktop notification (`BypassSandbox: true`, standalone command with plain
      literal arguments):
        ```bash
        notify-send --urgency=normal --expire-time=15000 "Subagent Complete" "<concise status>"
        ```
    - Present the worker's output clearly to the user.
3. For any worker that posted `[blocked]`:
    - Surface the question or blocker to the user while keeping `<job>` in `waiting` state
      (zero idle token cost).
    - Once the user responds, relay the answer via
      `post_message{text: "@<job> <user response>"}` and end your turn to wait for
      `[done]`.
