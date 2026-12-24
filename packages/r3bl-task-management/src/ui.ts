// Copyright (c) 2024-2025 R3BL LLC. Licensed under MIT License.

import * as vscode from "vscode"
import { showStatusBarMessage } from "r3bl-common-code"
import { TaskSpace } from "./types"
import {
    TaskSpaceManager,
    getTaskFileName,
    isExcludedTaskDirFile,
    normalizeTaskFileName,
} from "./taskSpaceManager"
import { syncCodingAgentSkillsOnTaskCreation } from "./codingAgentIntegration"

function formatTabCount(count: number): string {
    return `${count} ${count === 1 ? "tab" : "tabs"}`
}

interface TaskSpaceQuickPickItem extends vscode.QuickPickItem {
    taskSpace?: TaskSpace
    action?: "create" | "push-new" | "switch" | "finish" | "pop" | "close"
}

/**
 * Show main task spaces dialog (Dashboard Workflow)
 */
export async function showTaskSpacesDialog(
    manager: TaskSpaceManager,
    statusBar: vscode.StatusBarItem,
    context?: vscode.ExtensionContext,
): Promise<void> {
    const quickPick = vscode.window.createQuickPick<TaskSpaceQuickPickItem>()
    quickPick.placeholder = "Dashboard: Select a task (Enter = switch) or push onto stack"
    quickPick.matchOnDescription = true
    quickPick.matchOnDetail = true

    // Populate items
    const items: TaskSpaceQuickPickItem[] = []

    const activeTaskSpace = manager.getActiveTaskSpace()
    const stackState = manager.getStackState()
    const excludedIds = new Set<string>()
    if (activeTaskSpace) excludedIds.add(activeTaskSpace.id)

    // 1 & 2: Project Actions (top) + Current Context (middle) from Typestate (`empty` | `on-stack` | `browsing-stack` | `parked`)
    switch (stackState.mode) {
        case "on-stack": {
            const headSpace = manager.getTaskSpaceById(stackState.headTaskSpaceId)
            const parentId =
                stackState.pausedTaskSpaceIds[stackState.pausedTaskSpaceIds.length - 1]
            const parentSpace = manager.getTaskSpaceById(parentId)
            const headName = headSpace
                ? getTaskFileName(headSpace.taskFile)
                : "current task"
            const parentName = parentSpace
                ? getTaskFileName(parentSpace.taskFile)
                : "parent task"

            items.push({
                label: "Actions",
                kind: vscode.QuickPickItemKind.Separator,
            })
            items.push({
                label: "$(add) Create New Task Space",
                description: "Clone current tabs into a new task space (parks stack)",
                action: "create",
            })
            items.push({
                label: "$(layers) Push New Subtask",
                description: `Start clean (only new .md) & push "${headName}" onto stack`,
                action: "push-new",
            })
            items.push({
                label: "$(reply) Pop Task Stack",
                description: `Pause "${headName}" & return to "${parentName}" (Alt+Shift+J)`,
                action: "pop",
            })
            items.push({
                label: `$(check) Finish Current Task: ${headName}`,
                description: `Archive task & pop back to "${parentName}" (Alt+Shift+F)`,
                action: "finish",
            })
            items.push({
                label: `$(close) Close Current Task Space: ${headName}`,
                description: "Save and close tabs (parks stack) (Alt+Shift+C)",
                action: "close",
            })

            items.push({
                label: "Active Task Stack",
                kind: vscode.QuickPickItemKind.Separator,
            })
            if (headSpace) {
                excludedIds.add(headSpace.id)
                items.push(
                    createStackOrActiveItem(
                        headSpace,
                        "$(arrow-right) [HEAD] ",
                        "Current active head of Task Stack",
                        false,
                    ),
                )
            }
            const reversedPaused = [...stackState.pausedTaskSpaceIds].reverse()
            reversedPaused.forEach((pausedId, idx) => {
                excludedIds.add(pausedId)
                const ts = manager.getTaskSpaceById(pausedId)
                if (!ts) return
                const depth = idx + 1
                const indent = "  ".repeat(Math.min(depth, 3))
                items.push(
                    createStackOrActiveItem(
                        ts,
                        `${indent}↳ `,
                        `Paused on stack · ${depth} level${depth === 1 ? "" : "s"} down · Enter = browse frame`,
                        true,
                    ),
                )
            })
            break
        }

        case "browsing-stack": {
            const headSpace = manager.getTaskSpaceById(stackState.headTaskSpaceId)
            const headName = headSpace
                ? getTaskFileName(headSpace.taskFile)
                : "stack head"
            const activeName = activeTaskSpace
                ? getTaskFileName(activeTaskSpace.taskFile)
                : undefined

            items.push({
                label: "Actions",
                kind: vscode.QuickPickItemKind.Separator,
            })
            items.push({
                label: "$(add) Create New Task Space",
                description: "Clone current tabs into a new task space (parks stack)",
                action: "create",
            })
            items.push({
                label: "$(layers) Push New Subtask",
                description: `Start clean (only new .md) & push above "${headName}"`,
                action: "push-new",
            })
            if (headSpace) {
                items.push({
                    label: `$(layers) Resume Stack Head: ${headName}`,
                    description: activeName
                        ? `Save "${activeName}" & return to stack head (Alt+Shift+J)`
                        : "Return to stack head (Alt+Shift+J)",
                    action: "pop",
                })
            }
            if (activeName) {
                items.push({
                    label: `$(check) Finish Current Task: ${activeName}`,
                    description: `Archive frame & return to "${headName}" (Alt+Shift+F)`,
                    action: "finish",
                })
                items.push({
                    label: `$(close) Close Current Task Space: ${activeName}`,
                    description: "Save and close tabs (parks stack) (Alt+Shift+C)",
                    action: "close",
                })
            }

            items.push({
                label: "Active Task Stack (Browsing)",
                kind: vscode.QuickPickItemKind.Separator,
            })
            if (headSpace) {
                excludedIds.add(headSpace.id)
                items.push(
                    createStackOrActiveItem(
                        headSpace,
                        "$(reply) [Head] ",
                        "Stack Head · Enter or Alt+Shift+J = return to head",
                        true,
                    ),
                )
            }
            const reversedPaused = [...stackState.pausedTaskSpaceIds].reverse()
            reversedPaused.forEach((pausedId, idx) => {
                excludedIds.add(pausedId)
                const ts = manager.getTaskSpaceById(pausedId)
                if (!ts) return
                const depth = idx + 1
                const indent = "  ".repeat(Math.min(depth, 3))
                const isBrowsedActive = pausedId === stackState.activeTaskSpaceId
                items.push(
                    createStackOrActiveItem(
                        ts,
                        isBrowsedActive
                            ? `${indent}$(arrow-right) ↳ [Active] `
                            : `${indent}↳ `,
                        isBrowsedActive
                            ? `Viewing stack frame · ${depth} level${depth === 1 ? "" : "s"} below "${headName}" (stack preserved)`
                            : `Paused on stack · ${depth} level${depth === 1 ? "" : "s"} down · Enter = browse frame`,
                        true,
                    ),
                )
            })
            break
        }

        case "parked": {
            const headSpace = manager.getTaskSpaceById(stackState.headTaskSpaceId)
            const headName = headSpace
                ? getTaskFileName(headSpace.taskFile)
                : "stack head"
            const activeName = activeTaskSpace
                ? getTaskFileName(activeTaskSpace.taskFile)
                : undefined

            items.push({
                label: "Actions",
                kind: vscode.QuickPickItemKind.Separator,
            })
            items.push({
                label: "$(add) Create New Task Space",
                description: "Clone current tabs into a new task space",
                action: "create",
            })
            items.push({
                label: "$(layers) Push New Subtask",
                description: activeName
                    ? `Start clean & push "${activeName}" onto stack above "${headName}"`
                    : `Start clean & push onto parked stack above "${headName}"`,
                action: "push-new",
            })
            if (headSpace) {
                items.push({
                    label: `$(layers) Resume Parked Stack: ${headName}`,
                    description: activeName
                        ? `Save "${activeName}" & jump back to stack head (Alt+Shift+J)`
                        : "Jump back to parked stack head (Alt+Shift+J)",
                    action: "pop",
                })
            }
            if (activeName) {
                items.push({
                    label: `$(check) Finish Current Task: ${activeName}`,
                    description:
                        "Archive task & close tabs (parked stack preserved) (Alt+Shift+F)",
                    action: "finish",
                })
                items.push({
                    label: `$(close) Close Current Task Space: ${activeName}`,
                    description: "Save and close current task space tabs (Alt+Shift+C)",
                    action: "close",
                })
            }

            if (activeTaskSpace) {
                items.push({
                    label: "Active Task (Off-Stack)",
                    kind: vscode.QuickPickItemKind.Separator,
                })
                items.push(
                    createStackOrActiveItem(
                        activeTaskSpace,
                        "$(circle-filled) [Active] ",
                        "Working off-stack (parked stack preserved below)",
                        false,
                    ),
                )
            }

            items.push({
                label: "Parked Task Stack",
                kind: vscode.QuickPickItemKind.Separator,
            })
            if (headSpace) {
                excludedIds.add(headSpace.id)
                items.push(
                    createStackOrActiveItem(
                        headSpace,
                        "$(reply) [Head] ",
                        "Parked Stack Head · Enter = resume stack here",
                        true,
                    ),
                )
            }
            const reversedPaused = [...stackState.pausedTaskSpaceIds].reverse()
            reversedPaused.forEach((pausedId, idx) => {
                excludedIds.add(pausedId)
                const ts = manager.getTaskSpaceById(pausedId)
                if (!ts) return
                const indent = "  ".repeat(Math.min(idx + 1, 3))
                items.push(
                    createStackOrActiveItem(
                        ts,
                        `${indent}↳ `,
                        `Paused beneath "${headName}" · Enter = browse frame`,
                        true,
                    ),
                )
            })
            break
        }

        case "empty": {
            items.push({
                label: "Actions",
                kind: vscode.QuickPickItemKind.Separator,
            })
            items.push({
                label: "$(add) Create New Task Space",
                description: "Clone current tabs into a new task space",
                action: "create",
            })
            if (activeTaskSpace) {
                const activeName = getTaskFileName(activeTaskSpace.taskFile)
                items.push({
                    label: "$(layers) Push New Subtask",
                    description: `Start clean (only new .md) & push "${activeName}" onto stack`,
                    action: "push-new",
                })
                items.push({
                    label: `$(check) Finish Current Task: ${activeName}`,
                    description: "Archive task & close tabs (Alt+Shift+F)",
                    action: "finish",
                })
                items.push({
                    label: `$(close) Close Current Task Space: ${activeName}`,
                    description: "Save and close current task space tabs (Alt+Shift+C)",
                    action: "close",
                })
            }

            if (activeTaskSpace) {
                items.push({
                    label: "Active Task",
                    kind: vscode.QuickPickItemKind.Separator,
                })
                items.push(
                    createStackOrActiveItem(
                        activeTaskSpace,
                        "$(arrow-right) [Active] ",
                        "Current active task space",
                        false,
                    ),
                )
            }
            break
        }

        default: {
            const _exhaustive: never = stackState
            return _exhaustive
        }
    }

    // 3. [Bottom Section] Available Task Spaces
    const allTaskSpaces = manager.getTaskSpaces()
    const availableTasks = allTaskSpaces.filter((ts) => !excludedIds.has(ts.id))
    const canPushFromCurrentContext = !!activeTaskSpace || stackState.mode !== "empty"

    if (availableTasks.length > 0) {
        items.push({
            label: "Available Task Spaces",
            kind: vscode.QuickPickItemKind.Separator,
        })

        // Fetch lastAccessed timestamps for sorting
        const lastAccessedMap = await manager.getAllLastAccessed()
        const sortedAvailable = [...availableTasks].sort((a, b) => {
            const aTime = lastAccessedMap[a.id] || 0
            const bTime = lastAccessedMap[b.id] || 0
            return bTime - aTime
        })

        for (const ts of sortedAvailable) {
            const lastAccessed = lastAccessedMap[ts.id] || ts.createdAt
            items.push(
                createAvailableTaskItem(ts, lastAccessed, canPushFromCurrentContext),
            )
        }
    }

    quickPick.items = items

    // Handle selection (Enter key)
    quickPick.onDidAccept(async () => {
        const selected = quickPick.selectedItems[0]
        if (!selected) return

        quickPick.hide()

        if (selected.action === "create") {
            await handleCreateTaskSpace(manager, statusBar, context)
        } else if (selected.action === "push-new") {
            await handlePushNewSubtask(manager, statusBar, context)
        } else if (selected.action === "finish") {
            await vscode.commands.executeCommand("r3bl-task-management.finishCurrentTask")
        } else if (selected.action === "pop") {
            await vscode.commands.executeCommand("r3bl-task-management.popTaskSpace")
        } else if (selected.action === "close") {
            await vscode.commands.executeCommand(
                "r3bl-task-management.closeCurrentTaskSpace",
            )
        } else if (selected.taskSpace) {
            await handleSwitchTaskSpace(manager, selected.taskSpace, statusBar)
        }
    })

    // Handle button clicks
    quickPick.onDidTriggerItemButton(async (e) => {
        const item = e.item as TaskSpaceQuickPickItem
        if (!item.taskSpace) return

        const button = e.button
        const ts = item.taskSpace

        if (button.tooltip === "Push onto Stack") {
            quickPick.hide()
            await handlePushTaskSpace(manager, ts, statusBar)
        } else if (button.tooltip === "Rename") {
            quickPick.hide()
            await handleRenameTaskSpace(manager, ts, statusBar)
            await showTaskSpacesDialog(manager, statusBar, context)
        } else if (button.tooltip === "Delete") {
            quickPick.hide()
            await handleDeleteTaskSpace(manager, ts, statusBar)
            await showTaskSpacesDialog(manager, statusBar, context)
        } else if (button.tooltip === "Remove from Stack") {
            quickPick.hide()
            await manager.removeFromTaskStack(ts.id)
            updateStatusBar(statusBar, manager)
            await showTaskSpacesDialog(manager, statusBar, context)
        } else if (button.tooltip === "Move to Backlog") {
            quickPick.hide()
            if (ts.id === activeTaskSpace?.id) {
                await vscode.commands.executeCommand(
                    "r3bl-task-management.moveTaskToBacklog",
                )
            } else {
                await manager.moveToBacklog(ts.id)
                updateStatusBar(statusBar, manager)
                showStatusBarMessage(
                    `Moved "${getTaskFileName(ts.taskFile)}" to backlog`,
                    "success",
                )
                await showTaskSpacesDialog(manager, statusBar, context)
            }
        }
    })

    quickPick.onDidHide(() => quickPick.dispose())
    quickPick.show()
}

