// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import { execFileSync } from "child_process"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import * as vscode from "vscode"
import {
    AUTO_SYNC_SETTING_KEY,
    autoSyncCodingAgentSkills,
    isGitPathDirty,
    shouldAutoSyncWorkspace,
    syncCodingAgentSkillsManual,
    syncCodingAgentSkillsOnTaskCreation,
    syncManagedSkillsToWorkspace,
} from "../codingAgentIntegration"
import {
    EXCLUDED_TASK_DIR_FILES,
    TaskSpaceManager,
    getTaskFileName,
    isExcludedTaskDirFile,
    normalizeTaskFileName,
} from "../taskSpaceManager"

function createTempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function writeFileRecursive(filePath: string, content: string): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, content, "utf8")
}

function createSampleTemplates(templatesRoot: string): void {
    writeFileRecursive(
        path.join(templatesRoot, "r3bl-task", "SKILL.md"),
        "---\nname: r3bl-task\ndescription: Task lifecycle\n---\n# v1\n",
    )
    writeFileRecursive(
        path.join(templatesRoot, "design-philosophy", "SKILL.md"),
        "---\nname: design-philosophy\ndescription: Design principles\n---\n# v1\n",
    )
    writeFileRecursive(
        path.join(templatesRoot, "design-philosophy", "patterns.md"),
        "# Patterns v1\n",
    )
}

