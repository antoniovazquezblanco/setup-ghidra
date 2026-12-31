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
  serve,
  skipDownloadRetryDelays,
  type TestServer,
} from "./test_helpers.js";

/**
 * What the installer does when the host fails is what @actions/tool-cache
 * does, so this documents that behaviour: the installer adds no retries of its
 * own. A change in the download tool shows up here.
 */
describe("Download failures", () => {
  let runnerDir = "";
  let server: TestServer;
  let restoreDelays: () => void;

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    restoreDelays = skipDownloadRetryDelays();
    server = await serve({ "/busy.zip": 503 });
  });

  beforeEach(() => {
    fs.rmSync(runnerDir, { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
    server.requests.length = 0;
  });

  afterAll(async () => {
    restoreDelays();
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  it("Gives up on a host that keeps failing after three attempts", async () => {
    await expect(
      installer.installFromUrl(`${server.base}/busy.zip`, "skip"),
    ).rejects.toThrow("503");
    expect(server.requests).toHaveLength(3);
  });

  it("Does not retry a file that is not there", async () => {
    await expect(
      installer.installFromUrl(`${server.base}/missing.zip`, "skip"),
    ).rejects.toThrow("404");
    expect(server.requests).toHaveLength(1);
  });
});
