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

describe("Cache hits", () => {
  const archive = createZip(ghidraDistribution("ghidra_99.0_PUBLIC"));
  const sum = sha256(archive);
  let runnerDir = "";
  let server: TestServer;
  let url = "";

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve({ "/ghidra.zip": archive });
    url = `${server.base}/ghidra.zip`;
  });

  beforeEach(() => {
    fs.rmSync(runnerDir, { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
    server.requests.length = 0;
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  it("Finds nothing in an empty cache", () => {
    expect(installer.isCached(url, sum)).toBe(false);
  });

  it("Finds what was installed and does not download it again", async () => {
    await installer.installFromUrl(url, sum);
    expect(installer.isCached(url, sum)).toBe(true);

    await installer.installFromUrl(url, sum);
    expect(server.requests).toHaveLength(1);
  });

  it("Does not take a download for another one", async () => {
    await installer.installFromUrl(url, sum);
    expect(installer.isCached(url + "?other", sum)).toBe(false);
    expect(installer.isCached(url, "skip")).toBe(false);
  });
});
