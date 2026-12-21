# Development Guide for R3BL VSCode Extensions

## AI Agent Security & System Integrity Mandates

To prevent catastrophic system failures, all LLM coding agents (such as `agy-cli`) MUST
adhere to these strict guardrails. These mandates take absolute precedence over any "YOLO"
mode or perceived "fixes."

### 1. Critical Directory Protection

Recursive operations (`chown -R`, `chmod -R`, `rm -rf`) are STRICTLY PROHIBITED on the
following top-level system directories and their contents:

- `/` (Root)
- `/usr` (System binaries and libraries)
- `/etc` (System configuration)
- `/bin`, `/sbin`, `/lib`, `/lib64` (Essential system paths)
- `/boot` (Bootloader and kernels)
- `/var` (Variable data, including system logs and databases)

### 2. Ownership & Integrity

- **Root Ownership:** System directories and binaries MUST remain owned by `root`. The
  agent must NEVER suggest or execute a change of ownership for system-managed paths to a
  non-root user.
- **Privilege Escalation:** Do not modify the `setuid` or `setgid` bits of any system
  binary (e.g., `sudo`, `pkexec`, `mount`) unless specifically instructed by the user to
  fix a verified corruption.

### 3. Execution Safety

- **Explicit Paths Only:** All `sudo` commands involving recursive changes or deletions
  MUST use absolute paths. The use of wildcards (`*`) or relative paths (`.`) with
  `sudo chown/chmod/rm` is forbidden.
- **Verification First:** Before suggesting a permissions fix, the agent must first verify
  the current state using `ls -ld` or `stat`.
- **Destructive Warning:** Any command that modifies system-wide permissions or ownership
  must be explicitly flagged to the user with a explanation of the risks, even in YOLO
  mode.

---

Ask for clarification immediately on important choices or ambiguities. Take your time with
changes—slow, steady, and careful work beats fast and careless.

## Standard Workflow (Alignment -> Plan -> Execute)

To ensure safety and alignment, always start by clarifying the scope of work. Ask the
user: "Are we starting:

1. a **new task**,
2. continuing an **existing task**, or
3. doing **one-off work**? (Please respond with 1, 2, or 3)"

### 1. New Task (Plan -> Task File -> Execute)

Follow this "slow and steady" workflow for all non-trivial changes:

- **Directional Plan & Task File:** Research the problem space and write a lean,
  high-level directional plan to `task/<name>.md` capturing the goal/root cause,
  architectural boundaries, invariants, candidate modules, and phased outcomes. Avoid
  unverified conjecture (no speculative code blocks or guessed signatures). Do not edit
  source files during planning.
- **Manual Review:** Wait for the user to manually review and **explicitly approve** the
  task file before starting implementation.
- **Iterative Implementation:** Implement phase-by-phase, verifying with tests/builds and
  progressively updating verified phase notes and modified-file review checklists.

### 2. Existing Task

- **Load Task:** Identify the active task in the `task/` directory and load it.
- **Resume:** Resume work from the next unchecked step after confirming with the user.

### 3. One-off Work

- For simple, isolated changes that do not require formal planning or task tracking,
  proceed directly to research and implementation.

---

## Output & Context Discipline

- **Default Communication Style (Caveman Mode)**: Always communicate in Caveman mode by
  default:
    - **Answer First**: Direct answer, then reason, then next step. No intro or outro.
    - **Eliminate Ceremony**: No greetings, filler, signoffs, or recaps.
    - **Payload Verbatim**: Code blocks, diffs, commands, file paths, numbers, and errors
      remain 100% exact.
    - **Concise Phrasing**: Short, active sentences. Omit optional filler words.
    - **Exceptions**: Use full plain English only for critical security warnings or
      required clarifications.
    - **Exit Condition**: Revert to normal style only if user explicitly says "normal
      mode" or "stop caveman".

---

## Local Workflows (.agents/)

For repo-specific or extension-synced task workflows, capabilities live in `.agents/`.
When a task matches a skill:

1. Look inside `.agents/skills/` (or `~/.gemini/antigravity-cli/skills/` for global
   skills).
2. Read the `SKILL.md` instructions inside that folder.
3. Execute the workflow steps cleanly.

## File Operations

Always use `git mv` instead of `mv` when moving or renaming files. This preserves git
history and ensures the move is tracked as a rename rather than a delete + create.

## Building Extensions

