// Copyright (c) 2024-2025 R3BL LLC. Licensed under MIT License.

/**
 * Task Space & Spatial Context Switching Architecture
 * ====================================================
 *
 * Each Task Space preserves the user's **Spatial Context** across two dimensions:
 * - **Opened Tabs (Breadth):** Managed here (`TaskSpaceManager` + `.vscode/task-spaces.json`)
 * - **Jump Point Navigation (Depth):** Scoped by `activeTaskSpaceId` in `jumpPointNavigator.ts`
 *
 * All task space switching uses diff-based restore for minimal UI disruption.
 * The core implementation is private, with two public entry points named by trigger:
 *
 * ┌─────────────────────────────────────────────────────────────┐
 * │              diffSwitchToTaskSpace (private)                │
 * │              - Diff-based UI changes only                   │
 * │              - No save                                      │
 * └─────────────────────────────────────────────────────────────┘
 *                     ▲                           ▲
 *                     │                           │
 *         ┌───────────┴───────────┐   ┌───────────┴───────────┐
 *         │ switchToTaskSpace     │   │ switchToTaskSpace     │
 *         │ FromUserAction        │   │ FromFileWatcher       │
 *         │ (public)              │   │ (public)              │
 *         │ - Saves after switch  │   │ - No save             │
 *         │                       │   │ - Suppresses auto-save│
 *         └───────────────────────┘   └───────────────────────┘
 *
 * Why two entry points?
 * - FromUserAction: User clicks UI to switch → must persist the change
 * - FromFileWatcher: External change detected → just apply UI state,
 *   don't write back, and suppress auto-save during sync
 *
 *
 * Checksum-Based Change Detection
 * ===============================
 *
 * When multiple VS Code instances have the same project open, we need to detect
 * whether a file change came from our own save or from another instance.
 *
 * Problem: File watcher fires for ALL changes to task-spaces.json, including
 * our own writes. Without detection, this causes infinite sync loops:
 *   A saves → B's watcher fires → B applies → B saves → A's watcher fires → ...
 *
 * Solution: Track SHA256 checksum of what we last wrote (lastSavedChecksum).
 *
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │                    lastSavedChecksum                        │
 *   │         (in-memory, per VS Code instance)                   │
 *   │                                                             │
 *   │  - Set to null on construction                              │
 *   │  - Set to file's checksum in initialize() at startup        │
 *   │  - Updated after every save()                               │
 *   └─────────────────────────────────────────────────────────────┘
 *
 * When file watcher fires:
 *   1. Load new data from disk
 *   2. Compute checksum of loaded data
 *   3. Compare with lastSavedChecksum:
 *      - Match → We wrote this, skip (isOwnSave returns true)
 *      - Differ → External change, apply it (isOwnSave returns false)
 *
 * Example with two VS Code instances:
 *
 *   VS Code A                              VS Code B
 *   ─────────                              ─────────
 *   lastSavedChecksum = "abc123"           lastSavedChecksum = "xyz789"
 *
 *   A saves → file checksum "def456"
 *   A's lastSavedChecksum = "def456"
 *
 *                                          B's file watcher fires
 *                                          B loads → checksum "def456"
 *                                          "def456" !== "xyz789" → External!
 *                                          B applies changes
 *                                          B's lastSavedChecksum = "def456"
 *
 *   A's file watcher fires
 *   A loads → checksum "def456"
 *   "def456" === "def456" → Own save, skip!
 *
 *
 * Auto-Save Suppression During File Watcher Sync
 * ==============================================
 *
 * Problem: When syncing from file watcher, tab changes trigger onDidChangeTabs,
 * which would trigger auto-save after 500ms, causing another sync loop:
 *   A saves → B syncs → B's tabs change → B auto-saves → A syncs → ...
 *
 * Solution: Track active file watcher syncs with a counter (pendingFileWatcherSyncs).
 *
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │                 pendingFileWatcherSyncs                     │
 *   │         (in-memory counter, per VS Code instance)           │
 *   │                                                             │
 *   │  - Incremented before diffSwitchToTaskSpace in file watcher │
 *   │  - Decremented after diffSwitchToTaskSpace completes        │
 *   │  - Auto-save skips if counter > 0                           │
 *   └─────────────────────────────────────────────────────────────┘
 *
 * Flow:
 *   1. File watcher detects external change
 *   2. switchToTaskSpaceFromFileWatcher increments counter
 *   3. diffSwitchToTaskSpace changes tabs → onDidChangeTabs fires
 *   4. Auto-save checks isSyncingFromFileWatcher() → true → skips
 *   5. diffSwitchToTaskSpace completes → counter decremented
 *   6. Future user tab changes → counter is 0 → auto-save works normally
 *
 * Uses a counter (not boolean) to handle theoretical overlapping syncs.
 * No timing-based logic needed - the counter is set/cleared synchronously
 * around the async operation.
 */

import * as vscode from "vscode"
import * as path from "path"
import { showStatusBarMessage } from "r3bl-common-code"
import { TabInfo, TaskSpace, TaskSpaceStorage } from "./types"
import {
    CURRENT_STORAGE_VERSION,
    Storage,
    getTaskFileName,
    normalizeTaskFileName,
} from "./storage"
import {
    TaskStackState,
    StackTransition,
    StackTransitionOutcome,
    getActiveTaskSpaceIdFromState,
    hydrateStackState,
    transitionStack,
} from "./taskStackStateMachine"
import { randomUUID, createHash } from "crypto"

export interface PopOrResumeResult {
    readonly outcome: StackTransitionOutcome
    readonly poppedFrom?: TaskSpace
    readonly returnedTo?: TaskSpace
}

/** Non-task documentation files inside `task/` that must never become Task Spaces. */
export const EXCLUDED_TASK_DIR_FILES: readonly string[] = ["AGENTS.md", "README.md"]

/** Returns true when a file path or filename inside `task/` is excluded from Task Spaces. */
export function isExcludedTaskDirFile(filePathOrName: string): boolean {
    return EXCLUDED_TASK_DIR_FILES.includes(path.basename(filePathOrName))
}

export { getTaskFileName, normalizeTaskFileName }

export class TaskSpaceManager {
    private storage: Storage
    private data: TaskSpaceStorage
    private lastSavedChecksum: string | null = null

    /**
     * Counter tracking active file watcher sync operations.
     *
     * When syncing from file watcher, tab changes occur which trigger onDidChangeTabs.
     * Without this counter, those tab changes would trigger auto-save, causing a loop:
     *   A saves → B syncs → B's tabs change → B auto-saves → A syncs → ...
     *
     * By incrementing before sync and decrementing after, we can check if tab changes
     * are from file watcher sync (counter > 0) and skip auto-save in that case.
     *
     * Uses a counter (not boolean) to handle theoretical edge case of overlapping syncs.
     */
    private pendingFileWatcherSyncs: number = 0

