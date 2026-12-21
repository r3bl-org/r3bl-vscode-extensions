// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import * as crypto from "crypto"
import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import { getGlobalStorageBinaryPath, getOxfmtBinaryName } from "./binaryResolver"
import { runExecFile } from "./oxfmtRunner"

export const OXC_RELEASES_API_URL =
    "https://api.github.com/repos/oxc-project/oxc/releases?per_page=30"
export const OXC_RELEASES_PAGE_URL = "https://github.com/oxc-project/oxc/releases"

const TRUSTED_DOWNLOAD_HOSTS = new Set([
    "api.github.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
])

const MAX_REDIRECTS = 5

export interface GitHubReleaseAsset {
    name: string
    browser_download_url: string
    digest?: string | null
}

export interface GitHubRelease {
    tag_name: string
    draft?: boolean
    prerelease?: boolean
    assets: GitHubReleaseAsset[]
}

export interface SelectedReleaseAsset {
    releaseTag: string
    asset: GitHubReleaseAsset
    inlineSha256?: string
    checksumAsset?: GitHubReleaseAsset
}

export interface InstallOxfmtResult {
    binaryPath: string
    version: string
    releaseTag: string
    sha256: string
}

export interface FetchResponseLike {
    ok: boolean
    status: number
    statusText: string
    headers: { get(name: string): string | null }
    json(): Promise<unknown>
    text(): Promise<string>
    arrayBuffer(): Promise<ArrayBuffer>
}

export type FetchLike = (
    url: string,
    init?: {
        headers?: Record<string, string>
        redirect?: "manual" | "follow"
        signal?: AbortSignal
    },
) => Promise<FetchResponseLike>

export interface InstallOxfmtOptions {
    globalStorageFsPath: string
    platform?: NodeJS.Platform
    arch?: string
    signal?: AbortSignal
    onProgress?: (message: string) => void
    fetchImpl?: FetchLike
}

/**
 * Returns ordered candidate GitHub Release asset filenames for the given OS and CPU arch.
 */
export function getCandidateAssetNames(
    platform: NodeJS.Platform,
    arch: string,
): string[] {
    if (platform === "linux" && arch === "x64") {
        return [
            "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
            "oxfmt-x86_64-unknown-linux-musl.tar.gz",
            "oxfmt-linux-x64-gnu.tar.gz",
            "oxfmt-linux-x64-musl.tar.gz",
        ]
    }
    if (platform === "linux" && arch === "arm64") {
        return [
            "oxfmt-aarch64-unknown-linux-gnu.tar.gz",
            "oxfmt-aarch64-unknown-linux-musl.tar.gz",
            "oxfmt-linux-arm64-gnu.tar.gz",
            "oxfmt-linux-arm64-musl.tar.gz",
        ]
    }
    if (platform === "darwin" && arch === "arm64") {
        return ["oxfmt-aarch64-apple-darwin.tar.gz", "oxfmt-darwin-arm64.tar.gz"]
    }
    if (platform === "darwin" && arch === "x64") {
        return ["oxfmt-x86_64-apple-darwin.tar.gz", "oxfmt-darwin-x64.tar.gz"]
    }
    if (platform === "win32" && arch === "x64") {
        return ["oxfmt-x86_64-pc-windows-msvc.zip", "oxfmt-win32-x64-msvc.zip"]
    }
    if (platform === "win32" && arch === "arm64") {
        return ["oxfmt-aarch64-pc-windows-msvc.zip", "oxfmt-win32-arm64-msvc.zip"]
    }
    return []
}

/**
 * Enforces HTTPS-only requests to official GitHub release hosts on every initial request
 * and redirect hop.
 */
export function assertTrustedDownloadUrl(rawUrl: string): URL {
    let parsed: URL
    try {
        parsed = new URL(rawUrl)
    } catch {
        throw new Error(`Invalid download URL: ${rawUrl}`)
    }
    if (parsed.protocol !== "https:") {
        throw new Error(`Refused non-HTTPS URL: ${rawUrl}`)
    }
    if (!TRUSTED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) {
        throw new Error(`Refused untrusted download host: ${parsed.hostname}`)
    }
    return parsed
}

