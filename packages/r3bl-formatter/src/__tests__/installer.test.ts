// Copyright (c) 2026 R3BL LLC. Licensed under MIT License.

import { execFileSync } from "child_process"
import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import { getGlobalStorageBinaryPath } from "../binaryResolver"
import {
    assertTrustedDownloadUrl,
    computeSha256Hex,
    FetchLike,
    FetchResponseLike,
    getCandidateAssetNames,
    GitHubRelease,
    installOxfmtBinary,
    parseSha256Digest,
    selectReleaseAsset,
    verifySha256,
} from "../installer"

function makeJsonResponse(data: unknown, status = 200): FetchResponseLike {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: status === 200 ? "OK" : "Error",
        headers: { get: () => null },
        json: async () => data,
        text: async () => JSON.stringify(data),
        arrayBuffer: async () => new ArrayBuffer(0),
    }
}

function makeBytesResponse(bytes: Buffer, status = 200): FetchResponseLike {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: "OK",
        headers: { get: () => null },
        json: async () => {
            throw new Error("not json")
        },
        text: async () => bytes.toString("utf8"),
        arrayBuffer: async () => Uint8Array.from(bytes).buffer,
    }
}

describe("installer (pure security & asset helpers)", () => {
    it("maps supported platforms/architectures to official release archives", () => {
        expect(getCandidateAssetNames("linux", "x64")[0]).toBe(
            "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
        )
        expect(getCandidateAssetNames("darwin", "arm64")[0]).toBe(
            "oxfmt-aarch64-apple-darwin.tar.gz",
        )
        expect(getCandidateAssetNames("win32", "x64")[0]).toBe(
            "oxfmt-x86_64-pc-windows-msvc.zip",
        )
        expect(getCandidateAssetNames("freebsd", "x64")).toEqual([])
    })

    it("enforces HTTPS and trusted GitHub hosts only", () => {
        expect(() =>
            assertTrustedDownloadUrl(
                "https://github.com/oxc-project/oxc/releases/download/oxfmt_v0.83.0/oxfmt-x86_64-unknown-linux-gnu.tar.gz",
            ),
        ).not.toThrow()
        expect(() =>
            assertTrustedDownloadUrl(
                "https://objects.githubusercontent.com/github-production-release-asset/123",
            ),
        ).not.toThrow()
        expect(() =>
            assertTrustedDownloadUrl("http://github.com/oxc-project/oxc"),
        ).toThrow(/non-HTTPS/)
        expect(() =>
            assertTrustedDownloadUrl("https://evil.example.com/oxfmt.tar.gz"),
        ).toThrow(/untrusted download host/)
    })

    it("parses and verifies SHA-256 digests in GitHub API and sha256sum formats", () => {
        const payload = Buffer.from("hello oxfmt")
        const hex = computeSha256Hex(payload)

        expect(parseSha256Digest(`sha256:${hex.toUpperCase()}`)).toBe(hex)
        expect(parseSha256Digest(hex)).toBe(hex)
        expect(
            parseSha256Digest(
                `0000000000000000000000000000000000000000000000000000000000000000  other.tar.gz\n${hex}  oxfmt-x86_64-unknown-linux-gnu.tar.gz\n`,
                "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
            ),
        ).toBe(hex)
        expect(verifySha256(payload, hex)).toBe(true)
        expect(verifySha256(Buffer.from("tampered"), hex)).toBe(false)
    })

    it("selects latest non-draft, non-prerelease release matching target arch", () => {
        const fakeHex = "a".repeat(64)
        const releases: GitHubRelease[] = [
            {
                tag_name: "oxfmt_v0.84.0-rc.1",
                prerelease: true,
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: "https://github.com/rc.tar.gz",
                        digest: `sha256:${fakeHex}`,
                    },
                ],
            },
            {
                tag_name: "oxlint_v1.0.0",
                assets: [
                    {
                        name: "oxlint-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: "https://github.com/oxlint.tar.gz",
                    },
                ],
            },
            {
                tag_name: "oxfmt_v0.83.0",
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: "https://github.com/oxfmt.tar.gz",
                        digest: `sha256:${fakeHex}`,
                    },
                ],
            },
        ]

        const selected = selectReleaseAsset(releases, "linux", "x64")
        expect(selected?.releaseTag).toBe("oxfmt_v0.83.0")
        expect(selected?.inlineSha256).toBe(fakeHex)
    })
})