/**
 * Show QuickPick to explicitly push an existing task space or a clean new subtask onto the stack.
 */
export async function showPushTaskSpacePicker(
    manager: TaskSpaceManager,
    statusBar: vscode.StatusBarItem,
    context?: vscode.ExtensionContext,
): Promise<void> {
    const activeTaskSpace = manager.getActiveTaskSpace()
    const lastAccessedMap = await manager.getAllLastAccessed()

    const candidates = manager
        .getTaskSpaces()
        .filter((ts) => ts.id !== activeTaskSpace?.id)
        .sort((a, b) => (lastAccessedMap[b.id] || 0) - (lastAccessedMap[a.id] || 0))

    interface PushOption extends vscode.QuickPickItem {
        taskSpace?: TaskSpace
        isNewSubtask?: boolean
    }

    const items: PushOption[] = [
        {
            label: "$(layers) Push New Subtask",
            description:
                "Create a clean task space (only new .md file) & push onto stack",
            isNewSubtask: true,
        },
        ...candidates.map((ts) => ({
            label: `$(book) ${getTaskFileName(ts.taskFile)}`,
            description: formatTabCount(ts.tabs.length),
            taskSpace: ts,
        })),
    ]

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: activeTaskSpace
            ? `Push onto stack (pausing "${getTaskFileName(activeTaskSpace.taskFile)}")`
            : "Select a task space to open",
        matchOnDescription: true,
    })

    if (!selected) return

    if (selected.isNewSubtask) {
        await handlePushNewSubtask(manager, statusBar, context)
    } else if (selected.taskSpace) {
        await handlePushTaskSpace(manager, selected.taskSpace, statusBar)
    }
}

