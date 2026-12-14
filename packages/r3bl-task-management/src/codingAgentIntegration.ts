// Copyright (c) 2024-2026 R3BL LLC. Licensed under MIT License.

import { execFile } from "child_process"
import * as crypto from "crypto"
import * as fs from "fs"
import * as path from "path"
import { promisify } from "util"
import { showStatusBarMessage } from "r3bl-common-code"
import * as vscode from "vscode"

const execFileAsync = promisify(execFile)

export const AGENT_SKILLS_REL_DIR = ".agents/skills"
export const LEGACY_COMMAND_REL_PATH = ".agent/commands/r3bl-task.md"
export const AUTO_SYNC_SETTING_KEY = "autoSyncAgentSkills"

const WORKSPACE_TRIGGER_MARKERS: readonly string[] = [
    "AGENTS.md",
    ".agents",
    "task",
    path.join(".vscode", "task-spaces.json"),
]

const GIT_STATUS_TIMEOUT_MS = 3000

export interface SyncSkillsResult {
    installed: string[]
    updated: string[]
    unchanged: string[]
    skippedDirty: string[]
    legacyCommandRemoved: boolean
}

export interface SyncSkillsOptions {
    workspaceRoot: string
    templatesRoot: string
    isPathDirty?: (relPosixPath: string) => Promise<boolean>
}

/**
 * Returns true if the workspace contains any indicator that it uses AGENTS.md,
 * .agents/, task/, or R3BL Task Spaces.
 */
export function shouldAutoSyncWorkspace(workspaceRoot: string): boolean {
    return WORKSPACE_TRIGGER_MARKERS.some((marker) =>
        fs.existsSync(path.join(workspaceRoot, marker)),
    )
}

/**
 * Checks whether a relative path inside the workspace has uncommitted git changes.
 * Returns false if git is unavailable or the workspace is not a git repository.
 */
export async function isGitPathDirty(
    workspaceRoot: string,
    relPosixPath: string,
): Promise<boolean> {
    try {
        const { stdout } = await execFileAsync(
            "git",
            ["status", "--porcelain", "--", relPosixPath],
            {
                cwd: workspaceRoot,
                timeout: GIT_STATUS_TIMEOUT_MS,
            },
        )
        return stdout.trim().length > 0
    } catch {
        return false
    }
}

/**
 * Computes the SHA-256 hex digest of a buffer.
 */
function sha256(content: Buffer): string {
    return crypto.createHash("sha256").update(content).digest("hex")
}

/**
 * Recursively collects all regular files under `dirPath`, keyed by POSIX relative path.
 */
function collectRelativeFiles(
    dirPath: string,
    baseDir: string = dirPath,
): Map<string, string> {
    const result = new Map<string, string>()
    if (!fs.existsSync(dirPath)) {
        return result
    }

    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name)
        if (entry.isDirectory()) {
            const nested = collectRelativeFiles(fullPath, baseDir)
            for (const [relKey, absPath] of nested.entries()) {
                result.set(relKey, absPath)
            }
        } else if (entry.isFile()) {
            const relPosix = path.relative(baseDir, fullPath).split(path.sep).join("/")
            result.set(relPosix, fullPath)
        }
    }

    return result
}

/**
 * Returns true if two directory file trees have identical relative file paths and SHA-256 hashes.
 */
function directoriesMatch(
    templateFiles: Map<string, string>,
    installedFiles: Map<string, string>,
): boolean {
    if (templateFiles.size !== installedFiles.size) {
        return false
    }

    for (const [relKey, templatePath] of templateFiles.entries()) {
        const installedPath = installedFiles.get(relKey)
        if (!installedPath) {
            return false
        }
        const templateHash = sha256(fs.readFileSync(templatePath))
        const installedHash = sha256(fs.readFileSync(installedPath))
        if (templateHash !== installedHash) {
            return false
        }
    }

    return true
}

/**
 * Removes empty subdirectories recursively under `dirPath` (not removing `dirPath` itself).
 */
function pruneEmptySubdirectories(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
        return
    }

    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            const childDir = path.join(dirPath, entry.name)
            pruneEmptySubdirectories(childDir)
            if (fs.readdirSync(childDir).length === 0) {
                fs.rmdirSync(childDir)
            }
        }
    }
}

/**
 * Copies all files from `templateFiles` into `targetSkillDir` and removes stale files
 * inside `targetSkillDir` that are no longer present in `templateFiles`.
 */