function createMockContext(extensionPath: string): vscode.ExtensionContext {
    const store = new Map<string, unknown>()
    const memento: vscode.Memento = {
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
    return {
        extensionPath,
        workspaceState: memento,
        subscriptions: [],
    } as unknown as vscode.ExtensionContext
}

describe("shouldAutoSyncWorkspace", () => {
    let tempDirs: string[] = []

    afterEach(() => {
        for (const dir of tempDirs) {
            fs.rmSync(dir, { recursive: true, force: true })
        }
        tempDirs = []
    })

    it("returns false when workspace has none of the trigger markers", () => {
        const dir = createTempDir("r3bl-trigger-none-")
        tempDirs.push(dir)
        expect(shouldAutoSyncWorkspace(dir)).toBe(false)
    })

    it.each([
        [
            "AGENTS.md",
            (dir: string) => writeFileRecursive(path.join(dir, "AGENTS.md"), "# Rules"),
        ],
        [".agents/", (dir: string) => fs.mkdirSync(path.join(dir, ".agents"))],
        ["task/", (dir: string) => fs.mkdirSync(path.join(dir, "task"))],
        [
            ".vscode/task-spaces.json",
            (dir: string) =>
                writeFileRecursive(path.join(dir, ".vscode", "task-spaces.json"), "{}"),
        ],
    ])("returns true when %s exists", (_label, setup) => {
        const dir = createTempDir("r3bl-trigger-")
        tempDirs.push(dir)
        setup(dir)
        expect(shouldAutoSyncWorkspace(dir)).toBe(true)
    })
})

describe("syncManagedSkillsToWorkspace", () => {
    let tempDirs: string[] = []

    afterEach(() => {
        for (const dir of tempDirs) {
            fs.rmSync(dir, { recursive: true, force: true })
        }
        tempDirs = []
    })

    it("installs multi-file skills, stays idempotent on second run, and preserves repo-local skills", async () => {
        const workspaceRoot = createTempDir("r3bl-ws-")
        const templatesRoot = createTempDir("r3bl-tpl-")
        tempDirs.push(workspaceRoot, templatesRoot)

        createSampleTemplates(templatesRoot)
        writeFileRecursive(
            path.join(workspaceRoot, ".agents", "skills", "release-crate", "SKILL.md"),
            "# Local ROC skill\n",
        )

        const first = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
            isPathDirty: async () => false,
        })

        expect(first.installed).toEqual(["design-philosophy", "r3bl-task"])
        expect(first.updated).toEqual([])
        expect(first.skippedDirty).toEqual([])
        expect(
            fs.readFileSync(
                path.join(
                    workspaceRoot,
                    ".agents",
                    "skills",
                    "design-philosophy",
                    "patterns.md",
                ),
                "utf8",
            ),
        ).toBe("# Patterns v1\n")
        expect(
            fs.readFileSync(
                path.join(
                    workspaceRoot,
                    ".agents",
                    "skills",
                    "release-crate",
                    "SKILL.md",
                ),
                "utf8",
            ),
        ).toBe("# Local ROC skill\n")

        let dirtyCheckCalls = 0
        const second = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
            isPathDirty: async () => {
                dirtyCheckCalls++
                return false
            },
        })

        expect(second.installed).toEqual([])
        expect(second.updated).toEqual([])
        expect(second.unchanged).toEqual(["design-philosophy", "r3bl-task"])
        expect(dirtyCheckCalls).toBe(0)
    })

    it("updates changed files and prunes stale files inside managed skill directories", async () => {
        const workspaceRoot = createTempDir("r3bl-ws-update-")
        const templatesRoot = createTempDir("r3bl-tpl-update-")
        tempDirs.push(workspaceRoot, templatesRoot)

        createSampleTemplates(templatesRoot)
        await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
            isPathDirty: async () => false,
        })

        // Add a stale file inside a managed skill and bump template content
        const staleFile = path.join(
            workspaceRoot,
            ".agents",
            "skills",
            "design-philosophy",
            "nested",
            "obsolete.md",
        )
        writeFileRecursive(staleFile, "stale")
        writeFileRecursive(
            path.join(templatesRoot, "design-philosophy", "patterns.md"),
            "# Patterns v2\n",
        )

        const result = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
            isPathDirty: async () => false,
        })

        expect(result.updated).toEqual(["design-philosophy"])
        expect(result.unchanged).toEqual(["r3bl-task"])
        expect(fs.existsSync(staleFile)).toBe(false)
        expect(fs.existsSync(path.dirname(staleFile))).toBe(false)
        expect(
            fs.readFileSync(
                path.join(
                    workspaceRoot,
                    ".agents",
                    "skills",
                    "design-philosophy",
                    "patterns.md",
                ),
                "utf8",
            ),
        ).toBe("# Patterns v2\n")
    })

    it("skips overwriting a managed skill that has uncommitted git edits", async () => {
        const workspaceRoot = createTempDir("r3bl-ws-git-")
        const templatesRoot = createTempDir("r3bl-tpl-git-")
        tempDirs.push(workspaceRoot, templatesRoot)

        execFileSync("git", ["init"], { cwd: workspaceRoot, stdio: "ignore" })
        execFileSync("git", ["config", "user.email", "test@example.com"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })
        execFileSync("git", ["config", "user.name", "Test User"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })

        createSampleTemplates(templatesRoot)
        await syncManagedSkillsToWorkspace({ workspaceRoot, templatesRoot })

        execFileSync("git", ["add", "."], { cwd: workspaceRoot, stdio: "ignore" })
        execFileSync("git", ["commit", "-m", "initial"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })

        // Locally edit r3bl-task without committing; update both templates
        const localR3blTask = path.join(
            workspaceRoot,
            ".agents",
            "skills",
            "r3bl-task",
            "SKILL.md",
        )
        fs.writeFileSync(localR3blTask, "# local uncommitted edit\n", "utf8")
        writeFileRecursive(
            path.join(templatesRoot, "r3bl-task", "SKILL.md"),
            "# v2 upstream\n",
        )
        writeFileRecursive(
            path.join(templatesRoot, "design-philosophy", "patterns.md"),
            "# Patterns v2\n",
        )

        expect(await isGitPathDirty(workspaceRoot, ".agents/skills/r3bl-task")).toBe(true)
        expect(
            await isGitPathDirty(workspaceRoot, ".agents/skills/design-philosophy"),
        ).toBe(false)

        const result = await syncManagedSkillsToWorkspace({
            workspaceRoot,
            templatesRoot,
        })

        expect(result.skippedDirty).toEqual(["r3bl-task"])
        expect(result.updated).toEqual(["design-philosophy"])
        expect(fs.readFileSync(localR3blTask, "utf8")).toBe("# local uncommitted edit\n")
    })

    it("removes legacy .agent/commands/r3bl-task.md when clean and leaves it when dirty", async () => {
        const cleanWs = createTempDir("r3bl-legacy-clean-")
        const dirtyWs = createTempDir("r3bl-legacy-dirty-")
        const templatesRoot = createTempDir("r3bl-legacy-tpl-")
        tempDirs.push(cleanWs, dirtyWs, templatesRoot)

        createSampleTemplates(templatesRoot)

        writeFileRecursive(
            path.join(cleanWs, ".agent", "commands", "r3bl-task.md"),
            "# legacy",
        )
        const cleanResult = await syncManagedSkillsToWorkspace({
            workspaceRoot: cleanWs,
            templatesRoot,
            isPathDirty: async () => false,
        })
        expect(cleanResult.legacyCommandRemoved).toBe(true)
        expect(fs.existsSync(path.join(cleanWs, ".agent"))).toBe(false)

        writeFileRecursive(
            path.join(dirtyWs, ".agent", "commands", "r3bl-task.md"),
            "# dirty legacy",
        )
        const dirtyResult = await syncManagedSkillsToWorkspace({
            workspaceRoot: dirtyWs,
            templatesRoot,
            isPathDirty: async (rel) => rel === ".agent/commands/r3bl-task.md",
        })
        expect(dirtyResult.legacyCommandRemoved).toBe(false)
        expect(
            fs.existsSync(path.join(dirtyWs, ".agent", "commands", "r3bl-task.md")),
        ).toBe(true)
    })
})