Always use `./build.sh` to build extensions, not direct `npx webpack` or `npm run compile`
commands. `build.sh` compiles, runs tests, and packages the `.vsix` files. Running webpack
directly only updates `dist/` but does not repackage the `.vsix`, so `./install.sh` will
install a stale bundle.

`build.sh` can build all extensions (default when run without arguments) or specific
extensions for fast incremental builds:

```bash
./build.sh <extension-name> [extension-name...]
# Examples:
./build.sh r3bl-semantic-config
./build.sh r3bl-semantic-config r3bl-extension-pack
```

## Installing Extensions

Always use `./install.sh` to install all built extensions locally across all detected
editors (`code`, `code-insiders`, `codium`, `codium-insiders`, and `antigravity-ide`).

After installing the `.vsix` bundles, `./install.sh` automatically unpins `r3bl.*` entries
(`.metadata.pinned = false`) in each editor's `extensions.json`. VS Code / VSCodium /
Antigravity CLI `.vsix` installs default to `"pinned": true`, which would otherwise block
future VS Marketplace / Open VSX auto-updates when newer versions are published from
another machine. Unpinning never downgrades local dev builds (`outdated` requires a
strictly higher gallery version).

## Context Guardrail

You do not have the full codebase in memory. Actively use search and file-reading tools to
gather local context. If a request requires system-wide knowledge, global refactoring, or
sweeping architectural changes, **DO NOT GUESS**. Stop and ask the user to provide broader
context. Always follow the **Standard Workflow** and do not skip the alignment or approval
steps.

## Skills Location

This extension bundles only the task-management skills (`r3bl-task`, `audit-task`,
`fix-issue`) in `packages/r3bl-task-management/templates/skills/` and syncs them into
`<workspace>/.agents/skills/`.

- **Single Source of Truth (`R3BL-MANAGED-SKILL`)**: Every file in
  `packages/r3bl-task-management/templates/skills/` carries
  `<!-- R3BL-MANAGED-SKILL: Canonical source in r3bl-vscode-extensions -->`. Always edit
  templates here first (and mirror them to `.agents/skills/` after `oxfmt` formatting in
  `./build.sh`) — never leave managed skill edits only in downstream repos'
  `.agents/skills/`, or the next extension reload will overwrite them back to the older
  bundled template.
- **Keep Managed Skills Repo-Agnostic**: Avoid hardcoding downstream repo-specific scripts
  or crate names as primary instructions; prefer portable commands with repo wrappers
  noted as optional shortcuts.

## Project Overview

This is a monorepo containing multiple R3BL VSCode extensions and shared infrastructure.

### VSCode Extensions (User-Facing)

These are installable extensions published to the VSCode Marketplace:

```
packages/
├── r3bl-extension-pack/                # Extension pack (installs all R3BL extensions)
├── r3bl-theme/                         # Dark themes (R3BL, 2026, 2027 + No Italic) & R3BL 2027 Icons
├── r3bl-auto-insert-copyright/         # Copyright insertion extension
├── r3bl-semantic-config/               # Semantic highlighting, rustdoc tools & theme sync
├── r3bl-task-management/               # Task space management extension
├── r3bl-copy-selection-path-and-range/ # Copy file paths with selection ranges extension
├── r3bl-fuzzy-search/                  # Fuzzy file search extension
├── r3bl-opened-editors/                # Opened editors sidebar view extension
└── r3bl-formatter/                     # Zero-npm-dependency standalone formatter (powered by oxfmt)
```

### Infrastructure Packages (Internal)

These provide shared functionality and are used by the extensions above:

```
packages/
├── r3bl-shared/                      # VSCode extension providing centralized services
│                                     # (message queue, shared state coordination)
│                                     # Automatically installed as extensionDependency
└── r3bl-common-code/                 # NPM package with common utilities
                                      # (shared TypeScript code, helpers)
                                      # Used as local npm dependency
```

**Architecture Notes:**

- `r3bl-shared` is a VSCode extension that owns centralized state (message queues,
  configuration)
- `r3bl-common-code` is an NPM package with pure utilities (no VSCode-specific state)
- User-facing extensions depend on both for shared functionality
- Each extension maintains its own `package.json` and can be developed independently while
  sharing common tooling

**Architecture Diagram:**