function mirrorSkillDirectory(
    templateFiles: Map<string, string>,
    installedFiles: Map<string, string>,
    targetSkillDir: string,
): void {
    fs.mkdirSync(targetSkillDir, { recursive: true })

    for (const [relKey, templatePath] of templateFiles.entries()) {
        const destPath = path.join(targetSkillDir, ...relKey.split("/"))
        fs.mkdirSync(path.dirname(destPath), { recursive: true })
        const content = fs.readFileSync(templatePath)
        if (
            !fs.existsSync(destPath) ||
            sha256(fs.readFileSync(destPath)) !== sha256(content)
        ) {
            fs.writeFileSync(destPath, content)
        }
    }

    for (const [relKey, installedPath] of installedFiles.entries()) {
        if (!templateFiles.has(relKey) && fs.existsSync(installedPath)) {
            fs.unlinkSync(installedPath)
        }
    }

    pruneEmptySubdirectories(targetSkillDir)
}

/**
 * Removes legacy `.agent/commands/r3bl-task.md` if present and clean in git,
 * pruning empty `.agent/commands` and `.agent` directories afterward.
 */
async function cleanupLegacyCommandIfClean(
    workspaceRoot: string,
    checkDirty: (relPosixPath: string) => Promise<boolean>,
): Promise<boolean> {
    const legacyPath = path.join(workspaceRoot, ".agent", "commands", "r3bl-task.md")
    if (!fs.existsSync(legacyPath)) {
        return false
    }

    if (await checkDirty(LEGACY_COMMAND_REL_PATH)) {
        return false
    }

    fs.unlinkSync(legacyPath)

    const legacyCommandsDir = path.join(workspaceRoot, ".agent", "commands")
    if (
        fs.existsSync(legacyCommandsDir) &&
        fs.readdirSync(legacyCommandsDir).length === 0
    ) {
        fs.rmdirSync(legacyCommandsDir)
    }

    const legacyAgentDir = path.join(workspaceRoot, ".agent")
    if (fs.existsSync(legacyAgentDir) && fs.readdirSync(legacyAgentDir).length === 0) {
        fs.rmdirSync(legacyAgentDir)
    }

    return true
}

/**
 * Syncs all managed skill directories from `templatesRoot` into `<workspaceRoot>/.agents/skills/`.
 * Unmanaged repo-local skill directories are left untouched. Existing managed skills with
 * uncommitted git edits are skipped to prevent clobbering local work in progress.
 */
export async function syncManagedSkillsToWorkspace(
    options: SyncSkillsOptions,
): Promise<SyncSkillsResult> {
    const { workspaceRoot, templatesRoot } = options
    const checkDirty =
        options.isPathDirty ??
        ((relPosixPath: string) => isGitPathDirty(workspaceRoot, relPosixPath))

    const result: SyncSkillsResult = {
        installed: [],
        updated: [],
        unchanged: [],
        skippedDirty: [],
        legacyCommandRemoved: false,
    }

    if (!fs.existsSync(templatesRoot)) {
        return result
    }

    const skillsTargetRoot = path.join(workspaceRoot, ".agents", "skills")
    const templateSkillEntries = fs
        .readdirSync(templatesRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of templateSkillEntries) {
        const skillName = entry.name
        const templateSkillDir = path.join(templatesRoot, skillName)
        const targetSkillDir = path.join(skillsTargetRoot, skillName)
        const templateFiles = collectRelativeFiles(templateSkillDir)

        if (templateFiles.size === 0) {
            continue
        }

        const existedBefore = fs.existsSync(targetSkillDir)
        const installedFiles = existedBefore
            ? collectRelativeFiles(targetSkillDir)
            : new Map<string, string>()

        if (existedBefore && directoriesMatch(templateFiles, installedFiles)) {
            result.unchanged.push(skillName)
            continue
        }

        if (existedBefore) {
            const relSkillPath = `${AGENT_SKILLS_REL_DIR}/${skillName}`
            if (await checkDirty(relSkillPath)) {
                result.skippedDirty.push(skillName)
                continue
            }
        }

        mirrorSkillDirectory(templateFiles, installedFiles, targetSkillDir)

        if (existedBefore) {
            result.updated.push(skillName)
        } else {
            result.installed.push(skillName)
        }
    }

    result.legacyCommandRemoved = await cleanupLegacyCommandIfClean(
        workspaceRoot,
        checkDirty,
    )

    return result
}

function isAutoSyncEnabled(): boolean {
    const config = vscode.workspace.getConfiguration("r3bl-task-management")
    return config.get<boolean>(AUTO_SYNC_SETTING_KEY, true)
}

function getWorkspaceRoot(): string | undefined {
    const workspaceFolders = vscode.workspace.workspaceFolders
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return undefined
    }
    return workspaceFolders[0].uri.fsPath
}

function getTemplatesRoot(context: vscode.ExtensionContext): string {
    return path.join(context.extensionPath, "templates", "skills")
}