describe("installOxfmtBinary (end-to-end with local tar.gz fixture)", () => {
    let tmpDir: string
    let storageDir: string
    let archiveBytes: Buffer
    let archiveSha256: string

    beforeEach(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "r3bl-formatter-inst-test-"))
        storageDir = path.join(tmpDir, "globalStorage")

        // Build a real .tar.gz containing a fake standalone oxfmt script
        const fixtureDir = path.join(tmpDir, "fixture")
        await fs.mkdir(fixtureDir, { recursive: true })
        const fakeBin = path.join(fixtureDir, "oxfmt-x86_64-unknown-linux-gnu")
        await fs.writeFile(fakeBin, "#!/bin/sh\necho 'Version: 0.83.0-test'\n", "utf8")
        await fs.chmod(fakeBin, 0o755)

        const archivePath = path.join(tmpDir, "oxfmt-x86_64-unknown-linux-gnu.tar.gz")
        execFileSync("tar", [
            "-czf",
            archivePath,
            "-C",
            fixtureDir,
            "oxfmt-x86_64-unknown-linux-gnu",
        ])
        archiveBytes = await fs.readFile(archivePath)
        archiveSha256 = computeSha256Hex(archiveBytes)
    })

    afterEach(async () => {
        await fs.rm(tmpDir, { recursive: true, force: true })
    })

    it("downloads, verifies SHA-256, extracts, validates --version, and installs strictly into globalStorage/bin", async () => {
        const downloadUrl =
            "https://github.com/oxc-project/oxc/releases/download/oxfmt_v0.83.0/oxfmt-x86_64-unknown-linux-gnu.tar.gz"
        const releases: GitHubRelease[] = [
            {
                tag_name: "oxfmt_v0.83.0",
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: downloadUrl,
                        digest: `sha256:${archiveSha256}`,
                    },
                ],
            },
        ]

        const fetchImpl: FetchLike = async (url) => {
            if (url.includes("/releases?")) {
                return makeJsonResponse(releases)
            }
            if (url === downloadUrl) {
                return makeBytesResponse(archiveBytes)
            }
            throw new Error(`Unexpected fetch URL: ${url}`)
        }

        const result = await installOxfmtBinary({
            globalStorageFsPath: storageDir,
            platform: "linux",
            arch: "x64",
            fetchImpl,
        })

        const expectedPath = getGlobalStorageBinaryPath(storageDir, "linux")
        expect(result.binaryPath).toBe(expectedPath)
        expect(result.version).toBe("Version: 0.83.0-test")
        expect(result.releaseTag).toBe("oxfmt_v0.83.0")
        expect(result.sha256).toBe(archiveSha256)

        const stat = await fs.stat(expectedPath)
        expect(stat.isFile()).toBe(true)
        expect(stat.mode & 0o111).not.toBe(0)
    })

    it("fails closed on SHA-256 mismatch and writes nothing into globalStorage", async () => {
        const downloadUrl =
            "https://github.com/oxc-project/oxc/releases/download/oxfmt_v0.83.0/oxfmt-x86_64-unknown-linux-gnu.tar.gz"
        const releases: GitHubRelease[] = [
            {
                tag_name: "oxfmt_v0.83.0",
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: downloadUrl,
                        digest: `sha256:${"0".repeat(64)}`,
                    },
                ],
            },
        ]

        const fetchImpl: FetchLike = async (url) =>
            url.includes("/releases?")
                ? makeJsonResponse(releases)
                : makeBytesResponse(archiveBytes)

        await expect(
            installOxfmtBinary({
                globalStorageFsPath: storageDir,
                platform: "linux",
                arch: "x64",
                fetchImpl,
            }),
        ).rejects.toThrow(/SHA-256 verification failed/)

        await expect(
            fs.access(getGlobalStorageBinaryPath(storageDir, "linux")),
        ).rejects.toThrow()
    })

    it("fails closed when release provides no SHA-256 digest", async () => {
        const releases: GitHubRelease[] = [
            {
                tag_name: "oxfmt_v0.83.0",
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: "https://github.com/oxfmt.tar.gz",
                    },
                ],
            },
        ]

        const fetchImpl: FetchLike = async () => makeJsonResponse(releases)

        await expect(
            installOxfmtBinary({
                globalStorageFsPath: storageDir,
                platform: "linux",
                arch: "x64",
                fetchImpl,
            }),
        ).rejects.toThrow(/no SHA-256 digest available/)
    })

    it("blocks redirect to untrusted host", async () => {
        const downloadUrl =
            "https://github.com/oxc-project/oxc/releases/download/oxfmt_v0.83.0/oxfmt-x86_64-unknown-linux-gnu.tar.gz"
        const releases: GitHubRelease[] = [
            {
                tag_name: "oxfmt_v0.83.0",
                assets: [
                    {
                        name: "oxfmt-x86_64-unknown-linux-gnu.tar.gz",
                        browser_download_url: downloadUrl,
                        digest: `sha256:${archiveSha256}`,
                    },
                ],
            },
        ]

        const fetchImpl: FetchLike = async (url) => {
            if (url.includes("/releases?")) {
                return makeJsonResponse(releases)
            }
            return {
                ok: false,
                status: 302,
                statusText: "Found",
                headers: {
                    get: (name) =>
                        name.toLowerCase() === "location"
                            ? "https://evil.example.com/payload.tar.gz"
                            : null,
                },
                json: async () => null,
                text: async () => "",
                arrayBuffer: async () => new ArrayBuffer(0),
            }
        }

        await expect(
            installOxfmtBinary({
                globalStorageFsPath: storageDir,
                platform: "linux",
                arch: "x64",
                fetchImpl,
            }),
        ).rejects.toThrow(/untrusted download host/)
    })
})