describe("autoSyncCodingAgentSkills, task-creation sync, and manual sync", () => {
    const mockWorkspace = vscode.workspace as unknown as {
        workspaceFolders:
            | Array<{ uri: vscode.Uri; name: string; index: number }>
            | undefined
        getConfiguration: () => {
            get: <T>(key: string, defaultValue?: T) => T | undefined
        }
    }
    const originalGetConfig = mockWorkspace.getConfiguration
    let tempDirs: string[] = []

    afterEach(() => {
        mockWorkspace.workspaceFolders = undefined
        mockWorkspace.getConfiguration = originalGetConfig
        for (const dir of tempDirs) {
            fs.rmSync(dir, { recursive: true, force: true })
        }
        tempDirs = []
    })

    it("skips empty workspace on startup, syncs when AGENTS.md exists, and respects opt-out", async () => {
        const workspaceRoot = createTempDir("r3bl-auto-ws-")
        const extDir = createTempDir("r3bl-ext-")
        tempDirs.push(workspaceRoot, extDir)

        createSampleTemplates(path.join(extDir, "templates", "skills"))
        mockWorkspace.workspaceFolders = [
            { uri: vscode.Uri.file(workspaceRoot), name: "ws", index: 0 },
        ]
        const context = createMockContext(extDir)

        // 1. Empty folder: no trigger markers -> skipped
        expect(await autoSyncCodingAgentSkills(context)).toBeUndefined()
        expect(fs.existsSync(path.join(workspaceRoot, ".agents", "skills"))).toBe(false)

        // 2. Add AGENTS.md with opt-out disabled -> skipped
        writeFileRecursive(path.join(workspaceRoot, "AGENTS.md"), "# Agent Rules")
        mockWorkspace.getConfiguration = () => ({
            get: <T>(key: string, defaultValue?: T): T | undefined =>
                key === AUTO_SYNC_SETTING_KEY ? (false as unknown as T) : defaultValue,
        })
        expect(await autoSyncCodingAgentSkills(context)).toBeUndefined()
        expect(await syncCodingAgentSkillsOnTaskCreation(context)).toBeUndefined()
        expect(fs.existsSync(path.join(workspaceRoot, ".agents", "skills"))).toBe(false)

        // 3. Manual sync overrides opt-out
        expect(await syncCodingAgentSkillsManual(context)).toBe(true)
        expect(
            fs.existsSync(
                path.join(workspaceRoot, ".agents", "skills", "r3bl-task", "SKILL.md"),
            ),
        ).toBe(true)
    })

    it("syncs on task creation even when no pre-existing trigger marker exists", async () => {
        const workspaceRoot = createTempDir("r3bl-create-ws-")
        const extDir = createTempDir("r3bl-create-ext-")
        tempDirs.push(workspaceRoot, extDir)

        createSampleTemplates(path.join(extDir, "templates", "skills"))
        mockWorkspace.workspaceFolders = [
            { uri: vscode.Uri.file(workspaceRoot), name: "ws", index: 0 },
        ]
        const context = createMockContext(extDir)

        const res = await syncCodingAgentSkillsOnTaskCreation(context)
        expect(res?.installed).toEqual(["design-philosophy", "r3bl-task"])
    })

    it("prompts to overwrite dirty skills on manual sync and keeps auto-sync non-interactive", async () => {
        const workspaceRoot = createTempDir("r3bl-manual-dirty-")
        const extDir = createTempDir("r3bl-manual-ext-")
        tempDirs.push(workspaceRoot, extDir)

        const templatesRoot = path.join(extDir, "templates", "skills")
        createSampleTemplates(templatesRoot)

        execFileSync("git", ["init"], { cwd: workspaceRoot, stdio: "ignore" })
        execFileSync("git", ["config", "user.email", "test@example.com"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })
        execFileSync("git", ["config", "user.name", "Test User"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })

        await syncManagedSkillsToWorkspace({ workspaceRoot, templatesRoot })
        execFileSync("git", ["add", "."], { cwd: workspaceRoot, stdio: "ignore" })
        execFileSync("git", ["commit", "-m", "initial"], {
            cwd: workspaceRoot,
            stdio: "ignore",
        })

        // Dirty r3bl-task locally and bump both templates upstream
        const localR3blTask = path.join(
            workspaceRoot,
            ".agents",
            "skills",
            "r3bl-task",
            "SKILL.md",
        )
        fs.writeFileSync(localR3blTask, "# local uncommitted edit\n", "utf8")
        writeFileRecursive(
            path.join(templatesRoot, "r3bl-task", "SKILL.md"),
            "# v2 upstream\n",
        )
        writeFileRecursive(
            path.join(templatesRoot, "design-philosophy", "patterns.md"),
            "# Patterns v2\n",
        )

        mockWorkspace.workspaceFolders = [
            { uri: vscode.Uri.file(workspaceRoot), name: "ws", index: 0 },
        ]
        const context = createMockContext(extDir)

        const mockWindow = vscode.window as unknown as {
            showWarningMessage: (
                message: string,
                options?: unknown,
                ...items: string[]
            ) => Promise<string | undefined>
        }
        const origShowWarningMessage = mockWindow.showWarningMessage

        try {
            let warningCalls = 0
            mockWindow.showWarningMessage = async () => {
                warningCalls++
                return undefined
            }

            // 1. Auto-sync never pops up a confirmation dialog
            const autoRes = await autoSyncCodingAgentSkills(context)
            expect(autoRes?.skippedDirty).toEqual(["r3bl-task"])
            expect(autoRes?.updated).toEqual(["design-philosophy"])
            expect(warningCalls).toBe(0)
            expect(fs.readFileSync(localR3blTask, "utf8")).toBe(
                "# local uncommitted edit\n",
            )

            // 2. Manual sync prompts; cancelling preserves local dirty file
            let promptedMessage = ""
            mockWindow.showWarningMessage = async (message: string) => {
                warningCalls++
                promptedMessage = message
                return undefined
            }
            expect(await syncCodingAgentSkillsManual(context)).toBe(true)
            expect(warningCalls).toBe(1)
            expect(promptedMessage).toContain("r3bl-task")
            expect(fs.readFileSync(localR3blTask, "utf8")).toBe(
                "# local uncommitted edit\n",
            )

            // 3. Manual sync prompts; choosing "Overwrite" replaces dirty skill
            mockWindow.showWarningMessage = async () => {
                warningCalls++
                return "Overwrite"
            }
            expect(await syncCodingAgentSkillsManual(context)).toBe(true)
            expect(warningCalls).toBe(2)
            expect(fs.readFileSync(localR3blTask, "utf8")).toBe("# v2 upstream\n")
        } finally {
            mockWindow.showWarningMessage = origShowWarningMessage
        }
    })
})