```
User Installs Extension Pack
         ↓
    [r3bl-extension-pack]  ← Meta-package (no code, just installs dependencies)
         ↓
    ┌────┴─────┬──────────────┬───────────────┬─────────────┐
    ↓          ↓              ↓               ↓             ↓
[r3bl-theme] [r3bl-task-...] [r3bl-fuzzy-...] [r3bl-copy-...] [etc.]
    ↓          ↓              ↓               ↓             ↓
    └──────────┴──────────────┴───────────────┴─────────────┘
         ↓                                    ↓
    [r3bl-shared]                      [r3bl-common-code]
    (VSCode extension)                   (npm package)
    Runtime services API                 Compile-time utilities
```

**Component Roles:**

- **r3bl-extension-pack**: Meta-package that installs all user-facing extensions (no code,
  pure convenience)
- **r3bl-shared**: VSCode extension providing runtime services (message queue, centralized
  configuration)
    - Loaded at runtime by VSCode
    - Accessed via extension API: `vscode.extensions.getExtension('R3BL.r3bl-shared')`
    - Auto-installed via `extensionDependencies` in each extension's package.json
- **r3bl-common-code**: NPM package with compile-time utilities (wrapper functions, type
  definitions, and shared theme constants)
    - Bundled into runtime extensions via webpack and imported at build time by
      `r3bl-theme`'s static theme generator
    - Used as local dependency: `"r3bl-common-code": "file:../r3bl-common-code"`
    - Provides simplified API wrappers that call r3bl-shared services plus shared theme
      constants (`themeConstants.ts`)

## Using R3BL Shared Extension API

**r3bl-shared** provides centralized services (like status bar message queue) for all R3BL
extensions.

### Declaring the Dependency

All R3BL extensions **must** declare their dependency on r3bl-shared in `package.json`:

```json
{
    "extensionDependencies": ["R3BL.r3bl-shared"]
}
```

This ensures VSCode loads r3bl-shared before your extension, guaranteeing the API is
available.

### Using the Status Bar Message Queue

**Usage example:**

```typescript
const sharedExt = vscode.extensions.getExtension("R3BL.r3bl-shared")
if (sharedExt?.isActive && sharedExt.exports?.showStatusBarMessage) {
    sharedExt.exports.showStatusBarMessage("Task created!", "success")
} else {
    vscode.window
        .showErrorMessage(
            "R3BL Shared extension is not active. Please ensure it is installed and enabled.",
            "Install Extension",
        )
        .then((choice) => {
            if (choice === "Install Extension") {
                vscode.env.openExternal(
                    vscode.Uri.parse("vscode:extension/R3BL.r3bl-shared"),
                )
            }
        })
}
```

**Available message types:** `'info'`, `'success'`, `'warning'`, `'error'`

**Why this approach?**

- Centralized FIFO queue ensures messages don't overlap
- Direct API calls - no wrapper imports needed
- VSCode manages extension loading order via `extensionDependencies`

See `packages/r3bl-shared/README.md` for more details.

## Using R3BL Common Code Utilities

**r3bl-common-code** provides simplified utilities for calling r3bl-shared APIs from
TypeScript code.

### Installing the Dependency

All R3BL extensions that use common utilities must declare their dependency in
`package.json`:

```json
{
    "dependencies": {
        "r3bl-common-code": "file:../r3bl-common-code"
    }
}
```

### Using the Simplified Status Bar Message Utility

**Simplified usage with r3bl-common-code:**

```typescript
import { showStatusBarMessage } from "r3bl-common-code"

// Simple, clean API call
showStatusBarMessage("Task created!", "success")
showStatusBarMessage("Please check your settings", "warning")
```

**Benefits:**

- Reduces 9 lines of boilerplate to 2 lines
- Automatic error handling with fallback UI
- Type-safe API with `StatusBarMessageType` enum
- No need to manage extension activation state

**Available message types:** `'info'`, `'success'`, `'warning'`, `'error'`

### Available Utilities

The `r3bl-common-code` package exports:

- **Runtime API Wrappers (`src/index.ts`)**:
    - `showStatusBarMessage(message: string, type: StatusBarMessageType)` - Type-safe
      wrapper for status bar messages
    - `callSharedAPI(apiMethod: string, ...args: any[])` - Generic API caller for
      extensibility
    - `StatusBarMessageType` - Type definition for message types
