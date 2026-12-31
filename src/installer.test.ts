// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
} from "@jest/globals";
import { fileURLToPath } from "url";
import * as path from "path";
import * as io from "@actions/io";
import * as tc from "@actions/tool-cache";
import * as github_helper from "./github_helper.js";
import * as installer from "./installer.js";
import * as fs from "fs";

describe("Installer tests", () => {
  const sourceDir = path.dirname(fileURLToPath(import.meta.url));
  let url = "";
  let sha256sum = "";

  beforeAll(async () => {
    // Modify process environment to include the needed variables to run...
    process.env["RUNNER_TOOL_CACHE"] = path.join(sourceDir, "runner", "tools");
    process.env["RUNNER_TEMP"] = path.join(sourceDir, "runner", "temp");

    // Get a valid info for installation. Any available token is used to avoid
    // the rate limits that unauthenticated API usage is subject to...
    [url, sha256sum] = await github_helper.getReleaseInfo(
      "NationalSecurityAgency",
      "ghidra",
      "latest",
      process.env["GITHUB_TOKEN"],
    );
  }, 60 * 1000);

  afterAll(async () => {
    // After the tests, remove the runner directory
    await io.rmRF(path.join(sourceDir, "runner"));
  });

  it(
    "Installs Ghidra",
    async () => {
      let tool_path = await installer.installFromUrl(url, sha256sum);
      expect(fs.existsSync(path.join(tool_path, "ghidraRun"))).toBe(true);
      expect(installer.getInstalledVersion(tool_path)).toMatch(/^\d+(\.\d+)*$/);
      expect(installer.getRequiredJavaVersion(tool_path)).toMatch(/^\d+$/);

      // The installation has to be findable again, otherwise it would be
      // downloaded on every run...
      expect(tc.find("ghidra", installer.getCacheVersion(url, sha256sum))).toBe(
        tool_path,
      );
    },
    20 * 60 * 1000,
  );
});

describe("Tool cache tests", () => {
  const sourceDir = path.dirname(fileURLToPath(import.meta.url));
  const runnerDir = path.join(sourceDir, "runner_cache");
  // Nothing listens on this address, so any attempt to download from it fails.
  const url = "http://127.0.0.1:1/ghidra_1.0_PUBLIC_20250101.zip";
  const sha256sum = "a".repeat(64);
  let seeded = 0;

  beforeAll(() => {
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
    // Do not wait between the attempts that the download tool makes...
    (globalThis as any).TEST_DOWNLOAD_TOOL_RETRY_MIN_SECONDS = 0;
    (globalThis as any).TEST_DOWNLOAD_TOOL_RETRY_MAX_SECONDS = 0;
  });

  beforeEach(async () => {
    // Every test starts with an empty tool cache...
    await io.rmRF(process.env["RUNNER_TOOL_CACHE"]!);
  });

  afterAll(async () => {
    delete (globalThis as any).TEST_DOWNLOAD_TOOL_RETRY_MIN_SECONDS;
    delete (globalThis as any).TEST_DOWNLOAD_TOOL_RETRY_MAX_SECONDS;
    await io.rmRF(runnerDir);
  });

  /** Place a fake Ghidra distribution in the tool cache under a version. */
  async function seedCache(version: string): Promise<string> {
    const distDir = path.join(runnerDir, `seed${seeded++}`);
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, "ghidraRun"), "");
    return await tc.cacheDir(distDir, "ghidra", version);
  }

  it("Uses a cache version the tool cache is able to find", () => {
    const version = installer.getCacheVersion(url, sha256sum);
    expect(tc.isExplicitVersion(version)).toBe(true);
  });

  it("Derives the cache version from the url and the sum", () => {
    const version = installer.getCacheVersion(url, sha256sum);
    expect(installer.getCacheVersion(url, sha256sum)).toBe(version);
    expect(installer.getCacheVersion(url, sha256sum.toUpperCase())).toBe(
      version,
    );
    expect(installer.getCacheVersion(url + "2", sha256sum)).not.toBe(version);
    expect(installer.getCacheVersion(url, "b".repeat(64))).not.toBe(version);
    expect(installer.getCacheVersion(url, "skip")).not.toBe(version);
  });

  it("Returns a cached installation without downloading it again", async () => {
    const cached = await seedCache(installer.getCacheVersion(url, sha256sum));
    expect(await installer.installFromUrl(url, sha256sum)).toBe(cached);
  });

  it("Does not reuse an installation that was cached unverified", async () => {
    await seedCache(installer.getCacheVersion(url, "skip"));
    // The cached copy is not acceptable, so a download is attempted and fails...
    await expect(installer.installFromUrl(url, sha256sum)).rejects.toThrow();
  });
});

