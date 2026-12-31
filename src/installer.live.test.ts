// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { fileURLToPath } from "url";
import * as path from "path";
import * as io from "@actions/io";
import * as tc from "@actions/tool-cache";
import * as github_helper from "./github_helper.js";
import * as installer from "./installer.js";
import * as fs from "fs";

/**
 * Installs the latest release of Ghidra from GitHub, which takes minutes and
 * needs the network. It is run apart from the other tests, with
 * "npm run test:live".
 */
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