/**
 * Parses a GitHub API `asset.digest` value (`"sha256:<64-hex>"`) or a `.sha256`/checksums
 * text file for `assetName`, returning a lowercase 64-character hex string or `undefined`.
 */
export function parseSha256Digest(
    input: string | null | undefined,
    assetName?: string,
): string | undefined {
    if (!input) {
        return undefined
    }
    const trimmed = input.trim()

    // GitHub API digest format: "sha256:<64-hex>"
    const prefixed = /^sha256:([a-fA-F0-9]{64})$/.exec(trimmed)
    if (prefixed) {
        return prefixed[1].toLowerCase()
    }

    // Plain single-hash file
    if (/^[a-fA-F0-9]{64}$/.test(trimmed)) {
        return trimmed.toLowerCase()
    }

    // Standard `sha256sum` lines: "<64-hex>  <filename>"
    const lines = trimmed.split(/\r?\n/)
    for (const line of lines) {
        const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line.trim())
        if (!match) {
            continue
        }
        const [, hex, filename] = match
        if (
            !assetName ||
            filename.trim() === assetName ||
            path.basename(filename.trim()) === assetName
        ) {
            return hex.toLowerCase()
        }
    }

    return undefined
}

export function computeSha256Hex(data: Uint8Array): string {
    return crypto.createHash("sha256").update(data).digest("hex")
}

export function verifySha256(data: Uint8Array, expectedHex: string): boolean {
    const normalizedExpected = expectedHex.trim().toLowerCase()
    if (!/^[a-f0-9]{64}$/.test(normalizedExpected)) {
        return false
    }
    const actualHex = computeSha256Hex(data)
    return crypto.timingSafeEqual(
        Buffer.from(actualHex, "hex"),
        Buffer.from(normalizedExpected, "hex"),
    )
}

/**
 * Selects the newest non-draft, non-prerelease Oxc release containing a standalone
 * `oxfmt` archive for the target platform and architecture.
 */
export function selectReleaseAsset(
    releases: ReadonlyArray<GitHubRelease>,
    platform: NodeJS.Platform,
    arch: string,
): SelectedReleaseAsset | undefined {
    const candidates = getCandidateAssetNames(platform, arch)
    if (candidates.length === 0) {
        return undefined
    }

    for (const release of releases) {
        if (release.draft || release.prerelease || !Array.isArray(release.assets)) {
            continue
        }
        const assetsByName = new Map(release.assets.map((a) => [a.name, a]))
        for (const candidateName of candidates) {
            const matched = assetsByName.get(candidateName)
            if (!matched) {
                continue
            }
            const inlineSha256 = parseSha256Digest(matched.digest)
            const checksumAsset =
                assetsByName.get(`${candidateName}.sha256`) ??
                assetsByName.get(`${candidateName}.sha256sum`) ??
                assetsByName.get("SHA256SUMS") ??
                assetsByName.get("checksums.txt")
            return {
                releaseTag: release.tag_name,
                asset: matched,
                inlineSha256,
                checksumAsset,
            }
        }
    }

    return undefined
}

