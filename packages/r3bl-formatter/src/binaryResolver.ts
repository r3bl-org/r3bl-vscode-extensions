// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as fsSync from "fs"
import * as os from "os"
import * as path from "path"

export type BinarySource = "setting" | "path" | "local-bin" | "global-storage"

export interface ResolvedBinary {
    binaryPath: string
    source: BinarySource
}

export interface BinaryResolutionOptions {
    configuredPath?: string
    globalStorageFsPath: string
    envPath?: string
    pathExt?: string
    homeDir?: string
    platform?: NodeJS.Platform
}

export interface BinaryResolutionResult {
    resolved?: ResolvedBinary
    searchedLocations: string[]
    configuredPathInvalid?: string
}

export function getOxfmtBinaryName(platform: NodeJS.Platform = process.platform): string {
    return platform === "win32" ? "oxfmt.exe" : "oxfmt"
}

export function getGlobalStorageBinaryPath(
    globalStorageFsPath: string,
    platform: NodeJS.Platform = process.platform,
): string {
    return path.join(globalStorageFsPath, "bin", getOxfmtBinaryName(platform))
}

export function expandHomeDir(inputPath: string, homeDir: string = os.homedir()): string {
    const trimmed = inputPath.trim()
    if (trimmed === "~") {
        return homeDir
    }
    if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
        return path.join(homeDir, trimmed.slice(2))
    }
    return trimmed
}

export async function isExecutableFile(
    filePath: string,
    platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
    try {
        const stat = await fs.stat(filePath)
        if (!stat.isFile()) {
            return false
        }
        const mode = platform === "win32" ? fsSync.constants.F_OK : fsSync.constants.X_OK
        await fs.access(filePath, mode)
        return true
    } catch {
        return false
    }
}

function getPathCandidates(
    dir: string,
    platform: NodeJS.Platform,
    pathExt?: string,
): string[] {
    if (platform !== "win32") {
        return [path.join(dir, "oxfmt")]
    }
    const rawExts = (pathExt || ".EXE;.CMD;.BAT")
        .split(";")
        .map((ext) => ext.trim().toLowerCase())
        .filter((ext) => ext.length > 0)
    const exts = rawExts.includes(".exe") ? rawExts : [".exe", ...rawExts]
    return exts.map((ext) => path.join(dir, `oxfmt${ext}`))
}

/**
 * Resolves the standalone `oxfmt` binary following the Principle of Least Privilege:
 * 1. Explicit `r3bl-formatter.oxfmtPath` setting (strict — does not silently fall back if invalid)
 * 2. `oxfmt` on `PATH`
 * 3. `~/.local/bin/oxfmt` (Unix fallback for GUI-launched editors that drop user shell PATH)
 * 4. Extension-managed `context.globalStorageUri/bin/oxfmt`
 */
export async function resolveOxfmtBinary(
    options: BinaryResolutionOptions,
): Promise<BinaryResolutionResult> {
    const platform = options.platform ?? process.platform
    const homeDir = options.homeDir ?? os.homedir()
    const envPath = options.envPath ?? process.env.PATH ?? ""
    const pathExt = options.pathExt ?? process.env.PATHEXT
    const searchedLocations: string[] = []

    // 1. Explicit setting override
    const configured = (options.configuredPath ?? "").trim()
    if (configured.length > 0) {
        const expanded = expandHomeDir(configured, homeDir)
        searchedLocations.push(`setting: ${expanded}`)
        if (await isExecutableFile(expanded, platform)) {
            return {
                resolved: { binaryPath: expanded, source: "setting" },
                searchedLocations,
            }
        }
        return {
            searchedLocations,
            configuredPathInvalid: expanded,
        }
    }

    // 2. System PATH
    const pathDelimiter = platform === "win32" ? ";" : ":"
    const pathDirs = envPath
        .split(pathDelimiter)
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0)

    const seenDirs = new Set<string>()
    for (const dir of pathDirs) {
        const normalized = path.resolve(dir)
        if (seenDirs.has(normalized)) {
            continue
        }
        seenDirs.add(normalized)
        for (const candidate of getPathCandidates(normalized, platform, pathExt)) {
            searchedLocations.push(`PATH: ${candidate}`)
            if (await isExecutableFile(candidate, platform)) {
                return {
                    resolved: { binaryPath: candidate, source: "path" },
                    searchedLocations,
                }
            }
        }
    }

    // 3. ~/.local/bin/oxfmt (Unix fallback for GUI sessions)
    if (platform !== "win32") {
        const localBinPath = path.join(homeDir, ".local", "bin", "oxfmt")
        searchedLocations.push(`local-bin: ${localBinPath}`)
        if (await isExecutableFile(localBinPath, platform)) {
            return {
                resolved: { binaryPath: localBinPath, source: "local-bin" },
                searchedLocations,
            }
        }
    }

    // 4. Extension-managed globalStorageUri/bin/oxfmt
    const managedPath = getGlobalStorageBinaryPath(options.globalStorageFsPath, platform)
    searchedLocations.push(`global-storage: ${managedPath}`)
    if (await isExecutableFile(managedPath, platform)) {
        return {
            resolved: { binaryPath: managedPath, source: "global-storage" },
            searchedLocations,
        }
    }

    return { searchedLocations }
}
