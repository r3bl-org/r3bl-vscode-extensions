# Task: Unpin VSIX-Installed Extensions for Automatic Marketplace & Open VSX Updates

## Overview

When extensions are installed from `.vsix` files via
`<ide> --install-extension path/to/file.vsix` (both in `./install.sh` and in
`~/scripts/dev/vscode-install-extensions.fish`), VS Code, VSCodium, and Antigravity IDE
internally pass `installGivenVersion: true`, writing
`"metadata": { "pinned": true, "source": "vsix" }` into `<ide-ext-dir>/extensions.json`.

Inspecting the extension management runtime (`cliProcessMain.js` and
`workbench.desktop.main.js`) confirmed:

- `checkForUpdates()` **does** query VS Marketplace / Open VSX by extension ID for
  `"source": "vsix"` extensions, backfills gallery `uuid` metadata, and marks them
  `outdated` when `semver.gt(gallery.version, local.version)` is `true`.
- However, `shouldAutoUpdateExtension(e)` immediately returns `false` whenever
  `e.pinned === true`, permanently blocking background auto-updates (and
  `vscode-sync --skip-ext` subsequently `rsync`s `extensions.json`—including
  `"pinned": true`—across compatible hosts).
- Conversely, setting `.metadata.pinned = false` in `extensions.json` after a `.vsix`
  install is completely safe for local development: because `outdated` requires
  `semver.gt(gallery.version, local.version)` (strictly greater), a local `.vsix` build
  whose version is `>=` the published gallery version is never downgraded or overwritten,
  while future higher versions published from another machine auto-update normally
  (subject to VS Code / VSCodium's default 12-hour `extensions.autoUpdateDelay` security
  buffer).

Covering all three entry points keeps everything simple and self-healing:

1. **`./install.sh`** does the right thing up front when installing local dev `.vsix`
   builds.
2. **`vscode-install-extensions.fish` + `vscode-extensions.json`** fetches all 9 `R3BL.*`
   extensions from VS Marketplace / Open VSX and unpins `.vsix` installs up front.
3. **`vscode-sync` & `vscode-restore`** run a lightweight (<5ms, read-only when already
   clean) self-healing unpin pass across `$VSCODE_EXTENSION_DIRS` locally (before `rsync`)
   and on remote hosts (even with `--skip-ext`).

---

## Specifications

### 1. Local Dev Installer (`~/github/r3bl-vscode-extensions/install.sh`)

Keep `./install.sh` as the local disk SSOT installer for active development, and add an
`unpin_r3bl_extensions` step after all `.vsix` installations complete:

```bash
# Unpin r3bl.* extensions in all IDE extensions.json registries so local .vsix
# installs remain eligible for marketplace / Open VSX auto-updates when newer
# versions are published from another machine.
unpin_r3bl_extensions() {
    echo ""
    echo -e "${BLUE}Unpinning R3BL extensions for automatic marketplace updates...${NC}"
    local ext_registries=(
        "$HOME/.vscode/extensions/extensions.json"
        "$HOME/.vscode-insiders/extensions/extensions.json"
        "$HOME/.vscode-oss/extensions/extensions.json"
        "$HOME/.vscode-oss-insiders/extensions/extensions.json"
        "$HOME/.vscodium-insiders/extensions/extensions.json"
        "$HOME/.antigravity-ide/extensions/extensions.json"
    )

    for reg in "${ext_registries[@]}"; do
        if [ -f "$reg" ] && jq -e 'any(.[]; (.identifier.id | ascii_downcase | startswith("r3bl.")) and .metadata.pinned == true)' "$reg" >/dev/null 2>&1; then
            local tmp_reg="${reg}.tmp"
            if jq 'map(if (.identifier.id | ascii_downcase | startswith("r3bl.")) then .metadata.pinned = false else . end)' "$reg" > "$tmp_reg" && [ -s "$tmp_reg" ]; then
                mv "$tmp_reg" "$reg"
            else
                rm -f "$tmp_reg"
            fi
        fi
    done
}
```

Also add the missing `R3BL Opened Editors` bullet to `install.sh`'s summary printout and
document the unpin behavior in `AGENTS.md`.

### 2. Fleet Extension Manifest & Installer (`~/scripts/dev/`)