- **Shared Theme Constants (`src/themeConstants.ts`)**:
    - Theme & icon identifiers (`ITALIC_THEMES`, `NO_ITALIC_THEMES`, `ALL_R3BL_THEMES`,
      `R3BL_2027_THEMES`, `R3BL_2027_ICON_THEME_ID`)
    - Cross-theme static workbench/editor color overlays (`SHARED_INLAY_HINT_COLORS`,
      `SHARED_ERROR_LENS_COLORS`, `SHARED_LINE_HIGHLIGHT_COLORS`, `SHARED_CURSOR_COLORS`)
    - Comment brightness palettes and scopes (`COMMENT_COLORS`, `COMMENT_DESCRIPTIONS`,
      `COMMENT_SCOPES`)
    - Semantic token rules (`BASE_SEMANTIC_RULES`, `SEMANTIC_RULES_ITALIC`,
      `SEMANTIC_RULES_NO_ITALIC`)

> **Important:** Keep `packages/r3bl-common-code/src/themeConstants.ts` completely free of
> `vscode` runtime imports so plain Node.js build scripts (`generateThemes.ts`) and Jest
> unit tests can import `r3bl-common-code/dist/themeConstants` directly.

### Architecture

The `r3bl-common-code` package:

- Is compiled automatically by `./build.sh` with `tsc` to separate `.js` and `.d.ts` files
  in `dist/` before any target extension is built
- Provides proper type definitions for TypeScript intellisense
- Includes complete error handling with marketplace link fallback
- Works seamlessly with `r3bl-shared` extension via runtime API calls and acts as the
  single source of truth for theme rules shared between `r3bl-theme` and
  `r3bl-semantic-config`

## Theme Generation Pipeline (`r3bl-theme`)

All 6 color theme files in `packages/r3bl-theme/themes/` (`R3BL Theme`, `R3BL 2026 Theme`,
`R3BL 2027 Theme`, and their `(No Italic)` variants) are **generated artifacts**—**never
hand-edit `packages/r3bl-theme/themes/*.json` directly**.

- **Edition Sources (`packages/r3bl-theme/src/editions/`)**:
    - `r3bl-theme.edition.jsonc` — Classic R3BL dark palette
    - `r3bl-2026.edition.json` — Modernized 2026 deep `#0e0f10` dark palette
    - `r3bl-2027.edition.json` — Darkened `#16171f` / `#121219` / `#0c0d12` variant
      derived from Catppuccin Mocha workbench, TextMate, and Neovim rainbow bracket base
- **Bundled Icon Theme (`packages/r3bl-theme/icons/r3bl-2027-icons/`)**:
    - Contributed as `r3bl-2027-icons` (`R3BL 2027 Icons`) and automatically activated by
      `r3bl-semantic-config` when selecting either `R3BL 2027 Theme` variant
- **Static Generator (`packages/r3bl-theme/src/generateThemes.ts`)**:
    - Merges shared color overlays (`SHARED_INLAY_HINT_COLORS`,
      `SHARED_ERROR_LENS_COLORS`, `SHARED_LINE_HIGHLIGHT_COLORS`, `SHARED_CURSOR_COLORS`)
      from `r3bl-common-code/src/themeConstants.ts` over each edition's `colors`
    - Normalizes generic comment scopes to the default `dim` (`#8B949E`) non-italic rule
    - Applies `SEMANTIC_RULES_ITALIC` / `SEMANTIC_RULES_NO_ITALIC` and strips all `italic`
      `fontStyle` modifiers from `(No Italic)` variants
- **Modifying Themes**:
    - For **cross-theme rules** (shared across all 6 themes), edit
      `packages/r3bl-common-code/src/themeConstants.ts` (and `generateThemes.ts` if adding
      a new constant)
    - For **edition-specific palette colors**, edit the corresponding file in
      `packages/r3bl-theme/src/editions/`
    - Run `./build.sh r3bl-theme`, which compiles `r3bl-common-code`, regenerates all 6
      files in `themes/`, formats them with `oxfmt`, and runs Jest zero-drift verification
      (`packages/r3bl-theme/src/__tests__/generateThemes.test.ts`)

## Modifying Existing Extensions

**When you make changes to an existing extension, follow these steps:**

### 1. Make Code Changes

Edit the source code in `packages/extension-name/src/`

### 2. Update Extension Version

In `packages/extension-name/package.json`, increment the version number:

```json
{
    "version": "1.2.0" // Increment from 1.1.0
}
```

**Important:** Version numbers must follow semantic versioning (MAJOR.MINOR.PATCH).

### 3. Update Extension Pack Version

In `packages/r3bl-extension-pack/package.json`, also increment the version to reflect that
it includes the updated extension:

```json
{
    "version": "1.0.5" // Increment version to show pack includes updated extensions
}
```