describe("Installed version tests", () => {
  const sourceDir = path.dirname(fileURLToPath(import.meta.url));
  const fixturesDir = path.join(sourceDir, "fixtures");

  function createInstallation(name: string, properties?: string): string {
    const installDir = path.join(fixturesDir, name);
    if (properties === undefined) {
      fs.mkdirSync(installDir, { recursive: true });
      return installDir;
    }
    const appDir = path.join(installDir, "Ghidra");
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, "application.properties"), properties);
    return installDir;
  }

  afterAll(async () => {
    // After the tests, remove the fixtures directory
    await io.rmRF(fixturesDir);
  });

  it("Reads the version out of application.properties", () => {
    const installDir = createInstallation(
      "release",
      "application.name=Ghidra\napplication.version=11.3.2\napplication.release.name=PUBLIC\n",
    );
    expect(installer.getInstalledVersion(installDir)).toBe("11.3.2");
  });

  it("Reads the version out of CRLF terminated files", () => {
    const installDir = createInstallation(
      "crlf",
      "application.name=Ghidra\r\napplication.version=12.1\r\n",
    );
    expect(installer.getInstalledVersion(installDir)).toBe("12.1");
  });

  it("Returns an empty version if application.properties is missing", () => {
    const installDir = createInstallation("missing_file");
    expect(installer.getInstalledVersion(installDir)).toBe("");
  });

  it("Returns an empty version if the version property is missing", () => {
    const installDir = createInstallation(
      "missing_property",
      "application.name=Ghidra\napplication.release.name=PUBLIC\n",
    );
    expect(installer.getInstalledVersion(installDir)).toBe("");
  });

  it("Reads the required Java version out of application.properties", () => {
    const installDir = createInstallation(
      "java_compiler",
      "application.version=12.2\napplication.java.min=21\napplication.java.max=\napplication.java.compiler=25\n",
    );
    expect(installer.getRequiredJavaVersion(installDir)).toBe("25");
  });

  it("Reads the required Java version out of CRLF terminated files", () => {
    const installDir = createInstallation(
      "java_crlf",
      "application.java.min=25\r\napplication.java.max=\r\napplication.java.compiler=25\r\n",
    );
    expect(installer.getRequiredJavaVersion(installDir)).toBe("25");
  });

  it("Falls back to the minimum Java version if the compiler one is missing", () => {
    const installDir = createInstallation(
      "java_missing_compiler",
      "application.version=12.2\napplication.java.min=21\napplication.java.max=\n",
    );
    expect(installer.getRequiredJavaVersion(installDir)).toBe("21");
  });

  it("Falls back to the minimum Java version if the compiler one is empty", () => {
    const installDir = createInstallation(
      "java_empty_compiler",
      "application.java.min=21\napplication.java.max=\napplication.java.compiler=\napplication.python.supported=3.13\n",
    );
    expect(installer.getRequiredJavaVersion(installDir)).toBe("21");
  });

  it("Returns an empty Java version if both Java properties are missing", () => {
    const installDir = createInstallation(
      "java_missing_properties",
      "application.name=Ghidra\napplication.version=12.2\n",
    );
    expect(installer.getRequiredJavaVersion(installDir)).toBe("");
  });

  it("Returns an empty Java version if application.properties is missing", () => {
    const installDir = createInstallation("java_missing_file");
    expect(installer.getRequiredJavaVersion(installDir)).toBe("");
  });
});