1. **`~/scripts/dev/vscode-extensions.json`**: Move all 9 published `R3BL.*` extensions
   (`R3BL.r3bl-shared` first, followed by the 7 user-facing extensions and
   `R3BL.r3bl-extension-pack`) into `"common"` and remove `"local_install_script"`:

    ```json
    {
        "description": "Default VS Code / Codium extensions for fresh installs",
        "common": [
            "R3BL.r3bl-shared",
            "R3BL.r3bl-theme",
            "R3BL.r3bl-auto-insert-copyright",
            "R3BL.r3bl-semantic-config",
            "R3BL.r3bl-task-management",
            "R3BL.r3bl-copy-selection-path-and-range",
            "R3BL.r3bl-fuzzy-search",
            "R3BL.r3bl-opened-editors",
            "R3BL.r3bl-extension-pack",
            "bmalehorn.vscode-fish",
            "dnut.rewrap-revived",
            "esbenp.prettier-vscode",
            "mishkinf.goto-next-previous-member",
            "rust-lang.rust-analyzer",
            "tamasfe.even-better-toml",
            "usernamehw.errorlens",
            "tekumara.typos-vscode"
        ],
        "vscode_only": [],
        "common_not_on_open_vsx": [
            "chrisjdavies.multi-highlight",
            "dbankier.vscode-quick-select",
            "perkovec.emoji"
        ]
    }
    ```

    > **Note:** Listing all 9 `R3BL.*` IDs explicitly (rather than only
    > `R3BL.r3bl-extension-pack`) is required because `codium`, `codium-insiders`, and
    > `antigravity-ide` install via Open VSX `.vsix` downloads, and VS Code's CLI
    > `InstallVSIXTask` does not auto-expand `extensionPack` or `extensionDependencies`
    > from `.vsix` archives.

2. **`~/scripts/dev/vscode-install-extensions.fish`**:
    - Add `get_extensions_dirs $ide` and `unpin_extensions_for_ide $ide $dry_run`
      (checking `jq -e 'any(.[]; .metadata.pinned == true)'` before atomically rewriting
      `<edir>/extensions.json` with `.metadata.pinned = false`).
    - Call `unpin_extensions_for_ide $ide $dry_run` at the end of
      `install_extensions_for_ide` and inside `add_single_extension`.
    - Remove the `if string match -q 'r3bl.*' $ext; continue; end` workaround in
      `prune_extensions_for_ide` now that all 9 `R3BL.*` extensions are declared in
      `"common"`.

### 3. Self-Healing Unpin in `vscode-sync` & `vscode-restore` (`~/scripts/fish/commands/individual-backup-restore/vscode/`)

1. **`env.fish`**:
    - Add `.vscode-oss-insiders/extensions` alongside `$VSCODE_EXTENSION_DIRS` (if present
      on disk) or iterate `$VSCODE_EXTENSION_DIRS` in a shared
      `_vscode_unpin_local_extensions` helper:
        ```fish
        # Ensure no local extensions remain pinned (e.g. from manual VSIX installs)
        # No-op (zero disk writes / mtime changes) when all entries are already unpinned.
        function _vscode_unpin_local_extensions
            if not command -q jq
                return 0
            end
            for rel_dir in $VSCODE_EXTENSION_DIRS ".vscode-oss-insiders/extensions"
                set -l reg "$HOME/$rel_dir/extensions.json"
                if test -f "$reg"
                    if command jq -e 'any(.[]; .metadata.pinned == true)' "$reg" >/dev/null 2>&1
                        set -l tmp_reg "$reg.tmp"
                        if command jq 'map(if has("metadata") and (.metadata != null) then .metadata.pinned = false else . end)' "$reg" > "$tmp_reg"; and test -s "$tmp_reg"
                            mv "$tmp_reg" "$reg"
                        else
                            command rm -f "$tmp_reg"
                        end
                    end
                end
            end
        end
        ```
2. **`sync.fish`**:
    - Call `_vscode_unpin_local_extensions` on `$MY_HOSTNAME` before syncing/rsyncing to
      remote hosts, so both the local machine and any `rsync` targets receive unpinned
      `extensions.json` registries.
3. **`restore.fish`**:
    - Call `_vscode_unpin_local_extensions` unconditionally (even when `--skip-ext` is
      passed), so remote hosts that skip `rsync` (such as macOS or different-arch hosts)
      also self-heal on every `vscode-sync`.
