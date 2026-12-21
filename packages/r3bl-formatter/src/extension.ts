// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as path from "path"
import * as vscode from "vscode"
import { showStatusBarMessage } from "r3bl-common-code"
import { resolveOxfmtBinary } from "./binaryResolver"
import { discoverConfig } from "./configDiscovery"
import { installOxfmtBinary, OXC_RELEASES_PAGE_URL } from "./installer"
import { computeMinimalEdit, formatWithOxfmt, SUPPORTED_LANGUAGES } from "./oxfmtRunner"

export const OUTPUT_CHANNEL_NAME = "R3BL Formatter"
export const FORMAT_COMMAND_ID = "r3bl-formatter.formatDocument"
export const INSTALL_COMMAND_ID = "r3bl-formatter.installOxfmt"

interface ExtensionSettings {
    enable: boolean
    oxfmtPath: string
    configPath: string
    respectIgnoreFiles: boolean
    timeoutMs: number
}

type DocumentFormatOutcome =
    | { status: "edited"; edits: vscode.TextEdit[] }
    | { status: "unchanged" }
    | { status: "disabled" }
    | { status: "missing-binary" }
    | { status: "ignored" }
    | { status: "cancelled" }
    | { status: "error"; message: string }

function readSettings(scope?: vscode.Uri): ExtensionSettings {
    const config = vscode.workspace.getConfiguration("r3bl-formatter", scope)
    return {
        enable: config.get<boolean>("enable", true),
        oxfmtPath: config.get<string>("oxfmtPath", ""),
        configPath: config.get<string>("configPath", ""),
        respectIgnoreFiles: config.get<boolean>("respectIgnoreFiles", true),
        timeoutMs: config.get<number>("timeoutMs", 10000),
    }
}

function getDocumentStartDir(document: vscode.TextDocument): {
    filePath?: string
    startDir?: string
    workspaceRoot?: string
} {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri)
    const workspaceRoot =
        workspaceFolder?.uri.fsPath ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath

    if (document.uri.scheme === "file") {
        const filePath = document.uri.fsPath
        return {
            filePath,
            startDir: path.dirname(filePath),
            workspaceRoot,
        }
    }

    return {
        filePath: undefined,
        startDir: workspaceRoot,
        workspaceRoot,
    }
}