function standardTaskButtons(): vscode.QuickInputButton[] {
    return [
        {
            iconPath: new vscode.ThemeIcon("archive"),
            tooltip: "Move to Backlog",
        },
        {
            iconPath: new vscode.ThemeIcon("edit"),
            tooltip: "Rename",
        },
        {
            iconPath: new vscode.ThemeIcon("trash"),
            tooltip: "Delete",
        },
    ]
}

function createStackOrActiveItem(
    ts: TaskSpace,
    prefix: string,
    detail: string,
    canRemoveFromStack: boolean,
): TaskSpaceQuickPickItem {
    const buttons: vscode.QuickInputButton[] = []
    if (canRemoveFromStack) {
        buttons.push({
            iconPath: new vscode.ThemeIcon("close"),
            tooltip: "Remove from Stack",
        })
    }
    buttons.push(...standardTaskButtons())

    return {
        label: `${prefix}${getTaskFileName(ts.taskFile)}`,
        description: formatTabCount(ts.tabs.length),
        detail,
        taskSpace: ts,
        buttons,
    }
}

function createAvailableTaskItem(
    ts: TaskSpace,
    lastAccessed: number | undefined,
    canPush: boolean,
): TaskSpaceQuickPickItem {
    const buttons: vscode.QuickInputButton[] = []
    if (canPush) {
        buttons.push({
            iconPath: new vscode.ThemeIcon("layers"),
            tooltip: "Push onto Stack",
        })
    }
    buttons.push(...standardTaskButtons())

    return {
        label: `$(book) ${getTaskFileName(ts.taskFile)}`,
        description: formatTabCount(ts.tabs.length),
        detail: `Last accessed: ${formatRelativeTime(lastAccessed || ts.createdAt)}`,
        taskSpace: ts,
        buttons,
    }
}

