// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as fsSync from "fs"
import * as os from "os"
import * as path from "path"
import * as vscode from "vscode"
import { showStatusBarMessage } from "r3bl-common-code"
import { activate, FORMAT_COMMAND_ID, INSTALL_COMMAND_ID } from "../extension"
import { SUPPORTED_LANGUAGES } from "../oxfmtRunner"

const vscodeMock = vscode as unknown as {
    Position: new (line: number, ch: number) => { line: number; character: number }
    mockConfigValues: Map<string, unknown>
    mockWorkspaceFolders: Array<{ uri: { fsPath: string; scheme: string } }>
    mockOutputLines: string[]
    registeredCommands: Map<string, (...args: unknown[]) => unknown>
    registeredFormatters: Array<{
        selector: Array<{ language: string }>
        provider: { provideDocumentFormattingEdits: Function }
    }>
    window: {
        activeTextEditor: unknown
        showWarningMessage: jest.Mock
        showErrorMessage: jest.Mock
    }
    commands: {
        executeCommand: jest.Mock
    }
}

function makeFakeDocument(text: string, languageId: string, filePath?: string) {
    const lineStarts = [0]
    for (let i = 0; i < text.length; i++) {
        if (text[i] === "\n") {
            lineStarts.push(i + 1)
        }
    }
    return {
        uri: filePath
            ? { scheme: "file", fsPath: filePath }
            : { scheme: "untitled", fsPath: "" },
        fileName: filePath ?? "Untitled-1",
        languageId,
        getText: () => text,
        positionAt: (offset: number) => {
            let line = 0
            for (let i = 0; i < lineStarts.length; i++) {
                if (lineStarts[i] <= offset) {
                    line = i
                } else {
                    break
                }
            }
            return new vscodeMock.Position(line, offset - lineStarts[line])
        },
    }
}

const LOCAL_OXFMT = path.join(os.homedir(), ".local", "bin", "oxfmt")
const HAS_LOCAL_OXFMT = fsSync.existsSync(LOCAL_OXFMT)