    /**
     * Active task space ID for THIS VSCode instance.
     * Stored in workspaceState (per-instance), not in task-spaces.json (shared).
     * This allows multiple VSCode windows to have different task spaces active.
     */
    private activeTaskSpaceId: string | undefined

    /**
     * Tracks the task space ID whose most recent restore skipped one or more missing
     * files on disk. While set, `captureOutgoingActiveTabs` skips overwriting that
     * space's saved tabs so transient missing files (e.g., another git branch) do not
     * wipe saved tab lists when switching away.
     *
     * Cleared synchronously on any user tab mutation (`clearIncompleteRestoreFlag`),
     * on explicit save (`updateTaskSpaceTabs`), on every next restore, and whenever
     * `activeTaskSpaceId` leaves this ID. Never persisted.
     */
    private incompleteRestoreTaskSpaceId: string | undefined

    private onTaskSpaceDeleted?: (id: string) => Promise<void>

    constructor(
        context: vscode.ExtensionContext,
        onTaskSpaceDeleted?: (id: string) => Promise<void>,
    ) {
        this.storage = new Storage(context)
        this.onTaskSpaceDeleted = onTaskSpaceDeleted
        this.data = {
            version: CURRENT_STORAGE_VERSION,
            taskSpaces: [],
            taskSpaceStackIds: [],
        }
    }

    /**
     * Check if currently syncing from file watcher (to suppress auto-save)
     */
    isSyncingFromFileWatcher(): boolean {
        return this.pendingFileWatcherSyncs > 0
    }

    /**
     * Clears the incomplete-restore protection flag once the user explicitly modifies
     * open tabs (opening, closing, or pinning). Must be invoked synchronously inside
     * `onDidChangeTabs` before the auto-save debounce so a fast switch-away still
     * persists intentional tab closes.
     */
    clearIncompleteRestoreFlag(): void {
        this.incompleteRestoreTaskSpaceId = undefined
    }

    /**
     * Centralized setter for `activeTaskSpaceId` that keeps `incompleteRestoreTaskSpaceId`
     * consistent whenever focus leaves that task space.
     */
    private async setActiveTaskSpaceId(id: string | undefined): Promise<void> {
        this.activeTaskSpaceId = id
        if (
            this.incompleteRestoreTaskSpaceId &&
            this.incompleteRestoreTaskSpaceId !== id
        ) {
            this.incompleteRestoreTaskSpaceId = undefined
        }
        await this.storage.setActiveTaskSpaceId(id)
    }

    /**
     * Compute SHA256 checksum of task space data for change detection
     */
    private computeChecksum(data: TaskSpaceStorage): string {
        const json = JSON.stringify(data)
        return createHash("sha256").update(json).digest("hex")
    }

    /**
     * Check if loaded data matches what we last saved (to detect external changes)
     * Returns true if the data is from our own save, false if it's an external change
     */
    isOwnSave(loadedData: TaskSpaceStorage): boolean {
        if (this.lastSavedChecksum === null) {
            return false // Never saved, must be external
        }
        const loadedChecksum = this.computeChecksum(loadedData)
        return loadedChecksum === this.lastSavedChecksum
    }

    /**
     * Initialize manager by loading data from storage
     */
    async initialize(): Promise<void> {
        // Load task spaces from JSON (migration from 2.0 → 3.0 → 4.0 happens during load)
        this.data = await this.storage.loadTaskSpaces()

        // Persist migration to disk so the version doesn't stay stale
        if (this.storage.didMigrate()) {
            await this.save()
        } else {
            // Set initial checksum so we don't treat first load as external change
            this.lastSavedChecksum = this.computeChecksum(this.data)
        }

        // Load activeTaskSpaceId from workspaceState (per-instance)
        this.activeTaskSpaceId = this.storage.getActiveTaskSpaceId()

        // Dashboard Workflow: Enforce strict 1:1 contract on startup —
        // prune task spaces whose taskFile no longer exists on disk, then discover new files.
        await this.pruneOrphanedTaskSpaces()
        await this.discoverUnlinkedTaskFiles()
    }

    /**
     * Enforces the strict 1:1 contract between `task/*.md` files on disk and Task Spaces
     * in `.vscode/task-spaces.json` on startup (symmetric to `discoverUnlinkedTaskFiles()`
     * and live `onDidDelete`). Removes any Task Space whose `taskFile` no longer exists on
     * disk, cleans dangling `taskSpaceStackIds`, reconciles `activeTaskSpaceId`, prunes
     * scoped jump points, and persists once if anything changed.
     */
    async pruneOrphanedTaskSpaces(): Promise<string[]> {
        const workspaceFolder = this.getWorkspaceFolder()
        if (!workspaceFolder) {
            return []
        }

        const orphanedIds: string[] = []
        const surviving: TaskSpace[] = []

        for (const ts of this.data.taskSpaces) {
            if (!ts.taskFile) {
                orphanedIds.push(ts.id)
                continue
            }

            const fileUri = path.isAbsolute(ts.taskFile)
                ? vscode.Uri.file(ts.taskFile)
                : vscode.Uri.joinPath(workspaceFolder.uri, ts.taskFile)

            let exists = false
            try {
                await vscode.workspace.fs.stat(fileUri)
                exists = true
            } catch {
                exists = false
            }

            if (exists) {
                surviving.push(ts)
            } else {
                orphanedIds.push(ts.id)
            }
        }

        const survivingIds = new Set(surviving.map((ts) => ts.id))
        const prevStackIds = this.data.taskSpaceStackIds ?? []
        const filteredStackIds = prevStackIds.filter((id) => survivingIds.has(id))
        const stackChanged = filteredStackIds.length !== prevStackIds.length

        if (orphanedIds.length > 0 || stackChanged) {
            this.data.taskSpaces = surviving
            this.data.taskSpaceStackIds = filteredStackIds

            for (const id of orphanedIds) {
                await this.storage.removeLastAccessed(id)
                if (this.onTaskSpaceDeleted) {
                    await this.onTaskSpaceDeleted(id)
                }
            }

            await this.clearActiveIfDeleted()
            await this.save()

            if (orphanedIds.length > 0) {
                console.log(
                    `Pruned ${orphanedIds.length} orphaned task space(s) whose taskFile no longer exists on disk`,
                )
            }
        } else {
            // Reconcile stale per-instance activeTaskSpaceId even if task-spaces.json is clean
            await this.clearActiveIfDeleted()
        }

        return orphanedIds
    }

