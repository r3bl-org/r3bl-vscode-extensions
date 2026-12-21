// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import { execFile } from "child_process"
import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"

export const SUPPORTED_LANGUAGES: ReadonlyArray<string> = [
    "javascript",
    "javascriptreact",
    "typescript",
    "typescriptreact",
    "json",
    "jsonc",
    "markdown",
    "css",
    "scss",
    "html",
    "vue",
    "yaml",
    "graphql",
    "toml",
]

const LANGUAGE_TO_EXTENSION: Readonly<Record<string, string>> = {
    javascript: ".js",
    javascriptreact: ".jsx",
    typescript: ".ts",
    typescriptreact: ".tsx",
    json: ".json",
    jsonc: ".jsonc",
    markdown: ".md",
    css: ".css",
    scss: ".scss",
    html: ".html",
    vue: ".vue",
    yaml: ".yaml",
    graphql: ".graphql",
    toml: ".toml",
}

const KNOWN_OXFMT_EXTENSIONS = new Set([
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".json",
    ".jsonc",
    ".md",
    ".markdown",
    ".css",
    ".scss",
    ".html",
    ".htm",
    ".vue",
    ".yaml",
    ".yml",
    ".graphql",
    ".gql",
    ".toml",
])

const KNOWN_EXTENSIONLESS_FILENAMES = new Set([".prettierrc"])

export interface CancellationLike {
    readonly isCancellationRequested: boolean
    onCancellationRequested(listener: () => void): { dispose(): void }
}

export interface ExecResult {
    exitCode: number | null
    stdout: string
    stderr: string
    cancelled: boolean
    timedOut: boolean
    spawnError?: Error
}

export interface FormatRequest {
    binaryPath: string
    text: string
    languageId: string
    /** Real filesystem path if document is a file URI; undefined for untitled/virtual docs. */
    filePath?: string
    /** Workspace root for ignore resolution (falls back to dirname of filePath). */
    workspaceRoot?: string
    configPath?: string
    respectIgnoreFiles: boolean
    timeoutMs: number
    token?: CancellationLike
}

export type FormatResult =
    | { status: "formatted"; formattedText: string; durationMs: number }
    | { status: "ignored" }
    | { status: "cancelled" }
    | { status: "error"; message: string; stdout: string; stderr: string }

export interface MinimalTextEdit {
    startOffset: number
    endOffset: number
    replacement: string
}

/**
 * Picks a safe basename inside the isolated temp directory so `oxfmt` infers the exact
 * parser (handling real filenames, dotfiles like `.prettierrc`, and untitled buffers).
 */
export function resolveTempBasename(languageId: string, filePath?: string): string {
    if (filePath) {
        const base = path.basename(filePath)
        const ext = path.extname(base).toLowerCase()
        if (
            KNOWN_OXFMT_EXTENSIONS.has(ext) ||
            KNOWN_EXTENSIONLESS_FILENAMES.has(base.toLowerCase())
        ) {
            return base
        }
    }
    const fallbackExt = LANGUAGE_TO_EXTENSION[languageId] ?? ".txt"
    return `untitled${fallbackExt}`
}

/**
 * Executes a binary via `execFile` (never invoking a shell), honoring cancellation and
 * timeout by terminating the child process.
 */
export function runExecFile(
    binaryPath: string,
    args: string[],
    options: {
        cwd?: string
        timeoutMs: number
        token?: CancellationLike
    },
): Promise<ExecResult> {
    return new Promise((resolve) => {
        if (options.token?.isCancellationRequested) {
            resolve({
                exitCode: null,
                stdout: "",
                stderr: "",
                cancelled: true,
                timedOut: false,
            })
            return
        }

        let cancelled = false
        let settled = false
        let cancelDisposable: { dispose(): void } | undefined

        const child = execFile(
            binaryPath,
            args,
            {
                cwd: options.cwd,
                timeout: options.timeoutMs,
                maxBuffer: 16 * 1024 * 1024,
                windowsHide: true,
            },
            (error, stdout, stderr) => {
                if (settled) {
                    return
                }
                settled = true
                cancelDisposable?.dispose()

                if (cancelled) {
                    resolve({
                        exitCode: null,
                        stdout: stdout ?? "",
                        stderr: stderr ?? "",
                        cancelled: true,
                        timedOut: false,
                    })
                    return
                }

                if (!error) {
                    resolve({
                        exitCode: 0,
                        stdout: stdout ?? "",
                        stderr: stderr ?? "",
                        cancelled: false,
                        timedOut: false,
                    })
                    return
                }

                const errWithCode = error as NodeJS.ErrnoException & {
                    code?: number | string
                    killed?: boolean
                    signal?: NodeJS.Signals | null
                }
                const timedOut =
                    Boolean(errWithCode.killed) &&
                    errWithCode.signal === "SIGTERM" &&
                    !cancelled

                if (typeof errWithCode.code === "number") {
                    resolve({
                        exitCode: errWithCode.code,
                        stdout: stdout ?? "",
                        stderr: stderr ?? "",
                        cancelled: false,
                        timedOut,
                    })
                    return
                }

                resolve({
                    exitCode: null,
                    stdout: stdout ?? "",
                    stderr: stderr ?? "",
                    cancelled: false,
                    timedOut,
                    spawnError: error,
                })
            },
        )

        if (options.token) {
            cancelDisposable = options.token.onCancellationRequested(() => {
                cancelled = true
                try {
                    child.kill("SIGTERM")
                } catch {
                    // Process may have already exited
                }
            })
        }
    })
}

