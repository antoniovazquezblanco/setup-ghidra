// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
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

describe("Download of the distribution", () => {
  const archive = createZip(ghidraDistribution("ghidra_99.0_PUBLIC"));
  const sum = sha256(archive);
  let runnerDir = "";
  let server: TestServer;

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve({
      "/ghidra.zip": archive,
      // A download endpoint that does not say what it serves in its name...
      "/download/ghidra": archive,
    });
  });

  beforeEach(() => {
    fs.rmSync(path.join(runnerDir, "tools"), { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
    server.requests.length = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  async function expectInstallation(url: string) {
    const installDir = await installer.installFromUrl(url, sum);
    expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
  }

  it("Installs from a url ending in .zip", async () => {
    await expectInstallation(`${server.base}/ghidra.zip`);
  });

  it("Installs from a url without a file extension", async () => {
    await expectInstallation(`${server.base}/download/ghidra`);
  });

  it("Installs from a signed url", async () => {
    await expectInstallation(`${server.base}/ghidra.zip?sig=abc123`);
    expect(server.requests).toEqual(["/ghidra.zip?sig=abc123"]);
  });

  it("Installs from a signed url whose query string has dots", async () => {
    await expectInstallation(`${server.base}/ghidra.zip?token=abc.def.ghi`);
  });

  it("Does not print the credentials of the url", async () => {
    const secret = "SECRET0123456789";
    const printed: string[] = [];
    const masks: string[] = [];
    for (const method of ["info", "log", "warn", "error"] as const) {
      jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        printed.push(args.join(" "));
      });
    }
    jest.spyOn(process.stdout, "write").mockImplementation((chunk: any) => {
      const line = String(chunk).trimEnd();
      if (line.startsWith("::add-mask::")) {
        masks.push(line.slice("::add-mask::".length));
      } else if (!line.startsWith("::debug::")) {
        printed.push(line);
      }
      return true;
    });

    await expectInstallation(`${server.base}/ghidra.zip?sig=${secret}`);

    // What the action prints leaves the credentials out. The debug messages of
    // the download tool do not, so the runner has to be told to mask them...
    expect(printed.join("\n")).toContain("Downloading Ghidra from");
    expect(printed.join("\n")).not.toContain(secret);
    expect(masks).toContain(secret);
  });
});
