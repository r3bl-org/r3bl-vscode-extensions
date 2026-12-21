// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import {
    expandHomeDir,
    getGlobalStorageBinaryPath,
    resolveOxfmtBinary,
} from "../binaryResolver"

async function createExecutable(filePath: string, executable = true): Promise<void> {
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, "#!/bin/sh\necho Version: 0.83.0\n", "utf8")
    await fs.chmod(filePath, executable ? 0o755 : 0o644)
}

describe("binaryResolver", () => {
    let tmpDir: string

    beforeEach(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-bin-test-"))
    })

    afterEach(async () => {
        await fs.rm(tmpDir, { recursive: true, force: true })
    })

    it("expands leading ~ and ~/ paths", () => {
        expect(expandHomeDir("~", "/home/alice")).toBe("/home/alice")
        expect(expandHomeDir("~/.local/bin/oxfmt", "/home/alice")).toBe(
            path.join("/home/alice", ".local", "bin", "oxfmt"),
        )
        expect(expandHomeDir("/usr/bin/oxfmt", "/home/alice")).toBe("/usr/bin/oxfmt")
    })

    it("prefers explicit setting over PATH, ~/.local/bin, and globalStorage", async () => {
        const homeDir = path.join(tmpDir, "home")
        const pathDir = path.join(tmpDir, "path-bin")
        const storageDir = path.join(tmpDir, "storage")
        const customBin = path.join(tmpDir, "custom", "oxfmt")

        await createExecutable(customBin)
        await createExecutable(path.join(pathDir, "oxfmt"))
        await createExecutable(path.join(homeDir, ".local", "bin", "oxfmt"))
        await createExecutable(getGlobalStorageBinaryPath(storageDir, "linux"))

        const res = await resolveOxfmtBinary({
            configuredPath: customBin,
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir,
            platform: "linux",
        })

        expect(res.resolved).toEqual({ binaryPath: customBin, source: "setting" })
        expect(res.configuredPathInvalid).toBeUndefined()
    })

    it("does not silently fall back when explicit setting path is invalid", async () => {
        const pathDir = path.join(tmpDir, "path-bin")
        const storageDir = path.join(tmpDir, "storage")
        await createExecutable(path.join(pathDir, "oxfmt"))

        const missing = path.join(tmpDir, "does-not-exist")
        const res = await resolveOxfmtBinary({
            configuredPath: missing,
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir: tmpDir,
            platform: "linux",
        })

        expect(res.resolved).toBeUndefined()
        expect(res.configuredPathInvalid).toBe(missing)
    })

    it("resolves in least-privilege order: PATH -> ~/.local/bin -> globalStorage", async () => {
        const homeDir = path.join(tmpDir, "home")
        const pathDir = path.join(tmpDir, "path-bin")
        const storageDir = path.join(tmpDir, "storage")

        const storageBin = getGlobalStorageBinaryPath(storageDir, "linux")
        await createExecutable(storageBin)

        // Only globalStorage exists
        let res = await resolveOxfmtBinary({
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir,
            platform: "linux",
        })
        expect(res.resolved).toEqual({
            binaryPath: storageBin,
            source: "global-storage",
        })

        // Add ~/.local/bin/oxfmt -> takes precedence over globalStorage
        const localBin = path.join(homeDir, ".local", "bin", "oxfmt")
        await createExecutable(localBin)
        res = await resolveOxfmtBinary({
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir,
            platform: "linux",
        })
        expect(res.resolved).toEqual({ binaryPath: localBin, source: "local-bin" })

        // Add PATH oxfmt -> takes precedence over ~/.local/bin/oxfmt
        const pathBin = path.join(pathDir, "oxfmt")
        await createExecutable(pathBin)
        res = await resolveOxfmtBinary({
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir,
            platform: "linux",
        })
        expect(res.resolved).toEqual({ binaryPath: pathBin, source: "path" })
    })

    it("skips non-executable files on Unix", async () => {
        const pathDir = path.join(tmpDir, "path-bin")
        const storageDir = path.join(tmpDir, "storage")
        await createExecutable(path.join(pathDir, "oxfmt"), false)

        const res = await resolveOxfmtBinary({
            globalStorageFsPath: storageDir,
            envPath: pathDir,
            homeDir: tmpDir,
            platform: "linux",
        })

        expect(res.resolved).toBeUndefined()
    })

    it("resolves oxfmt.exe in globalStorage on Windows", async () => {
        const storageDir = path.join(tmpDir, "storage")
        const winBin = getGlobalStorageBinaryPath(storageDir, "win32")
        await createExecutable(winBin)

        const res = await resolveOxfmtBinary({
            globalStorageFsPath: storageDir,
            envPath: "",
            homeDir: tmpDir,
            platform: "win32",
        })

        expect(res.resolved).toEqual({
            binaryPath: winBin,
            source: "global-storage",
        })
    })
})