    /**
     * Discover any .md files in the task/ directory that are not yet linked to a Task Space
     * and automatically create Task Spaces for them in the Next Queue.
     */
    async discoverUnlinkedTaskFiles(): Promise<void> {
        const unlinkedFiles = await this.getUnlinkedTaskFiles()
        if (unlinkedFiles.length === 0) return

        console.log(
            `Found ${unlinkedFiles.length} unlinked task files, auto-picking up...`,
        )

        for (const file of unlinkedFiles) {
            // Use handleFileCreate to reuse existing logic for pickup
            await this.handleFileCreate(file)
        }
    }

    /**
     * Reload task spaces from disk (e.g., after git branch switch)
     * Returns the loaded data for checksum comparison
     */
    async reloadFromDisk(): Promise<TaskSpaceStorage> {
        this.data = await this.storage.loadTaskSpaces()
        return this.data
    }

    /**
     * Save current state to storage and update checksum
     */
    private async save(): Promise<void> {
        await this.storage.saveTaskSpaces(this.data)
        this.lastSavedChecksum = this.computeChecksum(this.data)
    }

    /**
     * Get all task spaces
     */
    getTaskSpaces(): TaskSpace[] {
        return [...this.data.taskSpaces]
    }

    /**
     * Get active task space
     */
    getActiveTaskSpace(): TaskSpace | undefined {
        return this.data.taskSpaces.find((ts) => ts.id === this.activeTaskSpaceId)
    }

    /**
     * Get active task space ID
     */
    getActiveTaskSpaceId(): string | undefined {
        return this.activeTaskSpaceId
    }

    /**
     * Get task space by ID
     */
    getTaskSpaceById(id: string | undefined): TaskSpace | undefined {
        if (!id) return undefined
        return this.data.taskSpaces.find((ts) => ts.id === id)
    }

    /**
     * Get the current Typestate view of the workspace Task Stack (`empty`, `on-stack`, or `parked`).
     */
    getStackState(): TaskStackState {
        return hydrateStackState(
            {
                activeTaskSpaceId: this.activeTaskSpaceId,
                taskSpaceStackIds: this.data.taskSpaceStackIds ?? [],
            },
            this.getValidTaskSpaceIds(),
        )
    }

    private getValidTaskSpaceIds(): Set<string> {
        return new Set(this.data.taskSpaces.map((ts) => ts.id))
    }

    /**
     * Clear activeTaskSpaceId if the task space was deleted externally.
     * Called by file watcher when detecting external changes.
     */
    async clearActiveIfDeleted(): Promise<void> {
        const tr = transitionStack(
            { mode: "empty", activeTaskSpaceId: this.activeTaskSpaceId },
            {
                type: "EXTERNAL_SYNC",
                snapshot: {
                    activeTaskSpaceId: this.activeTaskSpaceId,
                    taskSpaceStackIds: this.data.taskSpaceStackIds ?? [],
                },
            },
            this.getValidTaskSpaceIds(),
        )
        const nextActiveId = getActiveTaskSpaceIdFromState(tr.state)
        if (nextActiveId !== this.activeTaskSpaceId) {
            await this.setActiveTaskSpaceId(nextActiveId)
        }
    }

    /**
     * Create a new task space backed 1:1 by a `task/*.md` file.
     *
     * @param taskFileOrName - Relative path (`"task/foo.md"`) or filename (`"foo.md"` / `"foo"`)
     * @param setAsActive - If true, sets this as the active task space immediately
     * @param tabs - Optional tabs to initialize with. If not provided, uses currently open tabs.
     * @param options - Optional flags (`createFileIfMissing` defaults to `true`)
     */
    async createTaskSpace(
        taskFileOrName: string,
        setAsActive: boolean = false,
        tabs?: TabInfo[],
        options?: { createFileIfMissing?: boolean },
    ): Promise<TaskSpace> {
        let taskFile: string
        if (taskFileOrName.includes("/")) {
            taskFile = taskFileOrName
            if (isExcludedTaskDirFile(taskFile)) {
                throw new Error(
                    `File "${getTaskFileName(taskFile)}" is excluded from Task Spaces`,
                )
            }
        } else {
            const fileName = normalizeTaskFileName(taskFileOrName)
            if (!fileName) {
                throw new Error("Task filename cannot be empty")
            }
            if (isExcludedTaskDirFile(fileName)) {
                throw new Error(`File "${fileName}" is excluded from Task Spaces`)
            }
            taskFile = `task/${fileName}`
        }

        // Validate taskFile is not already linked
        if (this.hasLinkedTaskSpace(taskFile)) {
            throw new Error(`Task space "${getTaskFileName(taskFile)}" already exists`)
        }

        const createFileIfMissing = options?.createFileIfMissing ?? true
        if (createFileIfMissing) {
            const workspaceFolder = this.getWorkspaceFolder()
            if (!workspaceFolder) {
                throw new Error("Cannot create task space: no workspace folder open")
            }

            const fileUri = vscode.Uri.joinPath(workspaceFolder.uri, taskFile)
            let fileExists = false
            try {
                await vscode.workspace.fs.stat(fileUri)
                fileExists = true
            } catch {
                fileExists = false
            }

            if (!fileExists) {
                const taskDir = vscode.Uri.joinPath(
                    workspaceFolder.uri,
                    path.posix.dirname(taskFile),
                )
                try {
                    await vscode.workspace.fs.createDirectory(taskDir)
                } catch {}

                const content = `# ${getTaskFileName(taskFile)}\n\n- [ ] Task created via Dashboard Workflow\n`
                await vscode.workspace.fs.writeFile(fileUri, Buffer.from(content, "utf8"))
            }
        }

        const finalTabs = tabs ?? (await this.getCurrentOpenTabs())
        const activeTab = tabs ? undefined : this.getActiveTab()

        if (setAsActive && this.activeTaskSpaceId) {
            await this.captureOutgoingActiveTabs()
        }

        const taskSpace: TaskSpace = {
            id: randomUUID(),
            tabs: finalTabs,
            taskFile,
            activeTab,
            createdAt: Date.now(),
        }

        this.data.taskSpaces.push(taskSpace)

        // Set as active if requested via state machine SWITCH (parks any active stack cleanly)
        if (setAsActive) {
            const tr = transitionStack(
                this.getStackState(),
                { type: "SWITCH", targetTaskSpaceId: taskSpace.id },
                this.getValidTaskSpaceIds(),
            )
            this.data.taskSpaceStackIds = [...tr.snapshot.taskSpaceStackIds]
            await this.setActiveTaskSpaceId(tr.snapshot.activeTaskSpaceId)
        }

        // Set lastAccessed in workspace state (stored separately to avoid git noise)
        await this.storage.setLastAccessed(taskSpace.id, Date.now())

        await this.save()

        return taskSpace
    }

