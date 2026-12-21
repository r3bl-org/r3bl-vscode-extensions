// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as fsSync from "fs"
import * as os from "os"
import * as path from "path"
import { computeMinimalEdit, formatWithOxfmt, resolveTempBasename } from "../oxfmtRunner"

const LOCAL_OXFMT = path.join(os.homedir(), ".local", "bin", "oxfmt")
const HAS_LOCAL_OXFMT = fsSync.existsSync(LOCAL_OXFMT)

describe("oxfmtRunner (pure helpers)", () => {
    it("computeMinimalEdit returns null when unchanged", () => {
        expect(computeMinimalEdit("const x = 1\n", "const x = 1\n")).toBeNull()
    })

    it("computeMinimalEdit trims common prefix and suffix", () => {
        const original = "const a = 1\nconst b=2\nconst c = 3\n"
        const formatted = "const a = 1\nconst b = 2\nconst c = 3\n"
        const edit = computeMinimalEdit(original, formatted)
        expect(edit).not.toBeNull()
        const applied =
            original.slice(0, edit!.startOffset) +
            edit!.replacement +
            original.slice(edit!.endOffset)
        expect(applied).toBe(formatted)
        // Only the changed middle portion around `=`, not the entire document
        expect(edit!.startOffset).toBeGreaterThan(12)
        expect(edit!.endOffset).toBeLessThan(original.length - 10)
    })

    it("resolveTempBasename preserves known extensions and dotfiles, falls back for untitled", () => {
        expect(resolveTempBasename("typescript", "/repo/src/app.ts")).toBe("app.ts")
        expect(resolveTempBasename("json", "/repo/.prettierrc")).toBe(".prettierrc")
        expect(resolveTempBasename("markdown", undefined)).toBe("untitled.md")
        expect(resolveTempBasename("yaml", "/repo/Makefile.custom")).toBe("untitled.yaml")
    })
})

const describeWithOxfmt = HAS_LOCAL_OXFMT ? describe : describe.skip

describeWithOxfmt("oxfmtRunner (standalone oxfmt integration)", () => {
    let wsDir: string

    beforeEach(async () => {
        wsDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-run-test-"))
    })

    afterEach(async () => {
        await fs.rm(wsDir, { recursive: true, force: true })
    })

    it("formats dirty/in-memory TS buffer with .prettierrc and leaves zero workspace temp files", async () => {
        const prettierrc = path.join(wsDir, ".prettierrc")
        await fs.writeFile(prettierrc, JSON.stringify({ tabWidth: 4, semi: false }))
        const targetFile = path.join(wsDir, "sample.ts")
        await fs.writeFile(targetFile, "// stale on-disk content\n")

        const res = await formatWithOxfmt({
            binaryPath: LOCAL_OXFMT,
            text: "export function add(a:number,b:number){return a+b;}\n",
            languageId: "typescript",
            filePath: targetFile,
            workspaceRoot: wsDir,
            configPath: prettierrc,
            respectIgnoreFiles: true,
            timeoutMs: 10000,
        })

        expect(res.status).toBe("formatted")
        if (res.status === "formatted") {
            expect(res.formattedText).toBe(
                "export function add(a: number, b: number) {\n    return a + b\n}\n",
            )
        }

        // Workspace directory must remain untouched (no temp files written inside workspace)
        const entries = (await fs.readdir(wsDir)).sort()
        expect(entries).toEqual([".prettierrc", "sample.ts"])
        expect(await fs.readFile(targetFile, "utf8")).toBe("// stale on-disk content\n")
    })

    it("honors .prettierignore against real on-disk path", async () => {
        await fs.writeFile(path.join(wsDir, ".prettierignore"), "ignored.ts\n")
        const ignoredFile = path.join(wsDir, "ignored.ts")
        await fs.writeFile(ignoredFile, "const x=1;\n")

        const res = await formatWithOxfmt({
            binaryPath: LOCAL_OXFMT,
            text: "const x=1;\n",
            languageId: "typescript",
            filePath: ignoredFile,
            workspaceRoot: wsDir,
            respectIgnoreFiles: true,
            timeoutMs: 10000,
        })

        expect(res).toEqual({ status: "ignored" })
    })

    it("formats untitled buffers cleanly", async () => {
        const res = await formatWithOxfmt({
            binaryPath: LOCAL_OXFMT,
            text: '{"a":1,"b":[2,3]}',
            languageId: "json",
            filePath: undefined,
            respectIgnoreFiles: true,
            timeoutMs: 10000,
        })

        expect(res.status).toBe("formatted")
        if (res.status === "formatted") {
            expect(res.formattedText.trim()).toBe('{ "a": 1, "b": [2, 3] }')
        }
    })

    it("returns error cleanly on syntax error without throwing", async () => {
        const res = await formatWithOxfmt({
            binaryPath: LOCAL_OXFMT,
            text: "const broken = {{{;",
            languageId: "typescript",
            filePath: undefined,
            respectIgnoreFiles: true,
            timeoutMs: 10000,
        })

        expect(res.status).toBe("error")
    })

    it("returns cancelled immediately if CancellationToken is already cancelled", async () => {
        const res = await formatWithOxfmt({
            binaryPath: LOCAL_OXFMT,
            text: "const x=1\n",
            languageId: "typescript",
            respectIgnoreFiles: false,
            timeoutMs: 10000,
            token: {
                isCancellationRequested: true,
                onCancellationRequested: () => ({ dispose: () => undefined }),
            },
        })

        expect(res).toEqual({ status: "cancelled" })
    })
})