describe("r3bl-formatter extension activation & provider", () => {
    let tmpDir: string

    beforeEach(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-ext-test-"))
        vscodeMock.mockConfigValues.clear()
        vscodeMock.mockWorkspaceFolders.length = 0
        vscodeMock.mockOutputLines.length = 0
        vscodeMock.registeredCommands.clear()
        vscodeMock.registeredFormatters.length = 0
        vscodeMock.window.activeTextEditor = undefined
        jest.clearAllMocks()
    })

    afterEach(async () => {
        await fs.rm(tmpDir, { recursive: true, force: true })
    })

    it("registers commands and formatting provider for all supported languages", () => {
        const context = {
            subscriptions: [],
            globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
        } as unknown as vscode.ExtensionContext

        activate(context)

        expect(vscodeMock.registeredCommands.has(FORMAT_COMMAND_ID)).toBe(true)
        expect(vscodeMock.registeredCommands.has(INSTALL_COMMAND_ID)).toBe(true)
        expect(vscodeMock.registeredCommands.size).toBe(2)
        expect(vscodeMock.registeredFormatters).toHaveLength(1)

        const registeredLangs = vscodeMock.registeredFormatters[0].selector.map(
            (s) => s.language,
        )
        expect(registeredLangs).toEqual(SUPPORTED_LANGUAGES)
    })

    it("package.json declares activationEvents and configurationDefaults for every supported language", async () => {
        const pkgPath = path.resolve(__dirname, "..", "..", "package.json")
        const pkg = JSON.parse(await fs.readFile(pkgPath, "utf8"))
        for (const lang of SUPPORTED_LANGUAGES) {
            expect(pkg.activationEvents).toContain(`onLanguage:${lang}`)
            expect(pkg.contributes.configurationDefaults[`[${lang}]`]).toEqual({
                "editor.defaultFormatter": "R3BL.r3bl-formatter",
            })
        }
    })

    it("formatDocument command reports warning for unsupported active language", async () => {
        const context = {
            subscriptions: [],
            globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
        } as unknown as vscode.ExtensionContext

        activate(context)
        vscodeMock.window.activeTextEditor = {
            document: makeFakeDocument("fn main() {}\n", "rust"),
            edit: jest.fn(),
        }

        await vscodeMock.commands.executeCommand(FORMAT_COMMAND_ID)
        expect(showStatusBarMessage).toHaveBeenCalledWith(
            "Oxfmt does not support 'rust' files",
            "warning",
        )
    })

    it("prompts missing-binary warning only once per window session", async () => {
        vscodeMock.mockConfigValues.set(
            "r3bl-formatter.oxfmtPath",
            path.join(tmpDir, "missing-oxfmt"),
        )
        const context = {
            subscriptions: [],
            globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
        } as unknown as vscode.ExtensionContext

        activate(context)
        const provider = vscodeMock.registeredFormatters[0].provider
        const doc = makeFakeDocument("const x=1\n", "typescript")
        const token = {
            isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose: () => undefined }),
        }

        const edits1 = await provider.provideDocumentFormattingEdits(doc, {}, token)
        const edits2 = await provider.provideDocumentFormattingEdits(doc, {}, token)
        await new Promise((resolve) => setImmediate(resolve))

        expect(edits1).toEqual([])
        expect(edits2).toEqual([])
        expect(vscodeMock.window.showWarningMessage).toHaveBeenCalledTimes(1)
    })

    it("returns empty edits when disabled", async () => {
        vscodeMock.mockConfigValues.set("r3bl-formatter.enable", false)
        const context = {
            subscriptions: [],
            globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
        } as unknown as vscode.ExtensionContext

        activate(context)
        const provider = vscodeMock.registeredFormatters[0].provider
        const doc = makeFakeDocument("const x=1\n", "typescript")
        const token = {
            isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose: () => undefined }),
        }

        const edits = await provider.provideDocumentFormattingEdits(doc, {}, token)
        expect(edits).toEqual([])
        expect(vscodeMock.window.showWarningMessage).not.toHaveBeenCalled()
    })

    if (HAS_LOCAL_OXFMT) {
        it("produces a minimal TextEdit using local standalone oxfmt", async () => {
            vscodeMock.mockConfigValues.set("r3bl-formatter.oxfmtPath", LOCAL_OXFMT)
            await fs.writeFile(
                path.join(tmpDir, ".prettierrc"),
                JSON.stringify({ tabWidth: 4, semi: false }),
            )
            const filePath = path.join(tmpDir, "demo.ts")
            await fs.writeFile(filePath, "const x=1;\n")
            vscodeMock.mockWorkspaceFolders.push({
                uri: { fsPath: tmpDir, scheme: "file" },
            })

            const context = {
                subscriptions: [],
                globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
            } as unknown as vscode.ExtensionContext

            activate(context)
            const provider = vscodeMock.registeredFormatters[0].provider
            const doc = makeFakeDocument("const x=1;\n", "typescript", filePath)
            const token = {
                isCancellationRequested: false,
                onCancellationRequested: () => ({ dispose: () => undefined }),
            }

            const edits = await provider.provideDocumentFormattingEdits(doc, {}, token)
            expect(edits).toHaveLength(1)
            expect(edits[0].newText).toBe(" = 1")
        })

        it("installOxfmt command skips downloading when a system/configured oxfmt already exists", async () => {
            vscodeMock.mockConfigValues.set("r3bl-formatter.oxfmtPath", LOCAL_OXFMT)
            const context = {
                subscriptions: [],
                globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
            } as unknown as vscode.ExtensionContext

            activate(context)
            await vscodeMock.commands.executeCommand(INSTALL_COMMAND_ID)

            expect(showStatusBarMessage).toHaveBeenCalledWith(
                `oxfmt already installed at ${LOCAL_OXFMT}`,
                "info",
            )
            expect(
                vscodeMock.mockOutputLines.some((l) => l.includes("Skipping download")),
            ).toBe(true)
        })

        it("formatDocument command applies edits directly to active editor", async () => {
            vscodeMock.mockConfigValues.set("r3bl-formatter.oxfmtPath", LOCAL_OXFMT)
            await fs.writeFile(
                path.join(tmpDir, ".prettierrc"),
                JSON.stringify({ tabWidth: 4, semi: false }),
            )
            const filePath = path.join(tmpDir, "direct.ts")
            await fs.writeFile(filePath, "const y=2;\n")
            vscodeMock.mockWorkspaceFolders.push({
                uri: { fsPath: tmpDir, scheme: "file" },
            })

            const replaceMock = jest.fn()
            vscodeMock.window.activeTextEditor = {
                document: makeFakeDocument("const y=2;\n", "typescript", filePath),
                edit: jest.fn(async (cb: (b: { replace: jest.Mock }) => void) => {
                    cb({ replace: replaceMock })
                    return true
                }),
            }

            const context = {
                subscriptions: [],
                globalStorageUri: { fsPath: path.join(tmpDir, "globalStorage") },
            } as unknown as vscode.ExtensionContext

            activate(context)
            await vscodeMock.commands.executeCommand(FORMAT_COMMAND_ID)

            expect(replaceMock).toHaveBeenCalledTimes(1)
            expect(replaceMock.mock.calls[0][1]).toBe(" = 2")
            expect(showStatusBarMessage).toHaveBeenCalledWith(
                "Formatted with oxfmt",
                "success",
            )
        })
    }
})
