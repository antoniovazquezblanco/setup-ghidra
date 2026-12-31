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

describe("Disk used while installing", () => {
  const archive = createZip(ghidraDistribution("ghidra_99.0_PUBLIC"));
  let runnerDir = "";
  let server: TestServer;

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve({ "/ghidra.zip": archive });
  });

  beforeEach(() => {
    fs.rmSync(runnerDir, { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  function leftovers(): string[] {
    const temp = process.env["RUNNER_TEMP"]!;
    return fs.existsSync(temp) ? fs.readdirSync(temp) : [];
  }

  it("Leaves nothing but the cache entry after installing", async () => {
    const installDir = await installer.installFromUrl(
      `${server.base}/ghidra.zip`,
      sha256(archive),
    );
    expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
    expect(leftovers()).toEqual([]);
  });

  it("Leaves nothing behind when the download is refused", async () => {
    await expect(
      installer.installFromUrl(`${server.base}/ghidra.zip`, "a".repeat(64)),
    ).rejects.toThrow("SHA256 sum does not match");
    expect(leftovers()).toEqual([]);
  });
});