4. **`~/scripts/tests/unit/11-test-vscode-sync.fish`**:
    - Add a unit test verifying that `vscode-sync --skip-ext` unpins `"pinned": true`
      entries in `extensions.json` while leaving already-unpinned files untouched.

### 4. Settings (`extensions.autoUpdateDelay`)

Leave VS Code / VSCodium's default 12-hour `extensions.autoUpdateDelay` untouched in
`settings.json` to preserve the supply-chain malware buffer for third-party publishers.

---

## Files to Create / Modify

| File                                                          | Repo                     | Action     | Description                                                                          |
| :------------------------------------------------------------ | :----------------------- | :--------- | :----------------------------------------------------------------------------------- |
| `task/unpin-vsix-extensions-for-auto-update.md`               | `r3bl-vscode-extensions` | **Create** | Task specification and implementation checklist                                      |
| `install.sh`                                                  | `r3bl-vscode-extensions` | **Modify** | Add `unpin_r3bl_extensions` step and `R3BL Opened Editors` summary line              |
| `AGENTS.md`                                                   | `r3bl-vscode-extensions` | **Modify** | Document that `install.sh` unpins `r3bl.*` after `.vsix` installation                |
| `dev/vscode-extensions.json`                                  | `~/scripts` (`notes`)    | **Modify** | Add all 9 `R3BL.*` extensions to `"common"` and remove `"local_install_script"`      |
| `dev/vscode-install-extensions.fish`                          | `~/scripts` (`notes`)    | **Modify** | Unpin extensions after `.vsix`/gallery installs and remove `r3bl.*` prune workaround |
| `fish/commands/individual-backup-restore/vscode/env.fish`     | `~/scripts` (`notes`)    | **Modify** | Add `_vscode_unpin_local_extensions` helper                                          |
| `fish/commands/individual-backup-restore/vscode/sync.fish`    | `~/scripts` (`notes`)    | **Modify** | Call `_vscode_unpin_local_extensions` locally before remote sync / `rsync`           |
| `fish/commands/individual-backup-restore/vscode/restore.fish` | `~/scripts` (`notes`)    | **Modify** | Call `_vscode_unpin_local_extensions` during restore (even with `--skip-ext`)        |
| `tests/unit/11-test-vscode-sync.fish`                         | `~/scripts` (`notes`)    | **Modify** | Add unit test covering `_vscode_unpin_local_extensions` in `vscode-sync --skip-ext`  |

---

## Todo List

### Phase 1: `r3bl-vscode-extensions` (`install.sh` & Docs)

- [x] Add `unpin_r3bl_extensions` to `install.sh` and add `R3BL Opened Editors` to the
      installed extensions summary
- [x] Update `AGENTS.md` ("Installing Extensions" section) to note that `./install.sh`
      unpins `r3bl.*` in `extensions.json` so marketplace / Open VSX auto-updates continue
      working

### Phase 2: `~/scripts` (Manifest, Installer, & `vscode-sync` Self-Healing)

- [x] Update `~/scripts/dev/vscode-extensions.json` to list all 9 `R3BL.*` extensions in
      `"common"` and remove `"local_install_script"`
- [x] Add `get_extensions_dirs` and `unpin_extensions_for_ide` to
      `~/scripts/dev/vscode-install-extensions.fish`, and remove the `r3bl.*` prune
      special-case
- [x] Add `_vscode_unpin_local_extensions` to
      `~/scripts/fish/commands/individual-backup-restore/vscode/env.fish` and invoke it in
      `sync.fish` and `restore.fish`
- [x] Add unit test in `~/scripts/tests/unit/11-test-vscode-sync.fish` verifying
      `extensions.json` unpinning and mtime preservation

### Phase 3: Local Execution & Verification

- [x] Run `./install.sh` in `~/github/r3bl-vscode-extensions` to install the latest
      `.vsix` builds (`r3bl-opened-editors@1.0.2`, `r3bl-theme@1.1.7`,
      `r3bl-extension-pack@1.6.7`) and verify `r3bl.*` are updated and unpinned
- [x] Run `_vscode_unpin_local_extensions` on `nazmul-desktop` and unpin existing
      registries on `nazmul-mobile.local` and `nas.local` — verified `pinned_true: 0`
      across all 5 IDEs on all 3 Linux hosts
- [x] Run sandboxed end-to-end `vscode-sync` unpin verification and
      `vscode-install-extensions.fish --dry-run` / `--list` checks