export function activate(context: vscode.ExtensionContext): void {
    const output = vscode.window.createOutputChannel(OUTPUT_CHANNEL_NAME)
    context.subscriptions.push(output)

    let missingBinaryPromptShown = false
    let installInProgress = false

    async function handleMissingBinary(
        configuredPathInvalid: string | undefined,
        searchedLocations: string[],
        forcePrompt = false,
    ): Promise<void> {
        output.appendLine(
            `[warn] oxfmt binary not found. Searched:\n  - ${searchedLocations.join("\n  - ")}`,
        )

        if (missingBinaryPromptShown && !forcePrompt) {
            return
        }
        missingBinaryPromptShown = true

        const message = configuredPathInvalid
            ? `R3BL Formatter: configured oxfmtPath not found or not executable: ${configuredPathInvalid}`
            : "R3BL Formatter: standalone 'oxfmt' binary was not found on PATH, ~/.local/bin/oxfmt, or extension storage."

        const choice = await vscode.window.showWarningMessage(
            message,
            "Install Oxfmt",
            "Configure Path",
            "Dismiss",
        )

        if (choice === "Install Oxfmt") {
            await vscode.commands.executeCommand(INSTALL_COMMAND_ID)
        } else if (choice === "Configure Path") {
            await vscode.commands.executeCommand(
                "workbench.action.openSettings",
                "r3bl-formatter.oxfmtPath",
            )
        }
    }

    async function computeDocumentEdits(
        document: vscode.TextDocument,
        token?: vscode.CancellationToken,
        options?: { forcePromptOnMissing?: boolean; ignoreDisabledSetting?: boolean },
    ): Promise<DocumentFormatOutcome> {
        const settings = readSettings(document.uri)
        if (!settings.enable && !options?.ignoreDisabledSetting) {
            return { status: "disabled" }
        }

        const resolution = await resolveOxfmtBinary({
            configuredPath: settings.oxfmtPath,
            globalStorageFsPath: context.globalStorageUri.fsPath,
        })

        if (!resolution.resolved) {
            void handleMissingBinary(
                resolution.configuredPathInvalid,
                resolution.searchedLocations,
                options?.forcePromptOnMissing ?? false,
            )
            return { status: "missing-binary" }
        }

        if (token?.isCancellationRequested) {
            return { status: "cancelled" }
        }

        const { filePath, startDir, workspaceRoot } = getDocumentStartDir(document)
        const configResult = await discoverConfig({
            startDir,
            fallbackConfigPath: settings.configPath,
        })

        if (configResult.rejectedFallbackReason) {
            output.appendLine(`[warn] ${configResult.rejectedFallbackReason}`)
        }

        const originalText = document.getText()
        const formatResult = await formatWithOxfmt({
            binaryPath: resolution.resolved.binaryPath,
            text: originalText,
            languageId: document.languageId,
            filePath,
            workspaceRoot,
            configPath: configResult.config?.configPath,
            respectIgnoreFiles: settings.respectIgnoreFiles,
            timeoutMs: settings.timeoutMs,
            token,
        })

        if (formatResult.status === "ignored") {
            return { status: "ignored" }
        }
        if (formatResult.status === "cancelled") {
            return { status: "cancelled" }
        }
        if (formatResult.status === "error") {
            const detail = [formatResult.stderr, formatResult.stdout]
                .map((s) => s.trim())
                .filter((s) => s.length > 0)
                .join("\n")
            output.appendLine(
                `[error] ${document.fileName}: ${formatResult.message}${detail ? `\n${detail}` : ""}`,
            )
            return { status: "error", message: formatResult.message }
        }

        const minimal = computeMinimalEdit(originalText, formatResult.formattedText)
        if (!minimal) {
            return { status: "unchanged" }
        }

        const range = new vscode.Range(
            document.positionAt(minimal.startOffset),
            document.positionAt(minimal.endOffset),
        )
        return {
            status: "edited",
            edits: [vscode.TextEdit.replace(range, minimal.replacement)],
        }
    }

    const formatDocumentCommand = vscode.commands.registerCommand(
        FORMAT_COMMAND_ID,
        async () => {
            const editor = vscode.window.activeTextEditor
            if (!editor) {
                showStatusBarMessage("No active editor to format", "info")
                return
            }

            const { document } = editor
            if (!SUPPORTED_LANGUAGES.includes(document.languageId)) {
                showStatusBarMessage(
                    `Oxfmt does not support '${document.languageId}' files`,
                    "warning",
                )
                return
            }

            const outcome = await computeDocumentEdits(document, undefined, {
                forcePromptOnMissing: true,
                ignoreDisabledSetting: true,
            })

            switch (outcome.status) {
                case "edited": {
                    await editor.edit((editBuilder) => {
                        for (const edit of outcome.edits) {
                            editBuilder.replace(edit.range, edit.newText)
                        }
                    })
                    showStatusBarMessage("Formatted with oxfmt", "success")
                    break
                }
                case "unchanged":
                    showStatusBarMessage("Already formatted", "info")
                    break
                case "ignored":
                    showStatusBarMessage("Skipped (excluded by ignore rules)", "info")
                    break
                case "error":
                    showStatusBarMessage(
                        "oxfmt failed (see R3BL Formatter output)",
                        "error",
                    )
                    break
                case "missing-binary":
                case "cancelled":
                case "disabled":
                    break
            }
        },
    )

    const installCommand = vscode.commands.registerCommand(
        INSTALL_COMMAND_ID,
        async () => {
            if (installInProgress) {
                showStatusBarMessage("oxfmt installation already in progress", "info")
                return
            }
            installInProgress = true
            const globalStorageFsPath = context.globalStorageUri.fsPath
            const settings = readSettings()
            const existing = await resolveOxfmtBinary({
                configuredPath: settings.oxfmtPath,
                globalStorageFsPath,
            })
            if (existing.resolved && existing.resolved.source !== "global-storage") {
                installInProgress = false
                output.appendLine(
                    `[info] Skipping download: oxfmt is already installed at ${existing.resolved.binaryPath} (${existing.resolved.source}), which takes precedence over extension storage. Update it via your own install method.`,
                )
                showStatusBarMessage(
                    `oxfmt already installed at ${existing.resolved.binaryPath}`,
                    "info",
                )
                return
            }

            output.appendLine(
                `[info] Installing standalone oxfmt into least-privilege extension storage: ${globalStorageFsPath}`,
            )

            const abortController = new AbortController()
            try {
                const result = await vscode.window.withProgress(
                    {
                        location: vscode.ProgressLocation.Notification,
                        title: "R3BL Formatter",
                        cancellable: true,
                    },
                    async (progress, token) => {
                        const cancelDisp = token.onCancellationRequested(() => {
                            abortController.abort()
                        })
                        try {
                            return await installOxfmtBinary({
                                globalStorageFsPath,
                                signal: abortController.signal,
                                onProgress: (message) => progress.report({ message }),
                            })
                        } finally {
                            cancelDisp.dispose()
                        }
                    },
                )

                missingBinaryPromptShown = false
                output.appendLine(
                    `[info] Installed ${result.version} (${result.releaseTag}) to ${result.binaryPath} (sha256: ${result.sha256})`,
                )
                showStatusBarMessage(
                    `Installed oxfmt (${result.version}) into VS Code storage`,
                    "success",
                )
            } catch (err) {
                if (abortController.signal.aborted) {
                    output.appendLine("[info] oxfmt installation cancelled by user.")
                    showStatusBarMessage("oxfmt installation cancelled", "info")
                    return
                }
                const message = err instanceof Error ? err.message : String(err)
                output.appendLine(`[error] Failed to install oxfmt: ${message}`)
                const choice = await vscode.window.showErrorMessage(
                    `R3BL Formatter: failed to install oxfmt (${message})`,
                    "Open Releases Page",
                    "Show Output",
                )
                if (choice === "Open Releases Page") {
                    await vscode.env.openExternal(vscode.Uri.parse(OXC_RELEASES_PAGE_URL))
                } else if (choice === "Show Output") {
                    output.show(true)
                }
            } finally {
                installInProgress = false
            }
        },
    )

    const provider: vscode.DocumentFormattingEditProvider = {
        async provideDocumentFormattingEdits(
            document: vscode.TextDocument,
            _options: vscode.FormattingOptions,
            token: vscode.CancellationToken,
        ): Promise<vscode.TextEdit[]> {
            const outcome = await computeDocumentEdits(document, token)
            return outcome.status === "edited" ? outcome.edits : []
        },
    }

    const selector: vscode.DocumentSelector = SUPPORTED_LANGUAGES.map((language) => ({
        language,
    }))
    const providerDisposable = vscode.languages.registerDocumentFormattingEditProvider(
        selector,
        provider,
    )

    context.subscriptions.push(formatDocumentCommand, installCommand, providerDisposable)
}

export function deactivate(): void {
    // Cleanup handled via context.subscriptions
}
