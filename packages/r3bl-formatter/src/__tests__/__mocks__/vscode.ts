// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.
// Minimal vscode mock for unit testing.

export class Position {
    constructor(
        public readonly line: number,
        public readonly character: number,
    ) {}
}

export class Range {
    constructor(
        public readonly start: Position,
        public readonly end: Position,
    ) {}
}

export class TextEdit {
    constructor(
        public readonly range: Range,
        public readonly newText: string,
    ) {}

    static replace(range: Range, newText: string): TextEdit {
        return new TextEdit(range, newText)
    }
}

export const ProgressLocation = {
    Notification: 15,
}

export const Uri = {
    file: (fsPath: string) => ({ fsPath, scheme: "file" }),
    parse: (value: string) => ({ toString: () => value, scheme: "https" }),
}

export const env = {
    openExternal: jest.fn().mockResolvedValue(true),
}

export const mockOutputLines: string[] = []
export const mockOutputChannel = {
    appendLine: jest.fn((line: string) => {
        mockOutputLines.push(line)
    }),
    show: jest.fn(),
    dispose: jest.fn(),
}

export const window = {
    activeTextEditor: undefined as unknown,
    createOutputChannel: jest.fn(() => mockOutputChannel),
    showWarningMessage: jest.fn().mockResolvedValue(undefined),
    showErrorMessage: jest.fn().mockResolvedValue(undefined),
    withProgress: jest.fn(async (_opts: unknown, task: Function) => {
        const progress = { report: jest.fn() }
        const token = {
            isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose: () => undefined }),
        }
        return task(progress, token)
    }),
}

export const mockConfigValues = new Map<string, unknown>()
export const mockWorkspaceFolders: Array<{ uri: { fsPath: string; scheme: string } }> = []

export const workspace = {
    get workspaceFolders() {
        return mockWorkspaceFolders
    },
    getWorkspaceFolder: jest.fn(() => mockWorkspaceFolders[0]),
    getConfiguration: jest.fn((section?: string) => ({
        get: <T>(key: string, defaultValue?: T): T => {
            const fullKey = section ? `${section}.${key}` : key
            if (mockConfigValues.has(fullKey)) {
                return mockConfigValues.get(fullKey) as T
            }
            if (mockConfigValues.has(key)) {
                return mockConfigValues.get(key) as T
            }
            return defaultValue as T
        },
    })),
}

export const registeredCommands = new Map<string, (...args: unknown[]) => unknown>()
export const registeredFormatters: Array<{
    selector: unknown
    provider: { provideDocumentFormattingEdits: Function }
}> = []

export const commands = {
    executeCommand: jest
        .fn()
        .mockImplementation((command: string, ...args: unknown[]) => {
            const handler = registeredCommands.get(command)
            if (handler) {
                return handler(...args)
            }
            return Promise.resolve()
        }),
    registerCommand: jest
        .fn()
        .mockImplementation((id: string, handler: (...args: unknown[]) => unknown) => {
            registeredCommands.set(id, handler)
            return {
                dispose: () => {
                    registeredCommands.delete(id)
                },
            }
        }),
}

export const languages = {
    registerDocumentFormattingEditProvider: jest.fn(
        (selector: unknown, provider: { provideDocumentFormattingEdits: Function }) => {
            const entry = { selector, provider }
            registeredFormatters.push(entry)
            return {
                dispose: () => {
                    const idx = registeredFormatters.indexOf(entry)
                    if (idx >= 0) {
                        registeredFormatters.splice(idx, 1)
                    }
                },
            }
        },
    ),
}