async function fetchTrusted(
    rawUrl: string,
    fetchImpl: FetchLike,
    headers: Record<string, string>,
    signal?: AbortSignal,
): Promise<FetchResponseLike> {
    let currentUrl = rawUrl
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        assertTrustedDownloadUrl(currentUrl)
        const response = await fetchImpl(currentUrl, {
            headers,
            redirect: "manual",
            signal,
        })
        if (
            response.status === 301 ||
            response.status === 302 ||
            response.status === 303 ||
            response.status === 307 ||
            response.status === 308
        ) {
            const location = response.headers.get("location")
            if (!location) {
                throw new Error(
                    `Redirect (${response.status}) missing Location header from ${currentUrl}`,
                )
            }
            currentUrl = new URL(location, currentUrl).toString()
            continue
        }
        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status} ${response.statusText} fetching ${currentUrl}`,
            )
        }
        return response
    }
    throw new Error(`Exceeded maximum redirects (${MAX_REDIRECTS}) fetching ${rawUrl}`)
}

const NON_BINARY_EXTENSIONS = new Set([
    ".txt",
    ".md",
    ".json",
    ".sha256",
    ".sig",
    ".gz",
    ".zip",
])

/**
 * Recursively locates the extracted `oxfmt` executable inside `extractDir`.
 */
export async function findExtractedBinary(
    extractDir: string,
    platform: NodeJS.Platform = process.platform,
): Promise<string | undefined> {
    const entries = await fs.readdir(extractDir, { withFileTypes: true })
    const exactName = getOxfmtBinaryName(platform).toLowerCase()

    // Prefer exact binary name at current level
    for (const entry of entries) {
        if (entry.isFile() && entry.name.toLowerCase() === exactName) {
            return path.join(extractDir, entry.name)
        }
    }

    // Next check target-prefixed binary name (e.g. `oxfmt-x86_64-unknown-linux-gnu`)
    for (const entry of entries) {
        if (!entry.isFile()) {
            continue
        }
        const lower = entry.name.toLowerCase()
        const ext = path.extname(lower)
        if (platform === "win32") {
            if (lower.startsWith("oxfmt") && lower.endsWith(".exe")) {
                return path.join(extractDir, entry.name)
            }
        } else if (
            (lower === "oxfmt" || lower.startsWith("oxfmt-")) &&
            !NON_BINARY_EXTENSIONS.has(ext)
        ) {
            return path.join(extractDir, entry.name)
        }
    }

    // Recurse into subdirectories
    for (const entry of entries) {
        if (entry.isDirectory()) {
            const nested = await findExtractedBinary(
                path.join(extractDir, entry.name),
                platform,
            )
            if (nested) {
                return nested
            }
        }
    }

    return undefined
}

async function extractArchive(
    archivePath: string,
    extractDir: string,
    platform: NodeJS.Platform,
): Promise<void> {
    const lower = archivePath.toLowerCase()
    if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
        const res = await runExecFile("tar", ["-xzf", archivePath, "-C", extractDir], {
            timeoutMs: 30000,
        })
        if (res.exitCode !== 0 || res.spawnError) {
            throw new Error(
                `Failed to extract tar.gz archive: ${res.spawnError?.message || res.stderr || `exit ${res.exitCode}`}`,
            )
        }
        return
    }

    if (lower.endsWith(".zip")) {
        // Modern Windows 10/11 and macOS ship bsdtar (`tar -xf` handles zip cleanly without shell)
        const tarRes = await runExecFile("tar", ["-xf", archivePath, "-C", extractDir], {
            timeoutMs: 30000,
        })
        if (tarRes.exitCode === 0 && !tarRes.spawnError) {
            return
        }
        if (platform !== "win32") {
            const unzipRes = await runExecFile(
                "unzip",
                ["-o", archivePath, "-d", extractDir],
                { timeoutMs: 30000 },
            )
            if (unzipRes.exitCode === 0 && !unzipRes.spawnError) {
                return
            }
            throw new Error(
                `Failed to extract zip archive: ${unzipRes.spawnError?.message || unzipRes.stderr || `exit ${unzipRes.exitCode}`}`,
            )
        }
        throw new Error(
            `Failed to extract zip archive via tar: ${tarRes.spawnError?.message || tarRes.stderr || `exit ${tarRes.exitCode}`}`,
        )
    }

    throw new Error(`Unsupported archive format: ${path.basename(archivePath)}`)
}

/**
 * Downloads, SHA-256 verifies, validates, and atomically installs the official standalone
 * `oxfmt` binary strictly inside VS Code's `context.globalStorageUri/bin/` directory
 * (Principle of Least Privilege: never modifies `~/.local/bin` or global `PATH`).
 */
export async function installOxfmtBinary(
    options: InstallOxfmtOptions,
): Promise<InstallOxfmtResult> {
    const platform = options.platform ?? process.platform
    const arch = options.arch ?? process.arch
    const fetchImpl: FetchLike =
        options.fetchImpl ??
        ((url, init) => fetch(url, init) as unknown as Promise<FetchResponseLike>)

    const candidates = getCandidateAssetNames(platform, arch)
    if (candidates.length === 0) {
        throw new Error(
            `Unsupported platform/architecture for standalone oxfmt: ${platform}/${arch}`,
        )
    }

    const baseHeaders = {
        "User-Agent": "r3bl-formatter-vscode",
        Accept: "application/vnd.github+json",
    }

    options.onProgress?.("Checking latest oxfmt release on GitHub...")
    const releasesResp = await fetchTrusted(
        OXC_RELEASES_API_URL,
        fetchImpl,
        baseHeaders,
        options.signal,
    )
    const releases = (await releasesResp.json()) as GitHubRelease[]
    if (!Array.isArray(releases)) {
        throw new Error("Unexpected response format from GitHub Releases API")
    }

    const selected = selectReleaseAsset(releases, platform, arch)
    if (!selected) {
        throw new Error(
            `No standalone oxfmt release archive found for ${platform}/${arch} in recent oxc-project/oxc releases.`,
        )
    }

    // Resolve expected SHA-256 digest (fail closed if unavailable)
    let expectedSha256 = selected.inlineSha256
    if (!expectedSha256 && selected.checksumAsset) {
        options.onProgress?.(`Fetching SHA-256 checksum for ${selected.asset.name}...`)
        const checksumResp = await fetchTrusted(
            selected.checksumAsset.browser_download_url,
            fetchImpl,
            { "User-Agent": "r3bl-formatter-vscode" },
            options.signal,
        )
        const checksumText = await checksumResp.text()
        expectedSha256 = parseSha256Digest(checksumText, selected.asset.name)
    }
    if (!expectedSha256) {
        throw new Error(
            `Refused to install ${selected.asset.name} (${selected.releaseTag}): no SHA-256 digest available for integrity verification.`,
        )
    }

    options.onProgress?.(`Downloading ${selected.asset.name} (${selected.releaseTag})...`)
    const archiveResp = await fetchTrusted(
        selected.asset.browser_download_url,
        fetchImpl,
        { "User-Agent": "r3bl-formatter-vscode" },
        options.signal,
    )
    const archiveBytes = new Uint8Array(await archiveResp.arrayBuffer())

    options.onProgress?.("Verifying SHA-256 integrity...")
    if (!verifySha256(archiveBytes, expectedSha256)) {
        const actual = computeSha256Hex(archiveBytes)
        throw new Error(
            `SHA-256 verification failed for ${selected.asset.name}: expected ${expectedSha256}, got ${actual}`,
        )
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-install-"))
    let stagedPath: string | undefined
    try {
        const archivePath = path.join(tmpDir, selected.asset.name)
        const extractDir = path.join(tmpDir, "extract")
        await fs.mkdir(extractDir, { recursive: true })
        await fs.writeFile(archivePath, archiveBytes)

        options.onProgress?.("Extracting oxfmt binary...")
        await extractArchive(archivePath, extractDir, platform)

        const extractedBin = await findExtractedBinary(extractDir, platform)
        if (!extractedBin) {
            throw new Error(
                `Could not locate oxfmt executable inside ${selected.asset.name}`,
            )
        }

        if (platform !== "win32") {
            await fs.chmod(extractedBin, 0o755)
        }

        options.onProgress?.("Validating downloaded oxfmt binary...")
        const versionCheck = await runExecFile(extractedBin, ["--version"], {
            timeoutMs: 10000,
        })
        if (versionCheck.exitCode !== 0 || versionCheck.spawnError) {
            throw new Error(
                `Downloaded oxfmt binary failed validation (--version): ${versionCheck.spawnError?.message || versionCheck.stderr || `exit ${versionCheck.exitCode}`}`,
            )
        }
        const version = versionCheck.stdout.trim() || selected.releaseTag

        // Atomic swap inside context.globalStorageUri/bin/ (same filesystem)
        const targetPath = getGlobalStorageBinaryPath(
            options.globalStorageFsPath,
            platform,
        )
        const binDir = path.dirname(targetPath)
        await fs.mkdir(binDir, { recursive: true })

        stagedPath = path.join(
            binDir,
            `${path.basename(targetPath)}.tmp-${crypto.randomBytes(6).toString("hex")}`,
        )
        await fs.copyFile(extractedBin, stagedPath)
        if (platform !== "win32") {
            await fs.chmod(stagedPath, 0o755)
        }
        await fs.rename(stagedPath, targetPath)
        stagedPath = undefined

        return {
            binaryPath: targetPath,
            version,
            releaseTag: selected.releaseTag,
            sha256: expectedSha256,
        }
    } finally {
        if (stagedPath) {
            await fs.rm(stagedPath, { force: true }).catch(() => undefined)
        }
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
    }
}
