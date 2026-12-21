# R3BL Formatter

[![Open VSX](https://img.shields.io/open-vsx/v/R3BL/r3bl-formatter?label=Open%20VSX)](https://open-vsx.org/extension/R3BL/r3bl-formatter)
[![VS Marketplace](https://img.shields.io/badge/VS%20Marketplace-blue?logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=R3BL.r3bl-formatter)

A minimal VS Code formatter extension backed directly by the Oxc project's standalone
native Rust [`oxfmt`](https://oxc.rs/docs/guide/usage/formatter) binary. Unlike
[`prettier-vscode`](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode),
the formatting engine does not run on Node.js or pull in the `prettier` npm package (or
any third-party runtime npm packages), keeping (at least) your formatter free of npm
supply chain vulnerabilities.

## Why This Extension Exists

VS Code extensions do **not** run inside an OS sandbox. Every extension runs in the
Extension Host Node.js process with your full user account privileges, including access to
your files, SSH keys, environment variables, network, and child processes.

This is not a critique of `esbenp.prettier-vscode` (or any other VS Code extension). It is
a general property of **any** VS Code extension that runs npm packages inside that
unsandboxed Extension Host. With any npm-backed formatter extension, two supply chain
risks apply:

1. **Bundled npm packages:** The extension ships an npm formatting package (such as
   `prettier`) and its transitive dependencies inside the extension.
2. **Automatic workspace code execution:** In any trusted workspace, extensions that load
   local tooling execute `node_modules` packages, third-party plugins, and JavaScript
   config files (`.prettierrc.js`, `.prettierrc.cjs`, `.prettierrc.mjs`) automatically
   whenever you open or save a file.

**R3BL Formatter** avoids these risks:

- **No third-party runtime npm packages:** The extension bundles only its own TypeScript
  code, `r3bl-common-code`, and built-in Node.js modules.
- **Native Rust binary only:** It calls the compiled standalone `oxfmt` executable
  directly (without invoking a shell).
- **Static config files only:** It reads `.oxfmtrc.json`, `.oxfmtrc.jsonc`, `.prettierrc`,
  and `.prettierrc.json` files. It never loads `node_modules` or runs JavaScript or
  TypeScript config files.
- **Clean workspace:** To format unsaved or modified buffers, it writes a temporary copy
  inside your OS temp directory and deletes it immediately afterward. Your workspace stays
  clean, and your cursor position, folds, and undo history stay intact.

## Principle of Least Privilege

This extension only asks for the minimum access it needs. If `oxfmt` is not already
installed on your machine, this extension will **never** install software globally,
**never** write to `~/.local/bin`, `/usr/local/bin`, or your shell `PATH`, and **never**
run package managers like `brew`.

- **Extension-private storage only:** When you run
  **`R3BL Formatter: Install / Update Oxfmt Binary`**, the extension downloads the
  official standalone release archive from
  [`oxc-project/oxc`](https://github.com/oxc-project/oxc/releases) over HTTPS from
  official GitHub hosts, checks its **SHA-256** checksum (refusing to install if the
  checksum is missing or does not match), verifies that `oxfmt --version` works, and
  places the binary inside VS Code's own private storage folder for this extension
  (`context.globalStorageUri/bin/oxfmt`).
- **Never downloads behind your back:** Nothing is downloaded automatically. A download
  only happens if you explicitly run the install command or click **Install Oxfmt** on the
  missing-binary notice.
- **Global installs are up to you:** If you want `oxfmt` available globally in your
  terminal or CI scripts, install it however you prefer. The extension automatically
  detects and uses your system binary first.

### How the Extension Finds `oxfmt`

1. `r3bl-formatter.oxfmtPath` (if you set an explicit path, the extension uses only that
   path and will not silently fall back if it is missing)
2. `oxfmt` on your system `PATH`
3. `~/.local/bin/oxfmt` (helpful on Linux and macOS when GUI-launched editors do not
   inherit `~/.local/bin` in `PATH`)
4. `context.globalStorageUri/bin/oxfmt` (private copy managed by this extension)

## Supported Languages

Supports all formats handled natively in Rust by the standalone `oxfmt` binary:

- JavaScript and TypeScript (`javascript`, `javascriptreact`, `typescript`,
  `typescriptreact`)
- JSON and JSONC (`json`, `jsonc`)
- Markdown (`markdown`)
- CSS and SCSS (`css`, `scss`)
- HTML and Vue (`html`, `vue`)
- YAML (`yaml`)
- GraphQL (`graphql`)
- TOML (`toml`)

> **Note:** Range formatting (`Format Selection`) and `.mdx` files are not supported by
> the standalone `oxfmt` binary yet.

## Quick Start

### Soft Defaults (`configurationDefaults`)

Out of the box, this extension sets itself as the default formatter for all 14 supported
languages using VS Code's built-in `configurationDefaults` manifest setting. This also
follows the Principle of Least Privilege:

- **Never edits your `settings.json`:** The extension does not write to your user or
  workspace settings files.
- **Your settings always win:** Any `editor.defaultFormatter` entry in your user or
  workspace `settings.json` overrides these defaults. If you previously set
  `"editor.defaultFormatter": "esbenp.prettier-vscode"` in your `settings.json`, remove or
  replace that line yourself.
- **Clean uninstall:** If you disable or uninstall this extension, the defaults disappear
  automatically with nothing left behind.

To format files automatically on save, add this to your VS Code `settings.json`:

```json
{
    "editor.formatOnSave": true
}
```

If you have multiple formatters installed and want to pin `R3BL.r3bl-formatter` explicitly
for specific languages:

```json
{
    "[typescript]": { "editor.defaultFormatter": "R3BL.r3bl-formatter" },
    "[json]": { "editor.defaultFormatter": "R3BL.r3bl-formatter" },
    "[markdown]": { "editor.defaultFormatter": "R3BL.r3bl-formatter" }
}
```

## Configuration Discovery

When formatting a file, the extension searches upward from the file's directory up to and
including `$HOME` (and also checks `$HOME` for untitled buffers or files outside `$HOME`).
It uses the first static JSON or JSONC config file it finds in this order:

1. `.oxfmtrc.json`
2. `.oxfmtrc.jsonc`
3. `.prettierrc`
4. `.prettierrc.json`
5. `r3bl-formatter.configPath` (optional fallback config file in settings)

Files on disk that match `.prettierignore` or `.gitignore` are skipped automatically when
`r3bl-formatter.respectIgnoreFiles` is enabled.

## Commands

- **VS Code Built-in `Format Document`** (`Ctrl+Shift+I` on Linux, `Shift+Option+F` on
  macOS, `Shift+Alt+F` on Windows) and **Format on Save** use `R3BL.r3bl-formatter`
  automatically through `configurationDefaults`.
- **`R3BL Formatter: Format Document`** (`r3bl-formatter.formatDocument`): Formats the
  active editor tab directly with `oxfmt`. Useful when you have multiple formatters
  installed or another formatter set as the default.
- **`R3BL Formatter: Install / Update Oxfmt Binary`** (`r3bl-formatter.installOxfmt`):
  Downloads and SHA-256-verifies the latest official standalone `oxfmt` binary into VS
  Code's private `globalStorageUri/bin/` folder. If a system `oxfmt` binary is already
  installed on your `PATH`, in `~/.local/bin/oxfmt`, or via `r3bl-formatter.oxfmtPath`,
  this command skips downloading since your existing binary already takes precedence.

## Settings

| Setting                             | Default | Description                                                      |
| :---------------------------------- | :------ | :--------------------------------------------------------------- |
| `r3bl-formatter.enable`             | `true`  | Enable or disable `R3BL Formatter` formatting                    |
| `r3bl-formatter.oxfmtPath`          | `""`    | Optional explicit path to `oxfmt` (supports `~/`)                |
| `r3bl-formatter.configPath`         | `""`    | Optional fallback static JSON/JSONC config path (supports `~/`)  |
| `r3bl-formatter.respectIgnoreFiles` | `true`  | Skip on-disk files excluded by `.prettierignore` or `.gitignore` |
| `r3bl-formatter.timeoutMs`          | `10000` | Maximum formatting time in milliseconds before aborting          |

## License

MIT