function getPausedCount(manager: TaskSpaceManager): number {
    const state = manager.getStackState()
    return state.mode === "empty" ? 0 : state.pausedTaskSpaceIds.length
}

/**
 * Handle explicitly pushing an existing task space onto the stack
 */
async function handlePushTaskSpace(
    manager: TaskSpaceManager,
    taskSpace: TaskSpace,
    statusBar: vscode.StatusBarItem,
): Promise<void> {
    const fileName = getTaskFileName(taskSpace.taskFile)
    const isJoiningParkedStack =
        manager.getStackState().mode === "parked" &&
        manager.getActiveTaskSpaceId() === taskSpace.id

    if (!isJoiningParkedStack && manager.getActiveTaskSpaceId() === taskSpace.id) {
        showStatusBarMessage(`Already in "${fileName}"`, "info")
        return
    }

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: `Pushing "${fileName}" onto stack...`,
            cancellable: false,
        },
        async () => {
            try {
                await manager.pushTaskSpace(taskSpace.id)
                updateStatusBar(statusBar, manager)
                showStatusBarMessage(
                    isJoiningParkedStack
                        ? `Pushed "${fileName}" onto parked stack (stack depth: ${getPausedCount(manager)})`
                        : `Pushed to "${fileName}" (stack depth: ${getPausedCount(manager)})`,
                    "success",
                )
            } catch (error) {
                showStatusBarMessage(`Failed to push task space: ${error}`, "error")
            }
        },
    )
}

