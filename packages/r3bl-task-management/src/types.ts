// Copyright (c) 2024-2025 R3BL LLC. Licensed under MIT License.

export interface TabInfo {
    path: string // Relative path from workspace root
    isPinned: boolean // Whether the tab is pinned
}

/**
 * A Task Space (1:1 with `task/<filename>.md`) owns a task's **Spatial Context**:
 * - **Opened Tabs (Breadth):** `tabs` + `activeTab` persisted here in `.vscode/task-spaces.json`
 * - **Jump Point Navigation (Depth):** per-task `JumpPoint[]` persisted in `.vscode/jump-points.json`
 *
 * The display label everywhere in the UI is `path.basename(taskFile)` directly — there is
 * no separate `name` field to drift from the filename on disk.
 */
export interface TaskSpace {
    id: string
    tabs: TabInfo[] // Tab information including path and pinned state
    taskFile: string // Relative path to task/*.md (1:1 mapping; basename is the display name)
    activeTab?: string // Optional relative path to the active tab
    createdAt: number
    // NOTE: lastAccessed is stored separately in VSCode workspace state to avoid git noise
}

export interface TaskSpaceStorage {
    version: string // For future schema migrations
    taskSpaces: TaskSpace[]
    taskSpaceStackIds?: string[] // Explicit Task Stack (bottom-to-head, workspace-wide)
}
