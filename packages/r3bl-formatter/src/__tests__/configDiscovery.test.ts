// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import { discoverConfig, isStaticConfigPath } from "../configDiscovery"

describe("configDiscovery", () => {
    let tmpDir: string
    let homeDir: string

    beforeEach(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-cfg-test-"))
        homeDir = path.join(tmpDir, "home")
        await fs.mkdir(homeDir, { recursive: true })
    })

    afterEach(async () => {
        await fs.rm(tmpDir, { recursive: true, force: true })
    })

    it("prioritizes .oxfmtrc.json > .oxfmtrc.jsonc > .prettierrc > .prettierrc.json in same dir", async () => {
        const repoDir = path.join(homeDir, "repo")
        await fs.mkdir(repoDir, { recursive: true })

        await fs.writeFile(path.join(repoDir, ".prettierrc.json"), "{}")
        let res = await discoverConfig({ startDir: repoDir, homeDir })
        expect(res.config?.configPath).toBe(path.join(repoDir, ".prettierrc.json"))

        await fs.writeFile(path.join(repoDir, ".prettierrc"), "{}")
        res = await discoverConfig({ startDir: repoDir, homeDir })
        expect(res.config?.configPath).toBe(path.join(repoDir, ".prettierrc"))

        await fs.writeFile(path.join(repoDir, ".oxfmtrc.jsonc"), "{}")
        res = await discoverConfig({ startDir: repoDir, homeDir })
        expect(res.config?.configPath).toBe(path.join(repoDir, ".oxfmtrc.jsonc"))

        await fs.writeFile(path.join(repoDir, ".oxfmtrc.json"), "{}")
        res = await discoverConfig({ startDir: repoDir, homeDir })
        expect(res.config?.configPath).toBe(path.join(repoDir, ".oxfmtrc.json"))
    })

    it("walks upward to find repo .prettierrc and stops at $HOME (inclusive)", async () => {
        const nestedDir = path.join(homeDir, "repos", "app", "src", "nested")
        await fs.mkdir(nestedDir, { recursive: true })
        // Put a config ABOVE homeDir — should never be picked up
        await fs.writeFile(path.join(tmpDir, ".prettierrc"), '{"semi":true}')

        let res = await discoverConfig({ startDir: nestedDir, homeDir })
        expect(res.config).toBeUndefined()

        // Put a config in $HOME — must be discovered
        const homeConfig = path.join(homeDir, ".prettierrc")
        await fs.writeFile(homeConfig, '{"semi":false}')
        res = await discoverConfig({ startDir: nestedDir, homeDir })
        expect(res.config).toEqual({ configPath: homeConfig, source: "home" })

        // Put a closer config in repo root — wins over $HOME
        const repoConfig = path.join(homeDir, "repos", "app", ".prettierrc")
        await fs.writeFile(repoConfig, '{"tabWidth":4}')
        res = await discoverConfig({ startDir: nestedDir, homeDir })
        expect(res.config).toEqual({ configPath: repoConfig, source: "discovered" })
    })

    it("falls back to $HOME/.prettierrc when file lives outside $HOME (e.g. /tmp)", async () => {
        const outsideDir = path.join(tmpDir, "outside", "scratch")
        await fs.mkdir(outsideDir, { recursive: true })
        const homeConfig = path.join(homeDir, ".prettierrc")
        await fs.writeFile(homeConfig, '{"semi":false}')

        const res = await discoverConfig({ startDir: outsideDir, homeDir })
        expect(res.config).toEqual({ configPath: homeConfig, source: "home" })
    })

    it("never discovers executable JS/TS config files", async () => {
        const repoDir = path.join(homeDir, "js-cfg-repo")
        await fs.mkdir(repoDir, { recursive: true })
        await fs.writeFile(path.join(repoDir, ".prettierrc.js"), "module.exports = {}")
        await fs.writeFile(path.join(repoDir, ".prettierrc.cjs"), "module.exports = {}")
        await fs.writeFile(path.join(repoDir, ".prettierrc.mjs"), "export default {}")
        await fs.writeFile(path.join(repoDir, "oxfmt.config.ts"), "export default {}")

        const res = await discoverConfig({ startDir: repoDir, homeDir })
        expect(res.config).toBeUndefined()
    })

    it("uses static fallback setting when nothing found, and rejects JS/TS fallback", async () => {
        const repoDir = path.join(homeDir, "empty-repo")
        await fs.mkdir(repoDir, { recursive: true })

        const jsFallback = path.join(homeDir, "evil.config.js")
        await fs.writeFile(jsFallback, "module.exports = {}")
        let res = await discoverConfig({
            startDir: repoDir,
            homeDir,
            fallbackConfigPath: jsFallback,
        })
        expect(res.config).toBeUndefined()
        expect(res.rejectedFallbackReason).toMatch(/Refused executable JS\/TS config/)
        expect(isStaticConfigPath(jsFallback)).toBe(false)

        const staticFallback = path.join(homeDir, "shared-prettier.json")
        await fs.writeFile(staticFallback, '{"tabWidth":4}')
        res = await discoverConfig({
            startDir: repoDir,
            homeDir,
            fallbackConfigPath: "~/shared-prettier.json",
        })
        expect(res.config).toEqual({
            configPath: staticFallback,
            source: "fallback-setting",
        })
    })
})