/**
 * Shared prompt helper for choosing a new `task/<filename>.md` or linking an existing
 * unlinked `task/*.md` file.
 */
async function promptTaskSpaceFile(
    manager: TaskSpaceManager,
    namePrompt: string,
): Promise<{ taskFile: string; createFileIfMissing: boolean } | undefined> {
    const unlinkedFiles = await manager.getUnlinkedTaskFiles()

    if (unlinkedFiles.length > 0) {
        const mode = await vscode.window.showQuickPick(
            [
                {
                    label: "$(new-file) Create New Task File",
                    description: "Create a new task/*.md file",
                    mode: "new" as const,
                },
                {
                    label: "$(file) Link Existing Task File",
                    description: `${unlinkedFiles.length} unlinked file${unlinkedFiles.length === 1 ? "" : "s"} in task/`,
                    mode: "link" as const,
                },
            ],
            { placeHolder: "Create a new task file or link an existing one?" },
        )

        if (!mode) return undefined

        if (mode.mode === "link") {
            const selected = await vscode.window.showQuickPick(
                unlinkedFiles.map((file) => ({
                    label: `$(file) ${getTaskFileName(file)}`,
                    description: file,
                    taskFile: file,
                })),
                { placeHolder: "Select an existing task file to link" },
            )
            if (!selected) return undefined
            return { taskFile: selected.taskFile, createFileIfMissing: false }
        }
    }

    const input = await vscode.window.showInputBox({
        prompt: namePrompt,
        placeHolder: "e.g., task_feature_auth.md or fix-bug.md",
        validateInput: (value) => {
            const fileName = normalizeTaskFileName(value)
            if (!fileName) {
                return "Enter a valid filename (e.g., task_feature_auth.md)"
            }
            if (isExcludedTaskDirFile(fileName)) {
                return `"${fileName}" is excluded from Task Spaces`
            }
            if (manager.hasLinkedTaskSpace(`task/${fileName}`)) {
                return `Task space "${fileName}" already exists`
            }
            return null
        },
    })

    if (!input) return undefined

    const fileName = normalizeTaskFileName(input)
    return { taskFile: `task/${fileName}`, createFileIfMissing: true }
}