describe("task/ directory excluded files", () => {
    const mockWorkspace = vscode.workspace as unknown as {
        workspaceFolders:
            | Array<{ uri: vscode.Uri; name: string; index: number }>
            | undefined
    }
    const mockFiles = (vscode as unknown as { __mockFiles: Map<string, Uint8Array> })
        .__mockFiles

    beforeEach(() => {
        mockFiles.clear()
        mockWorkspace.workspaceFolders = [
            { uri: vscode.Uri.file("/repo"), name: "repo", index: 0 },
        ]
    })

    afterEach(() => {
        mockWorkspace.workspaceFolders = undefined
        mockFiles.clear()
    })

    it("excludes only AGENTS.md and README.md and blocks them in handleFileCreate", async () => {
        expect(EXCLUDED_TASK_DIR_FILES).toEqual(["AGENTS.md", "README.md"])
        expect(isExcludedTaskDirFile("task/AGENTS.md")).toBe(true)
        expect(isExcludedTaskDirFile("task/README.md")).toBe(true)
        expect(isExcludedTaskDirFile("task/task_feature.md")).toBe(false)

        const manager = new TaskSpaceManager(createMockContext("/ext"))
        await manager.handleFileCreate("task/AGENTS.md")
        await manager.handleFileCreate("task/README.md")
        expect(manager.getTaskSpaces()).toHaveLength(0)

        await manager.handleFileCreate("task/task_feature.md")
        expect(manager.getTaskSpaces()).toHaveLength(1)
        expect(manager.getTaskSpaces()[0].taskFile).toBe("task/task_feature.md")
        expect(getTaskFileName(manager.getTaskSpaces()[0].taskFile)).toBe(
            "task_feature.md",
        )
    })

    it("uses exact filename as-is in getTaskFileName, normalizeTaskFileName, and handleFileCreate", async () => {
        expect(getTaskFileName("task/task_release_0_8_0_plan.md")).toBe(
            "task_release_0_8_0_plan.md",
        )
        expect(getTaskFileName("task/fix-isatty-logic.md")).toBe("fix-isatty-logic.md")
        expect(getTaskFileName("task/prd_auth_v2.md")).toBe("prd_auth_v2.md")

        expect(normalizeTaskFileName("task_release_0_8_0_plan")).toBe(
            "task_release_0_8_0_plan.md",
        )
        expect(normalizeTaskFileName("task_release_0_8_0_plan.md")).toBe(
            "task_release_0_8_0_plan.md",
        )
        expect(normalizeTaskFileName("fix-isatty-logic")).toBe("fix-isatty-logic.md")
        expect(normalizeTaskFileName("release 0.8.0 plan")).toBe("release_0.8.0_plan.md")
        expect(normalizeTaskFileName("   ")).toBe("")
        expect(normalizeTaskFileName("..")).toBe("")

        const manager = new TaskSpaceManager(createMockContext("/ext"))
        await manager.handleFileCreate("task/task_release_0_8_0_plan.md")
        await manager.handleFileCreate("task/release_0_8_0_plan.md")
        await manager.handleFileCreate("task/fix-isatty-logic.md")

        const spaces = manager.getTaskSpaces()
        expect(spaces.map((s) => getTaskFileName(s.taskFile))).toEqual([
            "task_release_0_8_0_plan.md",
            "release_0_8_0_plan.md",
            "fix-isatty-logic.md",
        ])
        expect("name" in spaces[0]).toBe(false)
    })
})

