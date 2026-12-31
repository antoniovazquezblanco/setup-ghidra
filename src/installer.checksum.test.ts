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
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import * as installer from "./installer.js";
import {
  createZip,
  ghidraDistribution,
  serve,
  sha256,
  type TestServer,
} from "./test_helpers.js";

describe("Download verification", () => {
  const archive = createZip(ghidraDistribution("ghidra_99.0_PUBLIC"));
  const sum = sha256(archive);
  let runnerDir = "";
  let server: TestServer;

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve({ "/ghidra.zip": archive });
  });

  beforeEach(() => {
    // Every test starts with an empty tool cache, so it has to download...
    fs.rmSync(path.join(runnerDir, "tools"), { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  it("Accepts a lower case sum", async () => {
    const installDir = await installer.installFromUrl(
      `${server.base}/ghidra.zip`,
      sum,
    );
    expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
  });

  it("Accepts an upper case sum", async () => {
    const installDir = await installer.installFromUrl(
      `${server.base}/ghidra.zip`,
      sum.toUpperCase(),
    );
    expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
  });

  it("Rejects a sum that does not match", async () => {
    await expect(
      installer.installFromUrl(`${server.base}/ghidra.zip`, "a".repeat(64)),
    ).rejects.toThrow("SHA256 sum does not match");
  });

  it("Installs without verifying when told to skip the check", async () => {
    const installDir = await installer.installFromUrl(
      `${server.base}/ghidra.zip`,
      "skip",
    );
    expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
  });
});