/**
 * Handle creating a new task space (clones currently open tabs)
 */
async function handleCreateTaskSpace(
    manager: TaskSpaceManager,
    statusBar: vscode.StatusBarItem,
    context?: vscode.ExtensionContext,
): Promise<void> {
    const details = await promptTaskSpaceFile(
        manager,
        "Enter task filename (saved under task/)",
    )
    if (!details) return

    try {
        const taskSpace = await manager.createTaskSpace(
            details.taskFile,
            false,
            undefined,
            { createFileIfMissing: details.createFileIfMissing },
        )
        await manager.switchTaskSpace(taskSpace.id)
        updateStatusBar(statusBar, manager)

        showStatusBarMessage(
            `Task space "${getTaskFileName(taskSpace.taskFile)}" created (${formatTabCount(taskSpace.tabs.length)})`,
            "success",
        )

        if (context) {
            await syncCodingAgentSkillsOnTaskCreation(context)
        }
    } catch (error) {
        showStatusBarMessage(`Failed to create task space: ${error}`, "error")
    }
}

/**
 * Handle pushing a clean new subtask onto the Task Stack (only its task/*.md file open)
 */
async function handlePushNewSubtask(
    manager: TaskSpaceManager,
    statusBar: vscode.StatusBarItem,
    context?: vscode.ExtensionContext,
): Promise<void> {
    const details = await promptTaskSpaceFile(
        manager,
        "Enter subtask filename (saved under task/)",
    )
    if (!details) return

    try {
        const subtask = await manager.pushNewSubtask(details.taskFile, {
            createFileIfMissing: details.createFileIfMissing,
        })
        updateStatusBar(statusBar, manager)

        showStatusBarMessage(
            `Pushed clean subtask "${getTaskFileName(subtask.taskFile)}" (stack depth: ${getPausedCount(manager)})`,
            "success",
        )

        if (context) {
            await syncCodingAgentSkillsOnTaskCreation(context)
        }
    } catch (error) {
        showStatusBarMessage(`Failed to push subtask: ${error}`, "error")
    }
}

/**
 * Handle flat switching to a task space (without pushing current task onto the stack)
 */
async function handleSwitchTaskSpace(
    manager: TaskSpaceManager,
    taskSpace: TaskSpace,
    statusBar: vscode.StatusBarItem,
): Promise<void> {
    const fileName = getTaskFileName(taskSpace.taskFile)

    // Check if already active
    if (manager.getActiveTaskSpaceId() === taskSpace.id) {
        showStatusBarMessage(`Already in "${fileName}"`, "info")
        return
    }

    // Optional: Confirm before switching (if configured)
    const config = vscode.workspace.getConfiguration("r3bl-task-management")
    const confirmBeforeSwitch = config.get<boolean>("confirmBeforeSwitch", false)

    if (confirmBeforeSwitch) {
        const confirm = await vscode.window.showQuickPick(
            [
                { label: "Yes", description: "Switch task space" },
                { label: "No", description: "Cancel" },
            ],
            { placeHolder: `Switch to task space "${fileName}"?` },
        )

        if (confirm?.label !== "Yes") {
            return
        }
    }

    // Show progress indicator
    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: `Switching to "${fileName}"...`,
            cancellable: false,
        },
        async (progress) => {
            try {
                progress.report({ increment: 0 })

                // Flat switch task space (or resume parked stack if selecting stack head)
                const outcome = await manager.switchTaskSpace(taskSpace.id)

                progress.report({ increment: 100 })

                // Update status bar
                updateStatusBar(statusBar, manager)

                // Show confirmation
                const actionVerb =
                    outcome === "resumed-stack"
                        ? "Resumed stack head"
                        : outcome === "browsed-stack"
                          ? "Browsing stack frame"
                          : "Switched to"
                showStatusBarMessage(
                    `${actionVerb} "${fileName}" (${formatTabCount(taskSpace.tabs.length)})`,
                    "success",
                )
            } catch (error) {
                showStatusBarMessage(`Failed to switch task space: ${error}`, "error")
            }
        },
    )
}