describe("bundled templates/skills/*/SKILL.md YAML frontmatter", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const yaml = require("js-yaml") as { load: (input: string) => unknown }

    it("parses every bundled SKILL.md frontmatter cleanly with matching name and non-empty description", () => {
        const templatesRoot = path.resolve(__dirname, "..", "..", "templates", "skills")
        const skillDirs = fs
            .readdirSync(templatesRoot, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort()

        expect(skillDirs).toEqual(["audit-task", "fix-issue", "r3bl-task"])

        for (const skillDir of skillDirs) {
            const skillPath = path.join(templatesRoot, skillDir, "SKILL.md")
            expect(fs.existsSync(skillPath)).toBe(true)

            const raw = fs.readFileSync(skillPath, "utf8")
            const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
            expect(match).not.toBeNull()

            let parsed: Record<string, unknown>
            try {
                parsed = yaml.load(match![1]) as Record<string, unknown>
            } catch (err) {
                throw new Error(
                    `Invalid YAML frontmatter in ${skillDir}/SKILL.md: ${err}`,
                )
            }

            expect(parsed).toBeDefined()
            expect(parsed.name).toBe(skillDir)
            expect(typeof parsed.description).toBe("string")
            expect((parsed.description as string).trim().length).toBeGreaterThan(0)
        }
    })

    it("includes the R3BL-MANAGED-SKILL provenance comment in every bundled markdown file", () => {
        const expectedMarker =
            "<!-- R3BL-MANAGED-SKILL: Canonical source in r3bl-vscode-extensions -->"
        const templatesRoot = path.resolve(__dirname, "..", "..", "templates", "skills")

        const walkMarkdownFiles = (dir: string): string[] => {
            const results: string[] = []
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const fullPath = path.join(dir, entry.name)
                if (entry.isDirectory()) {
                    results.push(...walkMarkdownFiles(fullPath))
                } else if (entry.isFile() && entry.name.endsWith(".md")) {
                    results.push(fullPath)
                }
            }
            return results
        }

        const mdFiles = walkMarkdownFiles(templatesRoot)
        expect(mdFiles).toHaveLength(3)

        for (const mdFile of mdFiles) {
            const raw = fs.readFileSync(mdFile, "utf8")
            expect(raw).toContain(expectedMarker)
        }
    })
})
