// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as vscode from "vscode"
import * as r3blCommonCode from "r3bl-common-code"
import { TaskSpaceManager } from "../taskSpaceManager"

function createMockMemento(initial: Record<string, unknown> = {}): vscode.Memento {
    const store = new Map<string, unknown>(Object.entries(initial))
    return {
        keys: () => Array.from(store.keys()),
        get: <T>(key: string, defaultValue?: T): T =>
            store.has(key) ? (store.get(key) as T) : (defaultValue as T),
        update: async (key: string, value: unknown): Promise<void> => {
            if (value === undefined) {
                store.delete(key)
            } else {
                store.set(key, value)
            }
        },
    }
}

function createMockContext(memento?: vscode.Memento): vscode.ExtensionContext {
    return {
        workspaceState: memento ?? createMockMemento(),
        subscriptions: [],
    } as unknown as vscode.ExtensionContext
}

describe("TaskSpaceManager startup orphan pruning & incomplete-restore protection", () => {
    const mockWorkspace = vscode.workspace as unknown as {
        workspaceFolders:
            | Array<{ uri: vscode.Uri; name: string; index: number }>
            | undefined
    }
    const mockFiles = (vscode as unknown as { __mockFiles: Map<string, Uint8Array> })
        .__mockFiles
    const storagePath = "/repo/.vscode/task-spaces.json"
    const origShowTextDocument = vscode.window.showTextDocument

    function setOpenTabs(relativePaths: string[]): void {
        const tabs = relativePaths.map((rel, idx) => ({
            input: new vscode.TabInputText(vscode.Uri.file(`/repo/${rel}`)),
            isPinned: false,
            isActive: idx === 0,
        }))
        ;(vscode.window.tabGroups as unknown as { all: unknown[] }).all = [
            { viewColumn: 1, tabs },
        ]
    }

    function installDiskBackedShowTextDocument(): void {
        vscode.window.showTextDocument = (async (uri: vscode.Uri) => {
            if (!mockFiles.has(uri.fsPath)) {
                throw new Error(`ENOENT: ${uri.fsPath}`)
            }
            const groups = vscode.window.tabGroups.all as unknown as Array<{
                viewColumn: number
                tabs: Array<{ input: unknown; isPinned: boolean; isActive: boolean }>
            }>
            if (groups.length === 0) {
                groups.push({ viewColumn: 1, tabs: [] })
            }
            const alreadyOpen = groups[0].tabs.some(
                (t) =>
                    t.input instanceof vscode.TabInputText &&
                    t.input.uri.fsPath === uri.fsPath,
            )
            if (!alreadyOpen) {
                groups[0].tabs.push({
                    input: new vscode.TabInputText(uri),
                    isPinned: false,
                    isActive: false,
                })
            }
            return {}
        }) as unknown as typeof vscode.window.showTextDocument
    }

    beforeEach(() => {
        mockFiles.clear()
        mockWorkspace.workspaceFolders = [
            { uri: vscode.Uri.file("/repo"), name: "repo", index: 0 },
        ]
        setOpenTabs([])
        vscode.window.showTextDocument = origShowTextDocument
    })

    afterEach(() => {
        vscode.window.showTextDocument = origShowTextDocument
        mockWorkspace.workspaceFolders = undefined
        mockFiles.clear()
        setOpenTabs([])
        jest.restoreAllMocks()
    })

    it("prunes orphaned task spaces on initialize, cleans stack/active/metadata/jump-points, and keeps existing ones", async () => {
        mockFiles.set("/repo/task/live_a.md", Buffer.from("# Live A", "utf8"))
        mockFiles.set("/repo/task/live_b.md", Buffer.from("# Live B", "utf8"))
        mockFiles.set(
            storagePath,
            Buffer.from(
                JSON.stringify(
                    {
                        version: "7.0",
                        taskSpaces: [
                            {
                                id: "live-a",
                                taskFile: "task/live_a.md",
                                tabs: [{ path: "task/live_a.md", isPinned: true }],
                                createdAt: 100,
                            },
                            {
                                id: "orphan-empty",
                                taskFile: "task/make-0.8.0-release.md",
                                tabs: [],
                                createdAt: 200,
                            },
                            {
                                id: "orphan-with-tabs",
                                taskFile: "task/fix-isatty-logic.md",
                                tabs: [{ path: "README.md", isPinned: false }],
                                createdAt: 300,
                            },
                            {
                                id: "live-b",
                                taskFile: "task/live_b.md",
                                tabs: [],
                                createdAt: 400,
                            },
                        ],
                        taskSpaceStackIds: ["live-a", "orphan-with-tabs", "dangling-id"],
                    },
                    null,
                    2,
                ),
                "utf8",
            ),
        )

        const memento = createMockMemento({
            activeTaskSpaceId: "orphan-empty",
            taskSpaceMetadata: {
                "live-a": { lastAccessed: 1000 },
                "orphan-empty": { lastAccessed: 2000 },
                "orphan-with-tabs": { lastAccessed: 3000 },
            },
        })

        const deletedJumpPointIds: string[] = []
        const manager = new TaskSpaceManager(createMockContext(memento), async (id) => {
            deletedJumpPointIds.push(id)
        })
        await manager.initialize()

        // Only task spaces with existing taskFile survive
        expect(manager.getTaskSpaces().map((ts) => ts.id)).toEqual(["live-a", "live-b"])
        // Orphaned activeTaskSpaceId was cleared
        expect(manager.getActiveTaskSpaceId()).toBeUndefined()
        // Stack pruned orphan-with-tabs & dangling-id, keeping live-a
        expect(manager.getStackState()).toEqual({
            mode: "parked",
            activeTaskSpaceId: undefined,
            headTaskSpaceId: "live-a",
            pausedTaskSpaceIds: [],
        })
        // Jump points & lastAccessed cleaned for pruned spaces
        expect(deletedJumpPointIds).toEqual(["orphan-empty", "orphan-with-tabs"])
        expect(await manager.getAllLastAccessed()).toEqual({ "live-a": 1000 })

        // Persisted JSON reflects pruned state and matches checksum (isOwnSave)
        const persisted = JSON.parse(
            Buffer.from(mockFiles.get(storagePath)!).toString("utf8"),
        )
        expect(persisted.taskSpaces.map((ts: { id: string }) => ts.id)).toEqual([
            "live-a",
            "live-b",
        ])
        expect(persisted.taskSpaceStackIds).toEqual(["live-a"])
        expect(manager.isOwnSave(persisted)).toBe(true)
    })

    it("clears stale activeTaskSpaceId when task-spaces.json is already clean without rewriting disk", async () => {
        mockFiles.set("/repo/task/live.md", Buffer.from("# Live", "utf8"))
        const initialJson = JSON.stringify(
            {
                version: "7.0",
                taskSpaces: [
                    {
                        id: "live-1",
                        taskFile: "task/live.md",
                        tabs: [],
                        createdAt: 100,
                    },
                ],
                taskSpaceStackIds: [],
            },
            null,
            2,
        )
        mockFiles.set(storagePath, Buffer.from(initialJson, "utf8"))
        const writeSpy = jest.spyOn(vscode.workspace.fs, "writeFile")

        const memento = createMockMemento({ activeTaskSpaceId: "deleted-elsewhere" })
        const manager = new TaskSpaceManager(createMockContext(memento))
        await manager.initialize()

        expect(manager.getActiveTaskSpaceId()).toBeUndefined()
        expect(writeSpy).not.toHaveBeenCalled()
    })

    it("does not prune when no workspace folder is open", async () => {
        mockWorkspace.workspaceFolders = undefined
        const memento = createMockMemento()
        const ctx = {
            workspaceState: memento,
            globalState: createMockMemento({
                taskSpaces: {
                    version: "7.0",
                    taskSpaces: [
                        {
                            id: "global-1",
                            taskFile: "task/nonexistent.md",
                            tabs: [],
                            createdAt: 100,
                        },
                    ],
                    taskSpaceStackIds: [],
                },
            }),
            subscriptions: [],
        } as unknown as vscode.ExtensionContext

        const manager = new TaskSpaceManager(ctx)
        await manager.initialize()

        expect(manager.getTaskSpaces().map((ts) => ts.id)).toEqual(["global-1"])
    })

    it("warns on skipped missing tabs and preserves saved tabs when switching away untouched (partial & total restore failures)", async () => {
        installDiskBackedShowTextDocument()
        const statusSpy = jest.spyOn(r3blCommonCode, "showStatusBarMessage")

        mockFiles.set("/repo/task/task_a.md", Buffer.from("# A", "utf8"))
        mockFiles.set("/repo/task/task_b.md", Buffer.from("# B", "utf8"))
        mockFiles.set("/repo/task/task_c.md", Buffer.from("# C", "utf8"))
        // Note: src/branch_only_1.rs and src/branch_only_2.rs do NOT exist on disk

        const manager = new TaskSpaceManager(createMockContext())
        await manager.initialize()

        const taskA = await manager.createTaskSpace("task/task_a.md", false, [
            { path: "task/task_a.md", isPinned: true },
            { path: "src/branch_only_1.rs", isPinned: false },
            { path: "src/branch_only_2.rs", isPinned: false },
        ])
        const taskB = await manager.createTaskSpace("task/task_b.md", false, [
            { path: "src/branch_only_1.rs", isPinned: false },
        ])
        const taskC = await manager.createTaskSpace("task/task_c.md", false, [
            { path: "task/task_c.md", isPinned: true },
        ])

        // Partial restore of Task A: 1 opens, 2 missing -> warning emitted
        await manager.switchTaskSpace(taskA.id)
        expect(statusSpy).toHaveBeenCalledWith(
            "Skipped 2 missing files on restore",
            "warning",
        )
        expect((await manager.getCurrentOpenTabs()).map((t) => t.path)).toEqual([
            "task/task_a.md",
        ])

        // Switching away untouched to Task B (total failure: 0 of 1 opens -> singular warning)
        statusSpy.mockClear()
        await manager.switchTaskSpace(taskB.id)
        expect(statusSpy).toHaveBeenCalledWith(
            "Skipped 1 missing file on restore",
            "warning",
        )
        // Task A's 3 saved tabs must NOT have been clobbered to [task/task_a.md]
        expect(manager.getTaskSpaceById(taskA.id)?.tabs.map((t) => t.path)).toEqual([
            "task/task_a.md",
            "src/branch_only_1.rs",
            "src/branch_only_2.rs",
        ])

        // Switching away untouched from Task B (0 tabs open) to Task C
        statusSpy.mockClear()
        await manager.switchTaskSpace(taskC.id)
        expect(statusSpy).not.toHaveBeenCalled()
        // Task B's saved tab must NOT have been clobbered to []
        expect(manager.getTaskSpaceById(taskB.id)?.tabs.map((t) => t.path)).toEqual([
            "src/branch_only_1.rs",
        ])
    })

    it("persists legitimate tab closes immediately when clearIncompleteRestoreFlag runs pre-debounce", async () => {
        installDiskBackedShowTextDocument()

        mockFiles.set("/repo/task/task_a.md", Buffer.from("# A", "utf8"))
        mockFiles.set("/repo/src/live.rs", Buffer.from("fn main() {}", "utf8"))
        mockFiles.set("/repo/task/task_b.md", Buffer.from("# B", "utf8"))

        const manager = new TaskSpaceManager(createMockContext())
        await manager.initialize()

        const taskA = await manager.createTaskSpace("task/task_a.md", false, [
            { path: "task/task_a.md", isPinned: true },
            { path: "src/live.rs", isPinned: false },
            { path: "src/missing.rs", isPinned: false },
        ])
        const taskB = await manager.createTaskSpace("task/task_b.md", false, [
            { path: "task/task_b.md", isPinned: true },
        ])

        // Partial restore opens task_a.md + src/live.rs and skips src/missing.rs
        await manager.switchTaskSpace(taskA.id)

        // User intentionally closes src/live.rs (onDidChangeTabs calls clearIncompleteRestoreFlag
        // synchronously BEFORE the 500ms debounce timer fires) and immediately switches away
        setOpenTabs(["task/task_a.md"])
        manager.clearIncompleteRestoreFlag()
        await manager.switchTaskSpace(taskB.id)

        // Intentional close MUST be persisted!
        expect(manager.getTaskSpaceById(taskA.id)?.tabs.map((t) => t.path)).toEqual([
            "task/task_a.md",
        ])
    })

    it("persists closing all tabs normally after a clean restore (zero missing files)", async () => {
        installDiskBackedShowTextDocument()

        mockFiles.set("/repo/task/task_a.md", Buffer.from("# A", "utf8"))
        mockFiles.set("/repo/task/task_b.md", Buffer.from("# B", "utf8"))

        const manager = new TaskSpaceManager(createMockContext())
        await manager.initialize()

        const taskA = await manager.createTaskSpace("task/task_a.md", false, [
            { path: "task/task_a.md", isPinned: true },
        ])
        const taskB = await manager.createTaskSpace("task/task_b.md", false, [
            { path: "task/task_b.md", isPinned: true },
        ])

        await manager.switchTaskSpace(taskA.id)
        // User closes all tabs in Task A and switches to Task B
        setOpenTabs([])
        await manager.switchTaskSpace(taskB.id)

        expect(manager.getTaskSpaceById(taskA.id)?.tabs).toEqual([])
    })

    it("clears incomplete-restore flag on manual updateTaskSpaceTabs and preserves tabs on closeCurrentTaskSpace", async () => {
        installDiskBackedShowTextDocument()

        mockFiles.set("/repo/task/task_a.md", Buffer.from("# A", "utf8"))
        mockFiles.set("/repo/task/task_b.md", Buffer.from("# B", "utf8"))

        const manager = new TaskSpaceManager(createMockContext())
        await manager.initialize()

        const taskA = await manager.createTaskSpace("task/task_a.md", false, [
            { path: "task/task_a.md", isPinned: true },
            { path: "src/missing.rs", isPinned: false },
        ])
        const taskB = await manager.createTaskSpace("task/task_b.md", false, [
            { path: "task/task_b.md", isPinned: true },
        ])

        // Partial restore of Task A, then closeCurrentTaskSpace untouched -> saved tabs preserved
        await manager.switchTaskSpace(taskA.id)
        await manager.closeCurrentTaskSpace()
        expect(manager.getTaskSpaceById(taskA.id)?.tabs.map((t) => t.path)).toEqual([
            "task/task_a.md",
            "src/missing.rs",
        ])

        // Partial restore again, then explicit manual save -> clears flag and saves new tabs
        await manager.switchTaskSpace(taskA.id)
        await manager.updateTaskSpaceTabs(taskA.id, [
            { path: "task/task_a.md", isPinned: true },
        ])
        setOpenTabs([])
        await manager.switchTaskSpace(taskB.id)
        expect(manager.getTaskSpaceById(taskA.id)?.tabs).toEqual([])
    })
})