    /**
     * Delete a task space
     */
    async deleteTaskSpace(id: string, moveTaskFile: boolean = true): Promise<void> {
        const index = this.data.taskSpaces.findIndex((ts) => ts.id === id)
        if (index === -1) {
            throw new Error("Task space not found")
        }

        const tr = transitionStack(
            this.getStackState(),
            { type: "DELETE_TASK_SPACE", targetTaskSpaceId: id },
            this.getValidTaskSpaceIds(),
        )

        await this.archiveAndRemoveTaskSpaceRecord(index, moveTaskFile)

        this.data.taskSpaceStackIds = [...tr.snapshot.taskSpaceStackIds]
        await this.setActiveTaskSpaceId(tr.snapshot.activeTaskSpaceId)

        if (tr.closeAllTabs) {
            await this.closeAllOpenTabsSuppressed()
        }

        await this.save()
    }

    private async archiveAndRemoveTaskSpaceRecord(
        index: number,
        moveTaskFile: boolean,
    ): Promise<TaskSpace> {
        const taskSpace = this.data.taskSpaces[index]

        if (taskSpace.taskFile && moveTaskFile) {
            await this.moveTaskFileToDone(taskSpace.taskFile)
        }

        this.data.taskSpaces.splice(index, 1)
        await this.storage.removeLastAccessed(taskSpace.id)

        if (this.onTaskSpaceDeleted) {
            await this.onTaskSpaceDeleted(taskSpace.id)
        }

        return taskSpace
    }

    /**
     * Move task file from task/ to task/done/
     * If a file with the same name exists, add numeric suffix (_2, _3, etc.)
     */
    private async moveTaskFileToDone(taskFile: string): Promise<void> {
        const workspaceFolder = this.getWorkspaceFolder()
        if (!workspaceFolder) {
            // No workspace, can't move files
            return
        }

        try {
            // Construct paths
            // taskFile format: "task/task_name.md"
            const fileName = path.basename(taskFile) // "task_name.md"
            const fileExt = path.extname(fileName) // ".md"
            const fileBase = path.basename(fileName, fileExt) // "task_name"

            const sourceUri = vscode.Uri.joinPath(workspaceFolder.uri, taskFile)
            const doneDir = vscode.Uri.joinPath(workspaceFolder.uri, "task", "done")

            // Check if source file exists
            try {
                await vscode.workspace.fs.stat(sourceUri)
            } catch {
                // Source file doesn't exist, nothing to move (this is OK)
                return
            }

            // Ensure task/done/ directory exists
            try {
                await vscode.workspace.fs.createDirectory(doneDir)
            } catch {
                // Directory might already exist, ignore error
            }

            // Find a unique filename in task/done/
            let targetFileName = fileName
            let targetUri = vscode.Uri.joinPath(doneDir, targetFileName)
            let counter = 2

            while (true) {
                try {
                    await vscode.workspace.fs.stat(targetUri)
                    // File exists, try next number
                    targetFileName = `${fileBase}_${counter}${fileExt}`
                    targetUri = vscode.Uri.joinPath(doneDir, targetFileName)
                    counter++
                } catch {
                    // File doesn't exist, we can use this name
                    break
                }
            }

            // Move file
            await vscode.workspace.fs.rename(sourceUri, targetUri, {
                overwrite: false,
            })
        } catch (error) {
            // Log error but don't throw - we still want to delete the task space
            console.error(`Failed to move task file ${taskFile} to done/:`, error)

            // Show warning to user
            showStatusBarMessage(`Task space deleted but file move failed`, "warning")
        }
    }

    /**
     * Switch to a different task space - triggered by user action (UI click)
     * Saves the change to persist user's intent.
     * Suppresses auto-save during the switch to prevent race conditions.
     */
    async switchToTaskSpaceFromUserAction(
        id: string,
        additive: boolean = false,
    ): Promise<void> {
        // Suppress auto-save during switch to prevent saving partial state
        // or saving old tabs to the new task space
        this.pendingFileWatcherSyncs++
        try {
            await this.diffSwitchToTaskSpace(id, additive)
        } finally {
            this.pendingFileWatcherSyncs--
        }
        await this.save()
    }

    /**
     * Save the specified (or currently active) task space's open tabs into `this.data`
     * before switching away (without triggering a separate disk write).
     */
    private async captureOutgoingActiveTabs(targetId?: string): Promise<void> {
        const space = targetId
            ? this.getTaskSpaceById(targetId)
            : this.getActiveTaskSpace()
        if (!space) return

        if (this.incompleteRestoreTaskSpaceId === space.id) {
            // Editor tabs do not faithfully reflect `space.tabs` because its last restore
            // skipped missing files and the user made no tab edits since.
            this.incompleteRestoreTaskSpaceId = undefined
            return
        }

        const config = vscode.workspace.getConfiguration("r3bl-task-management")
        const autoSave = config.get<boolean>("autoSaveCurrentTaskSpace", true)
        if (!autoSave) return

        space.tabs = await this.getCurrentOpenTabs()
        space.activeTab = this.getActiveTab()
    }

    /**
     * Seed empty task spaces with their linked task file so there's something to open.
     */
    private seedEmptyTaskSpaceTabs(id: string): void {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (taskSpace && taskSpace.tabs.length === 0 && taskSpace.taskFile) {
            taskSpace.tabs = [{ path: taskSpace.taskFile, isPinned: true }]
        }
    }

    /**
     * Execute the side effects (tab capture, stack persistence, tab diff-switch / close)
     * described by a pure `StackTransition`.
     */
    private async executeStackTransition(tr: StackTransition): Promise<void> {
        if (tr.outcome === "noop") {
            return
        }

        if (tr.saveOutgoingTaskSpaceId) {
            await this.captureOutgoingActiveTabs(tr.saveOutgoingTaskSpaceId)
        }

        this.data.taskSpaceStackIds = [...tr.snapshot.taskSpaceStackIds]

        if (tr.openTargetTaskSpaceId) {
            const additive = !tr.saveOutgoingTaskSpaceId
            this.seedEmptyTaskSpaceTabs(tr.openTargetTaskSpaceId)
            await this.switchToTaskSpaceFromUserAction(tr.openTargetTaskSpaceId, additive)
            return
        }

        await this.setActiveTaskSpaceId(tr.snapshot.activeTaskSpaceId)

        if (tr.closeAllTabs) {
            await this.closeAllOpenTabsSuppressed()
        }

        await this.save()
    }

