// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import { expandHomeDir } from "./binaryResolver"

/**
 * Static JSON/JSONC config filenames checked in priority order in each directory.
 * JS/TS configs (.prettierrc.js/.cjs/.mjs, oxfmt.config.ts) are intentionally excluded
 * so formatting never executes arbitrary code from a workspace.
 */
export const STATIC_CONFIG_FILENAMES: ReadonlyArray<string> = [
    ".oxfmtrc.json",
    ".oxfmtrc.jsonc",
    ".prettierrc",
    ".prettierrc.json",
]

const DISALLOWED_EXECUTABLE_CONFIG_EXTENSIONS = new Set([
    ".js",
    ".cjs",
    ".mjs",
    ".ts",
    ".cts",
    ".mts",
])

export type ConfigSource = "discovered" | "home" | "fallback-setting"

export interface DiscoveredConfig {
    configPath: string
    source: ConfigSource
}

export interface ConfigDiscoveryOptions {
    /** Starting directory for upward search (typically dirname of document, or workspace root for untitled docs). */
    startDir?: string
    /** User home directory boundary (inclusive). Defaults to `os.homedir()`. */
    homeDir?: string
    /** Optional fallback config path from `r3bl-formatter.configPath`. */
    fallbackConfigPath?: string
}

export interface ConfigDiscoveryResult {
    config?: DiscoveredConfig
    rejectedFallbackReason?: string
}

async function isRegularFile(filePath: string): Promise<boolean> {
    try {
        const stat = await fs.stat(filePath)
        return stat.isFile()
    } catch {
        return false
    }
}

export function isStaticConfigPath(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase()
    return !DISALLOWED_EXECUTABLE_CONFIG_EXTENSIONS.has(ext)
}

async function findStaticConfigInDir(dir: string): Promise<string | undefined> {
    for (const filename of STATIC_CONFIG_FILENAMES) {
        const candidate = path.join(dir, filename)
        if (await isRegularFile(candidate)) {
            return candidate
        }
    }
    return undefined
}

/**
 * Discovers a static JSON/JSONC formatter config by walking upward from `startDir`
 * up to and including `$HOME` (with a `$HOME` fallback when `startDir` is outside `$HOME`,
 * such as `/tmp` or untitled buffers), finally falling back to `r3bl-formatter.configPath`.
 */
export async function discoverConfig(
    options: ConfigDiscoveryOptions,
): Promise<ConfigDiscoveryResult> {
    const resolvedHome = path.resolve(options.homeDir ?? os.homedir())
    let visitedHome = false

    if (options.startDir && options.startDir.trim().length > 0) {
        let cur = path.resolve(options.startDir)
        while (true) {
            const isHome = cur === resolvedHome
            if (isHome) {
                visitedHome = true
            }
            const found = await findStaticConfigInDir(cur)
            if (found) {
                return {
                    config: {
                        configPath: found,
                        source: isHome ? "home" : "discovered",
                    },
                }
            }
            if (isHome) {
                break
            }
            const parent = path.dirname(cur)
            if (parent === cur) {
                break
            }
            cur = parent
        }
    }

    // Files outside $HOME (or untitled buffers without a workspace folder) still check $HOME.
    if (!visitedHome) {
        const homeConfig = await findStaticConfigInDir(resolvedHome)
        if (homeConfig) {
            return {
                config: {
                    configPath: homeConfig,
                    source: "home",
                },
            }
        }
    }

    // Optional fallback setting (static JSON/JSONC only)
    const fallbackRaw = (options.fallbackConfigPath ?? "").trim()
    if (fallbackRaw.length > 0) {
        const expanded = expandHomeDir(fallbackRaw, resolvedHome)
        if (!isStaticConfigPath(expanded)) {
            return {
                rejectedFallbackReason: `Refused executable JS/TS config path '${expanded}'. Only static JSON/JSONC configs are allowed.`,
            }
        }
        if (await isRegularFile(expanded)) {
            return {
                config: {
                    configPath: expanded,
                    source: "fallback-setting",
                },
            }
        }
        return {
            rejectedFallbackReason: `Configured fallback config not found: '${expanded}'.`,
        }
    }

    return {}
}