/**
 * Handle deleting a task space
 */
async function handleDeleteTaskSpace(
    manager: TaskSpaceManager,
    taskSpace: TaskSpace,
    statusBar: vscode.StatusBarItem,
): Promise<void> {
    const fileName = getTaskFileName(taskSpace.taskFile)
    const message = `Delete task space "${fileName}"?\n\n"${fileName}" can be moved to task/done/ or left in place.\n\nThis cannot be undone.`

    const result = await vscode.window.showWarningMessage(
        message,
        { modal: true },
        "Close without moving",
        "Close and move",
    )

    if (!result) {
        return // User cancelled
    }

    const moveFile = result === "Close and move"

    try {
        await manager.deleteTaskSpace(taskSpace.id, moveFile)
        updateStatusBar(statusBar, manager)
        showStatusBarMessage(`Task space "${fileName}" deleted`, "success")
    } catch (error) {
        showStatusBarMessage(`Failed to delete task space: ${error}`, "error")
    }
}

/**
 * Handle renaming a task space (renames its underlying task/*.md file on disk)
 */
async function handleRenameTaskSpace(
    manager: TaskSpaceManager,
    taskSpace: TaskSpace,
    statusBar: vscode.StatusBarItem,
): Promise<void> {
    const currentFileName = getTaskFileName(taskSpace.taskFile)
    const input = await vscode.window.showInputBox({
        prompt: "Enter new task filename (renames file in task/)",
        value: currentFileName,
        placeHolder: currentFileName,
        validateInput: (value) => {
            const normalized = normalizeTaskFileName(value)
            if (!normalized) {
                return "Enter a valid filename (e.g., task_feature_auth.md)"
            }
            if (isExcludedTaskDirFile(normalized)) {
                return `"${normalized}" is excluded from Task Spaces`
            }
            if (
                normalized !== currentFileName &&
                manager.hasLinkedTaskSpace(`task/${normalized}`)
            ) {
                return `Task space "${normalized}" already exists`
            }
            return null
        },
    })

    if (!input) return

    const normalized = normalizeTaskFileName(input)
    if (!normalized || normalized === currentFileName) {
        return // No change
    }

    try {
        const renamedFileName = await manager.renameTaskSpace(taskSpace.id, normalized)

        // Update status bar
        updateStatusBar(statusBar, manager)

        // Show confirmation
        showStatusBarMessage(`Renamed task file to "${renamedFileName}"`, "success")
    } catch (error) {
        showStatusBarMessage(`Failed to rename task space: ${error}`, "error")
    }
}

/**
 * Update status bar with current task space
 */