⚠️ **Always update both the extension's version AND the extension pack version!**

### 4. Build and Generate Artifacts

```bash
# Build only the changed extension and the extension pack (fast):
./build.sh extension-name r3bl-extension-pack

# Or build all extensions in the monorepo:
./build.sh
```

This script automatically:

- Compiles TypeScript extensions
- Runs unit tests for extensions that have them — test failures block packaging
- Generates new .vsix files with the correct versioned names
- **Removes all outdated versions** of the extension (e.g., `r3bl-theme-1.0.2.vsix` is
  deleted when building 1.0.3)
- Creates the extension pack with all current extension versions

### 5. Test the Changes (Optional but Recommended)

```bash
./install.sh
```

This installs the newly built extensions to your local VSCode/Insiders.

### 6. Commit Your Changes

Do not include any AI attribution in commit messages. This means no generated-by banners
or AI `Co-Authored-By:` trailing lines.

```bash
git add packages/extension-name/src/ packages/extension-name/package.json packages/r3bl-extension-pack/package.json
git commit -m "[extension-name] Description of changes"
```

### 7. Publish to Both Marketplaces (Optional)

R3BL extensions are published to **both** the Visual Studio Marketplace and Open VSX
Registry (for VSCodium users).

```bash
# Publish specific extensions by name
./publish.sh r3bl-task-management r3bl-extension-pack

# Run without args to see available extensions
./publish.sh
```

The `publish.sh` script:

- Publishes only the extensions you specify as arguments
- Reads tokens from environment variables (set in `~/.profile`)
- Publishes to both VS Marketplace and Open VSX

**Setting up tokens:**

Add to `~/.profile` (or `~/.bashrc`/`~/.zshrc`):

```bash
export VSCE_PAT="your-vs-marketplace-token"
export OVSX_PAT="your-open-vsx-token"
```

Then reload: `source ~/.profile`

**Token sources:**

- `VSCE_PAT`: Azure DevOps at https://dev.azure.com/nazmul0206/_usersSettings/tokens
- `OVSX_PAT`: Open VSX at https://open-vsx.org/user-settings/tokens

**Note:** Publishing makes extensions publicly available. Only do this after thorough
testing.

### Key Points for Modifications

- ✅ Version numbers must match between `package.json` and generated `.vsix` filenames
- ✅ Scripts automatically clean up old versions - no manual file deletion needed
- ✅ Always update both the extension's version AND the extension pack version
- ✅ Both `build.sh` and `install.sh` dynamically read versions from `package.json`
- ✅ **Maintain the "One-Stop Shop"**: If shortcuts or configuration settings change in
  any extension, update the comprehensive `README.md` in `packages/r3bl-extension-pack/`.

## Creating New Extensions

**To add a new extension to the monorepo:**

### 1. Create the Extension Directory

```bash
mkdir -p packages/r3bl-new-extension/src
```

### 2. Copy Structure from Existing Extension

```bash
cp -r packages/r3bl-task-management/{package.json,tsconfig.json,webpack.config.js,.vscodeignore} packages/r3bl-new-extension/
```

### 3. Update Extension Metadata

In `packages/r3bl-new-extension/package.json`:

```json
{
    "name": "r3bl-new-extension",
    "displayName": "R3BL New Extension",
    "version": "1.0.0",
    "publisher": "R3BL",
    "description": "Description of what this extension does"
}
```

### 4. Implement Your Extension

Create the source code in `packages/r3bl-new-extension/src/`

### 5. Add Extension to Extension Pack

In `packages/r3bl-extension-pack/package.json`, add to the `extensionPack` array:

```json
{
    "version": "1.0.X", // Increment
    "extensionPack": [
        "R3BL.r3bl-theme",
        "R3BL.r3bl-auto-insert-copyright",
        "R3BL.r3bl-semantic-config",
        "R3BL.r3bl-task-management",
        "R3BL.r3bl-new-extension" // ← Add here
    ]
}
```

### 6. Update README.md

- Add a section under "Individual Extensions"
- Update the "Extension Pack" description
- Update the "Structure" section
- **Do NOT add a Table of Contents** (never use `doctoc` or `mktoc` in `README.md` or
  `CHANGELOG.md` files)

### 7. Update `script_lib.sh`

Add version detection for the new extension:

```bash
NEW_EXTENSION_VERSION=$(get_version "./packages/r3bl-new-extension/package.json")
```

### 8. Update `build.sh`