function reportSyncFeedback(result: SyncSkillsResult, isManual: boolean): void {
    const changedCount = result.installed.length + result.updated.length

    if (result.skippedDirty.length > 0) {
        const skippedList = result.skippedDirty.slice(0, 3).join(", ")
        const suffix =
            result.skippedDirty.length > 3
                ? ` (+${result.skippedDirty.length - 3} more)`
                : ""
        const syncedPrefix = changedCount > 0 ? `Synced ${changedCount}; ` : ""
        showStatusBarMessage(
            `${syncedPrefix}skipped dirty skills: ${skippedList}${suffix}`,
            "warning",
        )
        return
    }

    if (changedCount > 0 || result.legacyCommandRemoved) {
        const label = changedCount === 1 ? "skill" : "skills"
        const message =
            changedCount > 0
                ? `Synced ${changedCount} R3BL agent ${label}`
                : "Migrated legacy R3BL task command"
        showStatusBarMessage(message, "success")
        return
    }

    if (isManual) {
        showStatusBarMessage(
            `All ${result.unchanged.length} R3BL agent skills are up to date`,
            "info",
        )
    }
}

/**
 * Automatic workspace-scoped skill sync called on extension activation.
 * Runs only when `autoSyncAgentSkills` is enabled (default true) and the workspace
 * has AGENTS.md, .agents/, task/, or .vscode/task-spaces.json.
 */
export async function autoSyncCodingAgentSkills(
    context: vscode.ExtensionContext,
): Promise<SyncSkillsResult | undefined> {
    if (!isAutoSyncEnabled()) {
        return undefined
    }

    const workspaceRoot = getWorkspaceRoot()
    if (!workspaceRoot || !shouldAutoSyncWorkspace(workspaceRoot)) {
        return undefined
    }

    try {
        const result = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot: getTemplatesRoot(context),
        })
        reportSyncFeedback(result, false)
        return result
    } catch (error) {
        console.error("Failed to auto-sync coding agent skills:", error)
        return undefined
    }
}

/**
 * Triggered when a user creates a new Task Space or pushes a new subtask.
 * Respects `autoSyncAgentSkills` opt-out without requiring pre-existing trigger markers.
 */
export async function syncCodingAgentSkillsOnTaskCreation(
    context: vscode.ExtensionContext,
): Promise<SyncSkillsResult | undefined> {
    if (!isAutoSyncEnabled()) {
        return undefined
    }

    const workspaceRoot = getWorkspaceRoot()
    if (!workspaceRoot) {
        return undefined
    }

    try {
        const result = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot: getTemplatesRoot(context),
        })
        reportSyncFeedback(result, false)
        return result
    } catch (error) {
        console.error("Failed to sync coding agent skills on task creation:", error)
        return undefined
    }
}

/**
 * Explicit Command Palette action to sync bundled R3BL skills into `.agents/skills/`.
 * Runs regardless of `autoSyncAgentSkills` setting or trigger markers.
 */
export async function syncCodingAgentSkillsManual(
    context: vscode.ExtensionContext,
): Promise<boolean> {
    const workspaceRoot = getWorkspaceRoot()
    if (!workspaceRoot) {
        showStatusBarMessage("Cannot sync skills: No workspace folder open", "error")
        return false
    }

    const templatesRoot = getTemplatesRoot(context)
    if (!fs.existsSync(templatesRoot)) {
        showStatusBarMessage(
            "Cannot sync skills: Bundled skill templates not found",
            "error",
        )
        return false
    }

    try {
        const result = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
        })

        if (result.skippedDirty.length > 0) {
            const skippedList = result.skippedDirty.join(", ")
            const choice = await vscode.window.showWarningMessage(
                `The following R3BL managed skill(s) have uncommitted git changes: ${skippedList}. Overwrite them with the bundled versions?`,
                { modal: true },
                "Overwrite",
            )

            if (choice === "Overwrite") {
                const confirmedDirtyPaths = new Set(
                    result.skippedDirty.map(
                        (skillName) => `${AGENT_SKILLS_REL_DIR}/${skillName}`,
                    ),
                )
                const forcedResult = await syncManagedSkillsToWorkspace({
                    workspaceRoot,
                    templatesRoot,
                    isPathDirty: async (relPosixPath) =>
                        confirmedDirtyPaths.has(relPosixPath)
                            ? false
                            : isGitPathDirty(workspaceRoot, relPosixPath),
                })
                const mergedResult: SyncSkillsResult = {
                    installed: result.installed,
                    updated: [...result.updated, ...forcedResult.updated],
                    unchanged: forcedResult.unchanged,
                    skippedDirty: forcedResult.skippedDirty,
                    legacyCommandRemoved:
                        result.legacyCommandRemoved || forcedResult.legacyCommandRemoved,
                }
                reportSyncFeedback(mergedResult, true)
                return true
            }
        }

        reportSyncFeedback(result, true)
        return true
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to sync coding agent skills: ${error}`)
        return false
    }
}