    /**
     * Remove a task space from the Task Stack (`[Remove from Stack]` button).
     */
    async removeFromTaskStack(id: string): Promise<void> {
        const tr = transitionStack(
            this.getStackState(),
            { type: "REMOVE_FROM_STACK", targetTaskSpaceId: id },
            this.getValidTaskSpaceIds(),
        )
        if (tr.outcome === "noop") return
        this.data.taskSpaceStackIds = [...tr.snapshot.taskSpaceStackIds]
        await this.save()
    }

    /**
     * Get the ordered TaskSpaces currently stored in the workspace Task Stack (bottom-to-head).
     */
    getTaskStackSpaces(): TaskSpace[] {
        const state = this.getStackState()
        switch (state.mode) {
            case "empty":
                return []
            case "on-stack":
            case "browsing-stack":
            case "parked":
                return [...state.pausedTaskSpaceIds, state.headTaskSpaceId]
                    .map((id) => this.getTaskSpaceById(id))
                    .filter((ts): ts is TaskSpace => !!ts)
            default: {
                const _exhaustive: never = state
                return _exhaustive
            }
        }
    }

    /**
     * Flat switch to a task space (`Enter` in Dashboard) — NEVER mutates or pops the stack:
     * - Selecting the Stack Head from `parked` or `browsing-stack` resumes the stack head.
     * - Selecting an interior paused caller enters `browsing-stack` without popping!
     * - Selecting an off-stack task parks the stack with its Head preserved.
     */
    async switchTaskSpace(id: string): Promise<StackTransitionOutcome> {
        const tr = transitionStack(
            this.getStackState(),
            { type: "SWITCH", targetTaskSpaceId: id },
            this.getValidTaskSpaceIds(),
        )
        await this.executeStackTransition(tr)
        return tr.outcome
    }

    /**
     * Explicitly push `id` onto the Task Stack (allowed from empty, on-stack, or off-stack).
     */
    async pushTaskSpace(id: string): Promise<StackTransitionOutcome> {
        const tr = transitionStack(
            this.getStackState(),
            { type: "PUSH", targetTaskSpaceId: id },
            this.getValidTaskSpaceIds(),
        )
        await this.executeStackTransition(tr)
        return tr.outcome
    }

    /**
     * Explicitly push the current active task space onto the Task Stack and start a clean
     * new subtask containing only its `task/*.md` file (no tab bleed from the caller).
     */
    async pushNewSubtask(
        taskFileOrName: string,
        options?: { createFileIfMissing?: boolean },
    ): Promise<TaskSpace> {
        const newSpace = await this.createTaskSpace(taskFileOrName, false, [], options)
        newSpace.tabs = [{ path: newSpace.taskFile, isPinned: true }]

        const tr = transitionStack(
            this.getStackState(),
            { type: "PUSH", targetTaskSpaceId: newSpace.id },
            this.getValidTaskSpaceIds(),
        )
        await this.executeStackTransition(tr)
        return newSpace
    }

    /**
     * Pop or Resume the Task Stack (`Alt+Shift+J`):
     * - When `on-stack`: saves head's tabs, pops head, and switches back to parent.
     * - When `parked` (off-stack or No Task Space): saves outgoing tabs and jumps back to
     *   the Parked Stack Head without popping its callers.
     * - When `empty`: saves and closes active task to `No Task Space`.
     */
    async popTaskSpace(): Promise<PopOrResumeResult | undefined> {
        const outgoingSpace = this.getActiveTaskSpace()
        const tr = transitionStack(
            this.getStackState(),
            { type: "POP_OR_RESUME" },
            this.getValidTaskSpaceIds(),
        )

        if (tr.outcome === "noop") {
            return undefined
        }

        const targetSpace = this.getTaskSpaceById(tr.openTargetTaskSpaceId)
        await this.executeStackTransition(tr)
        return {
            outcome: tr.outcome,
            poppedFrom: outgoingSpace,
            returnedTo: targetSpace,
        }
    }

    /**
     * Finish current task (`Alt+Shift+F`):
     * - Archives linked `.md` file to `task/done/` and prunes its jump points.
     * - If `on-stack`: pops back to the stacked parent task.
     * - If `parked` (off-stack) or `empty`: closes all open tabs (`No Task Space`) while
     *   preserving any parked stack intact.
     * Returns the parent task returned to, if any.
     */
    async finishCurrentTask(): Promise<TaskSpace | undefined> {
        const activeId = this.getActiveTaskSpaceId()
        if (!activeId) return undefined

        const index = this.data.taskSpaces.findIndex((ts) => ts.id === activeId)
        if (index === -1) return undefined

        const tr = transitionStack(
            this.getStackState(),
            { type: "FINISH_ACTIVE" },
            this.getValidTaskSpaceIds(),
        )

        await this.archiveAndRemoveTaskSpaceRecord(index, true)
        await this.executeStackTransition(tr)

        return this.getTaskSpaceById(tr.openTargetTaskSpaceId)
    }