export function updateStatusBar(
    statusBarItem: vscode.StatusBarItem,
    manager: TaskSpaceManager,
): void {
    // Check if status bar is enabled in settings
    const config = vscode.workspace.getConfiguration("r3bl-task-management")
    const showStatusBar = config.get<boolean>("showStatusBar", true)

    if (!showStatusBar) {
        statusBarItem.hide()
        return
    }

    const activeTaskSpace = manager.getActiveTaskSpace()
    const stackState = manager.getStackState()
    const stackChain = manager
        .getTaskStackSpaces()
        .map((ts) => getTaskFileName(ts.taskFile))
        .join(" → ")

    switch (stackState.mode) {
        case "on-stack": {
            const pausedCount = stackState.pausedTaskSpaceIds.length
            const name = activeTaskSpace
                ? getTaskFileName(activeTaskSpace.taskFile)
                : "Task"
            const tabCount = activeTaskSpace?.tabs.length ?? 0
            statusBarItem.text = `$(layers) ${name} (${tabCount}) [stack: ${pausedCount}]`
            statusBarItem.backgroundColor = undefined
            statusBarItem.tooltip = `Active (Stack Head): ${name}\nTask Stack (bottom → head): ${stackChain}\nPress Alt+Shift+J to pop · Click to manage (Alt+Shift+T)`
            statusBarItem.show()
            return
        }
        case "browsing-stack": {
            const headSpace = manager.getTaskSpaceById(stackState.headTaskSpaceId)
            const headName = headSpace ? getTaskFileName(headSpace.taskFile) : "head"
            const name = activeTaskSpace
                ? getTaskFileName(activeTaskSpace.taskFile)
                : "Task"
            const tabCount = activeTaskSpace?.tabs.length ?? 0
            statusBarItem.text = `$(layers) ${name} (${tabCount}) [in stack · head: ${headName}]`
            statusBarItem.backgroundColor = undefined
            statusBarItem.tooltip = `Active (Browsing Stack Frame): ${name}\nTask Stack (bottom → head): ${stackChain}\nPress Alt+Shift+J to return to stack head "${headName}" · Click to manage (Alt+Shift+T)`
            statusBarItem.show()
            return
        }
        case "parked": {
            const headSpace = manager.getTaskSpaceById(stackState.headTaskSpaceId)
            const parkedSuffix = headSpace
                ? ` [parked: ${getTaskFileName(headSpace.taskFile)}]`
                : ""
            const parkedTooltip = `\nParked Stack (bottom → head): ${stackChain}\nPress Alt+Shift+J to resume stack head`
            if (activeTaskSpace) {
                const activeName = getTaskFileName(activeTaskSpace.taskFile)
                statusBarItem.text = `$(book) ${activeName} (${activeTaskSpace.tabs.length})${parkedSuffix}`
                statusBarItem.backgroundColor = undefined
                statusBarItem.tooltip = `Active (off-stack): ${activeName}${parkedTooltip}\nClick to manage task spaces (Alt+Shift+T)`
            } else {
                statusBarItem.text = `$(book) No Task Space${parkedSuffix}`
                statusBarItem.backgroundColor = new vscode.ThemeColor(
                    "statusBarItem.warningBackground",
                )
                statusBarItem.tooltip = `No active task space${parkedTooltip}\nClick to manage task spaces (Alt+Shift+T)`
            }
            statusBarItem.show()
            return
        }
        case "empty": {
            if (activeTaskSpace) {
                const activeName = getTaskFileName(activeTaskSpace.taskFile)
                statusBarItem.text = `$(book) ${activeName} (${activeTaskSpace.tabs.length})`
                statusBarItem.backgroundColor = undefined
                statusBarItem.tooltip = `Active: ${activeName}\nClick to manage task spaces (Alt+Shift+T)`
            } else {
                statusBarItem.text = "$(book) No Task Space"
                statusBarItem.backgroundColor = new vscode.ThemeColor(
                    "statusBarItem.warningBackground",
                )
                statusBarItem.tooltip =
                    "No active task space\nClick to manage task spaces (Alt+Shift+T)"
            }
            statusBarItem.show()
            return
        }
        default: {
            const _exhaustive: never = stackState
            return _exhaustive
        }
    }
}

/**
 * Create status bar item
 */
export function createStatusBarItem(): vscode.StatusBarItem {
    const statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        100, // Priority (higher = more left)
    )

    statusBarItem.command = "r3bl-task-management.showTaskSpaces"
    statusBarItem.tooltip = "Click to manage task spaces (Alt+Shift+T)"

    return statusBarItem
}

/**
 * Format timestamp as relative time (e.g., "2 hours ago")
 */
function formatRelativeTime(timestamp: number): string {
    const now = Date.now()
    const diff = now - timestamp

    const seconds = Math.floor(diff / 1000)
    const minutes = Math.floor(seconds / 60)
    const hours = Math.floor(minutes / 60)
    const days = Math.floor(hours / 24)

    if (days > 0) {
        return `${days} day${days === 1 ? "" : "s"} ago`
    }
    if (hours > 0) {
        return `${hours} hour${hours === 1 ? "" : "s"} ago`
    }
    if (minutes > 0) {
        return `${minutes} minute${minutes === 1 ? "" : "s"} ago`
    }
    return "Just now"
}