async function fileExists(filePath: string): Promise<boolean> {
    try {
        const stat = await fs.stat(filePath)
        return stat.isFile()
    } catch {
        return false
    }
}

/**
 * Checks whether an existing on-disk file is excluded by `.prettierignore`, `.gitignore`,
 * or config `ignorePatterns` using `oxfmt --list-different --threads=1` against the real
 * workspace path.
 *
 * Returns `false` for unsaved/non-existent files and for files with syntax errors.
 */
export async function isFileIgnoredByOxfmt(options: {
    binaryPath: string
    filePath: string
    workspaceRoot?: string
    configPath?: string
    timeoutMs: number
    token?: CancellationLike
}): Promise<{ ignored: boolean; cancelled: boolean }> {
    if (!(await fileExists(options.filePath))) {
        return { ignored: false, cancelled: false }
    }

    const args = ["--list-different", "--threads=1"]
    if (options.configPath) {
        args.push("--config", options.configPath)
    }
    args.push(options.filePath)

    const cwd = options.workspaceRoot ?? path.dirname(options.filePath)
    const result = await runExecFile(options.binaryPath, args, {
        cwd,
        timeoutMs: options.timeoutMs,
        token: options.token,
    })

    if (result.cancelled) {
        return { ignored: false, cancelled: true }
    }

    if (result.exitCode === 2) {
        const combined = `${result.stdout}\n${result.stderr}`
        if (
            /Expected at least one target file/i.test(combined) ||
            /excluded by ignore rules/i.test(combined)
        ) {
            return { ignored: true, cancelled: false }
        }
    }

    return { ignored: false, cancelled: false }
}

/**
 * Formats document text using an isolated `os.tmpdir()` copy under the original basename
 * so workspace file watchers, `git status`, `tsc`, and `rust-analyzer` are never disturbed.
 *
 * Transport seam: once standalone `oxfmt` supports `--stdin-filepath`, only the temp-file
 * write/read inside this function needs to be swapped to stdin/stdout.
 */
export async function formatWithOxfmt(request: FormatRequest): Promise<FormatResult> {
    const startMs = Date.now()

    if (request.token?.isCancellationRequested) {
        return { status: "cancelled" }
    }

    // 1. Real-path ignore gate (on-disk files only)
    if (request.respectIgnoreFiles && request.filePath) {
        const ignoreCheck = await isFileIgnoredByOxfmt({
            binaryPath: request.binaryPath,
            filePath: request.filePath,
            workspaceRoot: request.workspaceRoot,
            configPath: request.configPath,
            timeoutMs: request.timeoutMs,
            token: request.token,
        })
        if (ignoreCheck.cancelled) {
            return { status: "cancelled" }
        }
        if (ignoreCheck.ignored) {
            return { status: "ignored" }
        }
    }

    // 2. Isolated temp-file formatting inside os.tmpdir()
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-"))
    try {
        const tmpBasename = resolveTempBasename(request.languageId, request.filePath)
        const tmpFile = path.join(tmpDir, tmpBasename)
        await fs.writeFile(tmpFile, request.text, "utf8")

        const args = ["--write", "--threads=1", "--no-ignore"]
        if (request.configPath) {
            args.push("--config", request.configPath)
        }
        args.push(tmpFile)

        const execResult = await runExecFile(request.binaryPath, args, {
            cwd: tmpDir,
            timeoutMs: request.timeoutMs,
            token: request.token,
        })

        if (execResult.cancelled) {
            return { status: "cancelled" }
        }

        if (execResult.timedOut) {
            return {
                status: "error",
                message: `oxfmt timed out after ${request.timeoutMs}ms`,
                stdout: execResult.stdout,
                stderr: execResult.stderr,
            }
        }

        if (execResult.spawnError) {
            return {
                status: "error",
                message: execResult.spawnError.message,
                stdout: execResult.stdout,
                stderr: execResult.stderr,
            }
        }

        if (execResult.exitCode !== 0) {
            return {
                status: "error",
                message: `oxfmt exited with code ${execResult.exitCode}`,
                stdout: execResult.stdout,
                stderr: execResult.stderr,
            }
        }

        const formattedText = await fs.readFile(tmpFile, "utf8")
        return {
            status: "formatted",
            formattedText,
            durationMs: Date.now() - startMs,
        }
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true })
    }
}

/**
 * Computes the minimal single-range replacement between `original` and `formatted` by
 * trimming the longest common prefix and suffix. Returns `null` when unchanged.
 * Keeping the edit range minimal preserves VS Code cursor position, folds, and undo UX.
 */
export function computeMinimalEdit(
    original: string,
    formatted: string,
): MinimalTextEdit | null {
    if (original === formatted) {
        return null
    }

    const minLen = Math.min(original.length, formatted.length)
    let prefixLen = 0
    while (
        prefixLen < minLen &&
        original.charCodeAt(prefixLen) === formatted.charCodeAt(prefixLen)
    ) {
        prefixLen++
    }

    let suffixLen = 0
    const maxSuffix = minLen - prefixLen
    while (
        suffixLen < maxSuffix &&
        original.charCodeAt(original.length - 1 - suffixLen) ===
            formatted.charCodeAt(formatted.length - 1 - suffixLen)
    ) {
        suffixLen++
    }

    return {
        startOffset: prefixLen,
        endOffset: original.length - suffixLen,
        replacement: formatted.slice(prefixLen, formatted.length - suffixLen),
    }
}