    private async closeAllOpenTabsSuppressed(): Promise<void> {
        this.pendingFileWatcherSyncs++
        try {
            const allTabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs)
            if (allTabs.length > 0) {
                await vscode.window.tabGroups.close(allTabs)
            }
        } finally {
            this.pendingFileWatcherSyncs--
        }
    }

    /**
     * Close current task space (`Alt+Shift+C`): saves current tabs, clears active task
     * space state (parking the stack if currently on-stack), and closes open editor tabs.
     */
    async closeCurrentTaskSpace(): Promise<TaskSpace | undefined> {
        const activeTaskSpace = this.getActiveTaskSpace()
        if (!activeTaskSpace) {
            return undefined
        }

        const tr = transitionStack(
            this.getStackState(),
            { type: "CLOSE_ACTIVE" },
            this.getValidTaskSpaceIds(),
        )
        await this.executeStackTransition(tr)
        return activeTaskSpace
    }

    /**
     * Move a task to the Backlog (task/pending/)
     */
    async moveToBacklog(id: string): Promise<void> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (!taskSpace || !taskSpace.taskFile) {
            throw new Error("Task space not found or has no linked file")
        }

        const workspaceFolder = this.getWorkspaceFolder()
        if (workspaceFolder) {
            const sourceUri = vscode.Uri.joinPath(workspaceFolder.uri, taskSpace.taskFile)
            const pendingDir = vscode.Uri.joinPath(workspaceFolder.uri, "task", "pending")
            const fileName = path.basename(taskSpace.taskFile)
            const targetUri = vscode.Uri.joinPath(pendingDir, fileName)

            // Ensure pending/ exists
            try {
                await vscode.workspace.fs.createDirectory(pendingDir)
            } catch {}

            // Move file
            await vscode.workspace.fs.rename(sourceUri, targetUri, { overwrite: true })
        }

        // Delete the task space state (it will be auto-picked up if moved back to task/)
        await this.deleteTaskSpace(id, false) // false = don't move to done/
    }

    /**
     * Handle auto-pickup when a new .md file is created in task/
     */
    async handleFileCreate(taskFile: string): Promise<void> {
        // Skip excluded documentation files (e.g., task/AGENTS.md, task/README.md)
        if (isExcludedTaskDirFile(taskFile)) return

        // Skip if already linked
        if (this.hasLinkedTaskSpace(taskFile)) return

        // Skip if in pending/ or done/ (should be handled by watcher pattern, but double check)
        if (taskFile.includes("/pending/") || taskFile.includes("/done/")) return

        // Create the task space with NO tabs (empty) so it appears in Available Task Spaces
        await this.createTaskSpace(taskFile, false, [], { createFileIfMissing: false })
    }

    /**
     * Handle auto-cleanup when an .md file is deleted from task/
     */
    async handleFileDelete(taskFile: string): Promise<void> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.taskFile === taskFile)
        if (taskSpace) {
            // Delete task space but don't move the file (it's already gone)
            await this.deleteTaskSpace(taskSpace.id, false)
        }
    }

    /**
     * Switch to task space - triggered by file watcher (external sync)
     * Does NOT save (just applies external state to UI).
     * Uses pendingFileWatcherSyncs counter to suppress auto-save during sync.
     * Returns true if changes were made, false if tabs already matched.
     */
    async switchToTaskSpaceFromFileWatcher(id: string): Promise<boolean> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (!taskSpace) {
            throw new Error("Task space not found")
        }

        // Check if current tabs already match saved state
        const tabsMatch = await this.tabsMatchSavedState(taskSpace)

        if (!tabsMatch) {
            // Increment counter to suppress auto-save during sync
            this.pendingFileWatcherSyncs++
            try {
                // Use diff-based restore for minimal UI disruption
                await this.diffSwitchToTaskSpace(id)
            } finally {
                this.pendingFileWatcherSyncs--
            }
            return true
        }

        return false
    }

    /**
     * Rename a task space by renaming its underlying `task/*.md` file on disk.
     * Updates in-memory `taskFile` + open tab references before invoking `fs.rename`
     * (rolling back on error) so `onDidDelete`/`onDidCreate` file watchers stay no-ops.
     */
    async renameTaskSpace(id: string, newFileNameInput: string): Promise<string> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (!taskSpace) {
            throw new Error("Task space not found")
        }

        const workspaceFolder = this.getWorkspaceFolder()
        if (!workspaceFolder) {
            throw new Error("Cannot rename task space: no workspace folder open")
        }

        const newFileName = normalizeTaskFileName(newFileNameInput)
        if (!newFileName) {
            throw new Error("Task filename cannot be empty")
        }
        if (isExcludedTaskDirFile(newFileName)) {
            throw new Error(`File "${newFileName}" is excluded from Task Spaces`)
        }

        const oldTaskFile = taskSpace.taskFile
        const dir = path.posix.dirname(oldTaskFile)
        const newTaskFile = dir === "." ? newFileName : `${dir}/${newFileName}`

        if (newTaskFile === oldTaskFile) {
            return newFileName
        }

        if (this.hasLinkedTaskSpace(newTaskFile)) {
            throw new Error(`Task space "${newFileName}" already exists`)
        }

        const oldUri = vscode.Uri.joinPath(workspaceFolder.uri, oldTaskFile)
        const newUri = vscode.Uri.joinPath(workspaceFolder.uri, newTaskFile)

        // Prevent clobbering an existing unlinked file on disk
        let targetExists = false
        try {
            await vscode.workspace.fs.stat(newUri)
            targetExists = true
        } catch {
            targetExists = false
        }
        if (targetExists) {
            throw new Error(`File "${newFileName}" already exists`)
        }

        // Snapshot for rollback if fs.rename fails
        const snapshot = this.data.taskSpaces.map((ts) => ({
            ts,
            taskFile: ts.taskFile,
            tabs: ts.tabs.map((t) => ({ ...t })),
            activeTab: ts.activeTab,
        }))

        // Update in-memory references BEFORE renaming on disk so file watcher
        // onDidDelete(oldTaskFile) and onDidCreate(newTaskFile) are both safe no-ops
        taskSpace.taskFile = newTaskFile
        for (const ts of this.data.taskSpaces) {
            for (const tab of ts.tabs) {
                if (tab.path === oldTaskFile) {
                    tab.path = newTaskFile
                }
            }
            if (ts.activeTab === oldTaskFile) {
                ts.activeTab = newTaskFile
            }
        }

        try {
            await vscode.workspace.fs.rename(oldUri, newUri, { overwrite: false })
        } catch (error) {
            for (const entry of snapshot) {
                entry.ts.taskFile = entry.taskFile
                entry.ts.tabs = entry.tabs
                entry.ts.activeTab = entry.activeTab
            }
            throw error
        }

        await this.save()
        return newFileName
    }

    /**
     * Update tabs for a task space
     */
    async updateTaskSpaceTabs(id: string, tabs: TabInfo[]): Promise<void> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (!taskSpace) {
            throw new Error("Task space not found")
        }

        if (this.incompleteRestoreTaskSpaceId === id) {
            this.incompleteRestoreTaskSpaceId = undefined
        }

        taskSpace.tabs = tabs
        taskSpace.activeTab = this.getActiveTab()
        await this.save()
    }

    /**
     * Get currently open tabs with their pinned state
     */
    async getCurrentOpenTabs(): Promise<TabInfo[]> {
        const workspaceFolder = this.getWorkspaceFolder()
        if (!workspaceFolder) {
            // No workspace, return absolute paths
            return this.getOpenTabsAbsolute()
        }

        const tabs: TabInfo[] = []
        const workspaceRoot = workspaceFolder.uri.fsPath
        const seenPaths = new Set<string>()

        for (const tabGroup of vscode.window.tabGroups.all) {
            for (const tab of tabGroup.tabs) {
                const input = tab.input

                // Only include file tabs (not settings, output, etc.)
                if (input instanceof vscode.TabInputText) {
                    const filePath = input.uri.fsPath

                    // Convert to relative path from workspace root
                    const relativePath = path.relative(workspaceRoot, filePath)

                    // Only include files within workspace and avoid duplicates
                    if (!relativePath.startsWith("..") && !seenPaths.has(relativePath)) {
                        seenPaths.add(relativePath)
                        tabs.push({
                            path: relativePath,
                            isPinned: tab.isPinned,
                        })
                    }
                }
            }
        }

        return tabs
    }

    /**
     * Get the currently active tab's relative path
     */
    private getActiveTab(): string | undefined {
        const workspaceFolder = this.getWorkspaceFolder()
        const activeEditor = vscode.window.activeTextEditor

        if (!activeEditor) {
            return undefined
        }

        if (!workspaceFolder) {
            // No workspace, return absolute path
            return activeEditor.document.uri.fsPath
        }

        const filePath = activeEditor.document.uri.fsPath
        const workspaceRoot = workspaceFolder.uri.fsPath
        const relativePath = path.relative(workspaceRoot, filePath)

        // Only return if file is within workspace
        if (!relativePath.startsWith("..")) {
            return relativePath
        }

        return undefined
    }

    /**
     * Get currently open tabs as absolute paths with pinned state (fallback when no workspace)
     */
    private getOpenTabsAbsolute(): TabInfo[] {
        const tabs: TabInfo[] = []
        const seenPaths = new Set<string>()

        for (const tabGroup of vscode.window.tabGroups.all) {
            for (const tab of tabGroup.tabs) {
                const input = tab.input

                if (input instanceof vscode.TabInputText) {
                    const filePath = input.uri.fsPath
                    if (!seenPaths.has(filePath)) {
                        seenPaths.add(filePath)
                        tabs.push({
                            path: filePath,
                            isPinned: tab.isPinned,
                        })
                    }
                }
            }
        }

        return tabs
    }

    /**
     * Get workspace folder (first one if multiple)
     */
    private getWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
        const folders = vscode.workspace.workspaceFolders
        return folders && folders.length > 0 ? folders[0] : undefined
    }

    /**
     * Get all task files from task/ directory (task_*.md pattern)
     * Returns relative paths like "task/task_foo.md"
     */
    async getTaskFiles(): Promise<string[]> {
        const workspaceFolder = this.getWorkspaceFolder()
        if (!workspaceFolder) {
            return []
        }

        const taskFiles: string[] = []

        try {
            const taskDir = vscode.Uri.joinPath(workspaceFolder.uri, "task")

            // Check if task directory exists
            try {
                await vscode.workspace.fs.stat(taskDir)
            } catch {
                // task/ directory doesn't exist
                return []
            }

            // Read task/ directory contents - all .md files except excluded ones
            const files = await vscode.workspace.fs.readDirectory(taskDir)
            for (const [name, type] of files) {
                if (
                    type === vscode.FileType.File &&
                    name.endsWith(".md") &&
                    !isExcludedTaskDirFile(name)
                ) {
                    taskFiles.push(`task/${name}`)
                }
            }

            // Read task/pending/ directory if it exists
            const pendingDir = vscode.Uri.joinPath(taskDir, "pending")
            try {
                await vscode.workspace.fs.stat(pendingDir)
                const pendingFiles = await vscode.workspace.fs.readDirectory(pendingDir)
                for (const [name, type] of pendingFiles) {
                    if (
                        type === vscode.FileType.File &&
                        name.endsWith(".md") &&
                        !isExcludedTaskDirFile(name)
                    ) {
                        taskFiles.push(`task/pending/${name}`)
                    }
                }
            } catch {
                // task/pending/ directory doesn't exist, skip
            }

            return taskFiles.sort()
        } catch (error) {
            console.error("Failed to get task files:", error)
            return []
        }
    }

    /**
     * Get task files that don't have linked task spaces
     * Returns array of relative paths like "task/task_foo.md"
     */
    async getUnlinkedTaskFiles(): Promise<string[]> {
        const allTaskFiles = await this.getTaskFiles()
        const linkedFiles = new Set(
            this.data.taskSpaces.filter((ts) => ts.taskFile).map((ts) => ts.taskFile!),
        )

        return allTaskFiles.filter((file) => !linkedFiles.has(file))
    }

    /**
     * Check if a task file has a linked task space
     */
    hasLinkedTaskSpace(taskFile: string): boolean {
        return this.data.taskSpaces.some((ts) => ts.taskFile === taskFile)
    }

    /**
     * Check if current open tabs match the saved task space tabs
     * Compares paths, order, and pinned state
     */
    async tabsMatchSavedState(taskSpace: TaskSpace): Promise<boolean> {
        const currentTabs = await this.getCurrentOpenTabs()
        const savedTabs = taskSpace.tabs

        // Different number of tabs
        if (currentTabs.length !== savedTabs.length) {
            return false
        }

        // Compare each tab in order
        for (let i = 0; i < currentTabs.length; i++) {
            const current = currentTabs[i]
            const saved = savedTabs[i]

            // Different path or pinned state
            if (current.path !== saved.path || current.isPinned !== saved.isPinned) {
                return false
            }
        }

        // Compare active tab
        const currentActiveTab = this.getActiveTab()
        if (taskSpace.activeTab !== currentActiveTab) {
            return false
        }

        return true
    }

    /**
     * Diff-based switch to task space - applies minimal changes to match saved state
     * Only closes/opens/reorders/pins what's necessary
     * NOTE: Does not save - caller is responsible for saving if needed
     */
    /**
     * @param additive - If true, skip closing tabs not in the target (used when
     *   switching from "no task space" so pre-existing tabs are preserved).
     */
    private async diffSwitchToTaskSpace(
        id: string,
        additive: boolean = false,
    ): Promise<void> {
        const taskSpace = this.data.taskSpaces.find((ts) => ts.id === id)
        if (!taskSpace) {
            throw new Error("Task space not found")
        }

        const workspaceFolder = this.getWorkspaceFolder()
        const currentTabs = await this.getCurrentOpenTabs()
        const savedTabs = taskSpace.tabs

        // Build sets for quick lookup
        const currentPaths = new Set(currentTabs.map((t) => t.path))
        const savedPaths = new Set(savedTabs.map((t) => t.path))

        // 1. Close tabs that should be removed (skip if additive)
        if (!additive) {
            const tabsToClose = currentTabs.filter((t) => !savedPaths.has(t.path))
            for (const tab of tabsToClose) {
                await this.closeTabByPath(tab.path, workspaceFolder)
            }
        }

        // 2. Open tabs that should be added (at end initially)
        const tabsToOpen = savedTabs.filter((t) => !currentPaths.has(t.path))
        let skippedMissingCount = 0
        for (const tab of tabsToOpen) {
            const opened = await this.openSingleTab(tab.path, workspaceFolder)
            if (!opened) {
                skippedMissingCount++
            }
        }

        // 3. Reorder tabs to match saved order
        await this.reorderTabsToMatch(savedTabs, workspaceFolder)

        // 4. Fix pin states
        await this.syncPinStates(savedTabs, workspaceFolder)

        // 5. Focus the active tab
        if (taskSpace.activeTab) {
            await this.focusTab(taskSpace.activeTab, workspaceFolder)
        }

        // Update active task space ID (per-instance, stored in workspaceState)
        await this.setActiveTaskSpaceId(id)

        // Record whether this restore skipped missing files so leaving untouched does not
        // clobber `taskSpace.tabs` with the incomplete editor tab set
        this.incompleteRestoreTaskSpaceId = skippedMissingCount > 0 ? id : undefined

        if (skippedMissingCount > 0) {
            const noun = skippedMissingCount === 1 ? "file" : "files"
            showStatusBarMessage(
                `Skipped ${skippedMissingCount} missing ${noun} on restore`,
                "warning",
            )
        }

        // Update lastAccessed in workspace state (stored separately to avoid git noise)
        await this.storage.setLastAccessed(id, Date.now())
    }

    /**
     * Close a specific tab by its path
     */
    private async closeTabByPath(
        relativePath: string,
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): Promise<void> {
        const absolutePath = this.toAbsolutePath(relativePath, workspaceFolder)
        const uri = vscode.Uri.file(absolutePath)

        // Find the tab
        for (const tabGroup of vscode.window.tabGroups.all) {
            for (const tab of tabGroup.tabs) {
                const input = tab.input
                if (
                    input instanceof vscode.TabInputText &&
                    input.uri.fsPath === absolutePath
                ) {
                    await vscode.window.tabGroups.close(tab)
                    return
                }
            }
        }
    }

    /**
     * Open a single tab without pinning.
     * Returns `true` if opened, `false` if the file could not be opened on disk.
     */
    private async openSingleTab(
        relativePath: string,
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): Promise<boolean> {
        try {
            const absolutePath = this.toAbsolutePath(relativePath, workspaceFolder)
            const uri = vscode.Uri.file(absolutePath)
            await vscode.window.showTextDocument(uri, {
                preview: false,
                preserveFocus: true,
            })
            return true
        } catch (error) {
            console.log(`Failed to open tab: ${relativePath}`)
            return false
        }
    }

    /**
     * Focus a specific tab
     */
    private async focusTab(
        relativePath: string,
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): Promise<void> {
        try {
            const absolutePath = this.toAbsolutePath(relativePath, workspaceFolder)
            const uri = vscode.Uri.file(absolutePath)
            await vscode.window.showTextDocument(uri, {
                preview: false,
                preserveFocus: false,
            })
        } catch (error) {
            // Tab might not exist
        }
    }

    /**
     * Reorder tabs to match the target order using move commands
     */
    private async reorderTabsToMatch(
        targetTabs: TabInfo[],
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): Promise<void> {
        // Get current tab order
        const getCurrentOrder = (): string[] => {
            const paths: string[] = []
            const workspaceRoot = workspaceFolder?.uri.fsPath

            for (const tabGroup of vscode.window.tabGroups.all) {
                for (const tab of tabGroup.tabs) {
                    const input = tab.input
                    if (input instanceof vscode.TabInputText) {
                        const filePath = input.uri.fsPath
                        if (workspaceRoot) {
                            const relativePath = path.relative(workspaceRoot, filePath)
                            if (!relativePath.startsWith("..")) {
                                paths.push(relativePath)
                            }
                        } else {
                            paths.push(filePath)
                        }
                    }
                }
            }
            return paths
        }

        const targetOrder = targetTabs.map((t) => t.path)

        // Use insertion sort approach: for each position, move the correct tab there
        for (let targetPos = 0; targetPos < targetOrder.length; targetPos++) {
            const targetPath = targetOrder[targetPos]
            const currentOrder = getCurrentOrder()
            const currentPos = currentOrder.indexOf(targetPath)

            if (currentPos === -1 || currentPos === targetPos) {
                continue // Tab not found or already in position
            }

            // Focus the tab we want to move
            await this.focusTab(targetPath, workspaceFolder)

            // Move it to the target position
            if (currentPos > targetPos) {
                // Need to move left
                const moves = currentPos - targetPos
                for (let i = 0; i < moves; i++) {
                    await vscode.commands.executeCommand(
                        "workbench.action.moveEditorLeftInGroup",
                    )
                }
            } else {
                // Need to move right
                const moves = targetPos - currentPos
                for (let i = 0; i < moves; i++) {
                    await vscode.commands.executeCommand(
                        "workbench.action.moveEditorRightInGroup",
                    )
                }
            }
        }
    }

    /**
     * Sync pin states to match saved state
     */
    private async syncPinStates(
        savedTabs: TabInfo[],
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): Promise<void> {
        const workspaceRoot = workspaceFolder?.uri.fsPath

        for (const savedTab of savedTabs) {
            const absolutePath = this.toAbsolutePath(savedTab.path, workspaceFolder)

            // Find the tab and check its current pin state
            for (const tabGroup of vscode.window.tabGroups.all) {
                for (const tab of tabGroup.tabs) {
                    const input = tab.input
                    if (
                        input instanceof vscode.TabInputText &&
                        input.uri.fsPath === absolutePath
                    ) {
                        if (tab.isPinned !== savedTab.isPinned) {
                            // Focus the tab and toggle pin
                            await this.focusTab(savedTab.path, workspaceFolder)
                            if (savedTab.isPinned) {
                                await vscode.commands.executeCommand(
                                    "workbench.action.pinEditor",
                                )
                            } else {
                                await vscode.commands.executeCommand(
                                    "workbench.action.unpinEditor",
                                )
                            }
                        }
                        break
                    }
                }
            }
        }
    }

    /**
     * Convert relative path to absolute path
     */
    private toAbsolutePath(
        relativePath: string,
        workspaceFolder: vscode.WorkspaceFolder | undefined,
    ): string {
        if (path.isAbsolute(relativePath)) {
            return relativePath
        }
        if (workspaceFolder) {
            return path.join(workspaceFolder.uri.fsPath, relativePath)
        }
        return relativePath
    }

    /**
     * Get lastAccessed timestamp for a task space
     * This is stored in workspace state separately from task-spaces.json to avoid git noise
     */
    async getLastAccessed(taskSpaceId: string): Promise<number | undefined> {
        return await this.storage.getLastAccessed(taskSpaceId)
    }

    /**
     * Get all lastAccessed timestamps for all task spaces
     * This is stored in workspace state separately from task-spaces.json to avoid git noise
     */
    async getAllLastAccessed(): Promise<Record<string, number>> {
        return await this.storage.getAllLastAccessed()
    }
}