Add a build section for the new extension:

```bash
# Build R3BL New Extension
echo -e "${BLUE}Building R3BL New Extension...${NC}"
cd packages/r3bl-new-extension
npm install
npm run compile
vsce package --no-dependencies
cleanup_old_versions "r3bl-new-extension" "$NEW_EXTENSION_VERSION" "."
cd ../..
```

### 9. Update `install.sh`

Add an install section for the new extension:

```bash
# Install R3BL New Extension
if command -v code &> /dev/null; then
    code --install-extension packages/r3bl-new-extension/r3bl-new-extension-${NEW_EXTENSION_VERSION}.vsix
fi
```

### 10. Build and Test

```bash
./build.sh
./install.sh
```

### 11. Commit All Changes

Do not include any AI attribution in commit messages. This means no generated-by banners
or AI `Co-Authored-By:` trailing lines.

```bash
git add packages/r3bl-new-extension/ packages/r3bl-extension-pack/package.json README.md script_lib.sh build.sh install.sh
git commit -m "[extension-name] Add r3bl-new-extension"
```

### Key Points for Creating New Extensions

- ✅ New extensions must follow the same structure as existing ones
- ✅ Must be added to the extension pack's `extensionPack` array
- ✅ Must be integrated into `build.sh` and `install.sh`
- ✅ Start with version 1.0.0
- ✅ Update all documentation

## For Maintainers

**⚠️ Important:** After making changes to any extension, always run:

```bash
./build.sh
```

This generates all .vsix files with your latest changes. The build script:

- Compiles `r3bl-common-code` first so shared `dist/` artifacts are always fresh
- Compiles TypeScript extensions and generates all 6 static `r3bl-theme` JSON files
- Runs unit tests for extensions that have them (`r3bl-theme`, `r3bl-semantic-config`,
  `r3bl-fuzzy-search`, `r3bl-opened-editors`, `r3bl-formatter`) — test failures block
  packaging
- Packages all individual extensions
- Builds the extension pack
- Creates all .vsix artifacts in their respective directories

After building, run `./install.sh` to install the generated .vsix files. This separation
is crucial for:

- Clean separation between building and installing
- Enabling CI/CD workflows that only build artifacts
- Allowing install.sh to work with pre-built .vsix files
- Maintaining consistency across the monorepo

## Build and Package Commands

```bash
# Build and package all extension .vsix artifacts:
./build.sh

# Build and package specific extensions (fast incremental build):
./build.sh r3bl-theme r3bl-extension-pack
./build.sh r3bl-semantic-config r3bl-extension-pack

# Run unit tests across all workspaces that define them:
npm test

# Or run unit tests in a specific extension directory:
cd packages/r3bl-theme && npm test
cd packages/r3bl-semantic-config && npm test
```

## Maintaining CHANGELOG.md

**Always update CHANGELOG.md when making changes to extensions.** This keeps users
informed about what's new.

### Format and Structure

The CHANGELOG follows [Keep a Changelog](http://keepachangelog.com/) format:

```markdown
## [YYYY-MM-DD] - Brief Description

### Package Versions

- **Extension Name**: OLD_VERSION → NEW_VERSION
- **R3BL Extension Pack**: OLD_VERSION → NEW_VERSION

### Changes

- **Extension Name VERSION**: Brief description
    - Detailed bullet point about what changed
    - Another detail
    - Include technical improvements or bug fixes
```

### When to Update

Update CHANGELOG.md when:

- Making changes to any extension (new features, bug fixes, refactors)
- Updating version numbers
- Adding or removing extensions from the pack

### Example Entry

```markdown
## [2025-11-13] - Copy Selection Enhancement and Theme Refinement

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
```

### Key Points

- ✅ Add new entry at the TOP of the changelog (most recent first)
- ✅ Use today's date in [YYYY-MM-DD] format
- ✅ List all extensions that changed with old → new versions
- ✅ Include clear descriptions of what changed and why
- ✅ Be user-focused: explain benefits, not just technical details
- ✅ Update changelog BEFORE committing
- ✅ **No Table of Contents**: Never add a Table of Contents or run `doctoc` / `mktoc` on
  `README.md` or `CHANGELOG.md` files; TOCs push actual content below the fold in VS Code
  Marketplace and Open VSX listings.

## R3BL Shared Architecture

### Why Centralized Services?

**Problem**: Each VSCode extension is bundled separately by webpack. When multiple
extensions try to show status bar messages simultaneously, they overlap and hide each
other.

**Solution**: The r3bl-shared extension owns centralized services (like the status bar
message queue), and other extensions access these services via the VSCode extension API.

### Adding New Centralized Services

When you need cross-extension state sharing (queues, caches, coordination):

**1. Create the implementation in r3bl-shared:**

```typescript
// packages/r3bl-shared/src/myServiceQueue.ts

export class MyServiceQueue {
    private static state: Map<string, any> = new Map()

    static doSomething(key: string, value: any): void {
        // Actual implementation with shared state
        this.state.set(key, value)
    }
}
```

**2. Export from r3bl-shared extension API:**

```typescript
// packages/r3bl-shared/src/extension.ts

import { MyServiceQueue } from "./myServiceQueue"

export interface R3BLSharedAPI {
    showStatusBarMessage(message: string, type: StatusBarMessageType): void
    myServiceDoSomething(key: string, value: any): void // Add new API
}

export function activate(context: vscode.ExtensionContext): R3BLSharedAPI {
    return {
        showStatusBarMessage(message, type) {
            StatusBarMessageQueue.show(message, type)
        },
        myServiceDoSomething(key, value) {
            MyServiceQueue.doSomething(key, value)
        },
    }
}
```

**3. Use in other extensions (inline API call):**

```typescript
// In any R3BL extension
const sharedExt = vscode.extensions.getExtension("R3BL.r3bl-shared")
if (sharedExt?.isActive && sharedExt.exports?.myServiceDoSomething) {
    sharedExt.exports.myServiceDoSomething("key", "value")
} else {
    vscode.window
        .showErrorMessage(
            "R3BL Shared extension is not active. Please ensure it is installed and enabled.",
            "Install Extension",
        )
        .then((choice) => {
            if (choice === "Install Extension") {
                vscode.env.openExternal(
                    vscode.Uri.parse("vscode:extension/R3BL.r3bl-shared"),
                )
            }
        })
}
```

**4. Document:**

- Update `packages/r3bl-shared/README.md` with new API details
- Add to this section in `AGENTS.md`

### Current Shared APIs

| API                      | Description                                    |
| ------------------------ | ---------------------------------------------- |
| `showStatusBarMessage()` | Centralized FIFO queue for status bar messages |

### When to Use Centralized Services

Only use centralized services for:

- ✅ Cross-extension coordination (message queues, job schedulers)
- ✅ Shared caches or registries
- ✅ Global locks or semaphores
- ✅ Centralized event buses

For simple utilities without shared state, just duplicate the code across extensions or
create a separate npm package.

## Coding Agent Integration (`AGENTS.md` & `.agents/skills/`)

### Workspace-Scoped Auto-Sync for `.agents/skills/`

The `r3bl-task-management` extension bundles R3BL's task-management skill set
(`r3bl-task`, `audit-task`, `fix-issue`) under
`packages/r3bl-task-management/templates/skills/<skill-name>/` and automatically keeps
`<workspace>/.agents/skills/` synchronized across opted-in workspaces. General
machine-wide skills live in Global skills (`~/.gemini/antigravity-cli/skills/`), and
repo-local skills stay untouched inside `<workspace>/.agents/skills/`.

#### How It Works

1. **Project-Aware Default-On Trigger**: On activation (when
   `r3bl-task-management.autoSyncAgentSkills` is `true`, the default), sync runs
   automatically if the workspace contains `AGENTS.md`, `.agents/`, `task/`, or
   `.vscode/task-spaces.json`, and also whenever a Task Space is created. Workspaces can
   opt out by setting `"r3bl-task-management.autoSyncAgentSkills": false` in
   `.vscode/settings.json`. Never writes to machine-global directories.

2. **Directory SHA-256 Sync & Dirty-Tree Guard**:
    - Compares recursive SHA-256 checksums per managed skill directory between
      `packages/r3bl-task-management/templates/skills/<name>/` and
      `<workspace>/.agents/skills/<name>/`.
    - Installs missing managed skills, updates changed files, and prunes stale files
      inside managed skill folders while leaving unmanaged repo-local skills completely
      untouched.
    - Before overwriting an existing managed skill directory, checks
      `git status --porcelain -- .agents/skills/<name>`; skips that skill with a status
      bar warning if uncommitted local edits exist.
    - Cleans up legacy `.agent/commands/r3bl-task.md` when present and clean in git.

3. **Git Integration**: Since `.agents/skills/` is tracked in git, every skill update
   shows up cleanly in `git status` and `git diff .agents/skills/` for review before
   committing.

#### Implementation Location

- **Canonical Templates**: `packages/r3bl-task-management/templates/skills/<skill-name>/`
- **Sync Engine**: `packages/r3bl-task-management/src/codingAgentIntegration.ts`
    - `syncManagedSkillsToWorkspace()`: Recursive SHA-256 directory sync + dirty-tree
      guard
    - `autoSyncCodingAgentSkills()`: Startup activation hook
    - `syncCodingAgentSkillsOnTaskCreation()`: Task creation hook
    - `syncCodingAgentSkillsManual()`: Manual Command Palette sync
- **Activation**: Wired in `packages/r3bl-task-management/src/extension.ts` and
  `packages/r3bl-task-management/src/ui.ts`

#### Updating Bundled Skills

When updating any bundled task-management skill (`r3bl-task`, `audit-task`, `fix-issue`):

1. Edit the skill under `packages/r3bl-task-management/templates/skills/<skill-name>/`
   (and keep `.agents/skills/<skill-name>/` in sync).
2. Bump `packages/r3bl-task-management/package.json` and
   `packages/r3bl-extension-pack/package.json` versions.
3. Run `./build.sh` and `./install.sh`.

Checksums differ automatically, syncing the updated skill on next IDE activation across
every workspace.

## Quick Workflow Checklist

When modifying an extension:

- [ ] Make code changes in `packages/extension-name/src/`
- [ ] Update version in `packages/extension-name/package.json`
- [ ] Update version in `packages/r3bl-extension-pack/package.json`
- [ ] Update CHANGELOG.md with changes and new versions
- [ ] **If shortcuts or settings changed**: Update
      `packages/r3bl-extension-pack/README.md`
- [ ] **No Table of Contents**: Verify no TOC was added to `README.md` or `CHANGELOG.md`
- [ ] Run `npm test` in the extension directory (if tests exist)
- [ ] Run `./build.sh` to generate artifacts (also runs tests automatically)
- [ ] Run `./install.sh` to test locally (optional)
- [ ] Commit changes with proper git add of modified files
- [ ] Push to repository
- [ ] Run `./publish.sh <ext-names>` to publish to both marketplaces (optional)

When creating a new extension:

- [ ] Create directory structure in `packages/`
- [ ] Copy configuration files from existing extension
- [ ] Update `package.json` metadata
- [ ] Implement extension in `src/`
- [ ] Add to `r3bl-extension-pack/package.json`
- [ ] Update README.md
- [ ] Update CHANGELOG.md with new extension
- [ ] Update `script_lib.sh`, `build.sh`, `install.sh`
- [ ] Run `./build.sh` and `./install.sh` to test
- [ ] Commit all changes
- [ ] Run `./publish.sh` to publish to both marketplaces

## Version Management Notes

The following files automatically read versions from `package.json`:

- `build.sh` - reads version to name .vsix files correctly
- `install.sh` - reads version to install correct .vsix files

Do NOT manually edit version numbers in scripts or .vsix filenames. The scripts handle
this automatically based on the `package.json` version fields.

## Release Workflow ("prepare release" or "release")

When the user prompts to "prepare release", "release", or perform a release workflow,
execute these steps systematically:

1. **Bump Versions:**
    - Update the `version` field in the `package.json` of the extension(s) being updated.
    - Update the `version` field in the `packages/r3bl-extension-pack/package.json` to
      match.
2. **Update CHANGELOG and READMEs:**
    - Prepend a new release entry in `CHANGELOG.md` with the date, updated versions, and a
      summary of changes.
    - Update any relevant documentation or screenshots in the `README.md` files if
      shortcuts, configurations, or features changed.
3. **Compile, Build, and Install:**
    - Run `./build.sh` to generate the `.vsix` files and verify tests pass.
    - Run `./install.sh` to test locally.
4. **Commit Changes:**
    - Stage all updated files
      (`git add packages/ext-name/package.json packages/r3bl-extension-pack/package.json CHANGELOG.md ...`).
    - Create a commit detailing the release (e.g.,
      `git commit -m "[extension-name] Release version X.Y.Z"`). Ensure no AI attribution
      is in the message.
5. **Publish to Marketplaces:**
    - Request to execute `./publish.sh <extension-name> r3bl-extension-pack` via
      `run_command` so the user can explicitly grant execution permission for the network
      publish.
