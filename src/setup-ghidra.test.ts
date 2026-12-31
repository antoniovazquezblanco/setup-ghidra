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
import { run } from "./setup-ghidra.js";
import {
  createZip,
  ghidraDistribution,
  serve,
  sha256,
  type TestServer,
} from "./test_helpers.js";

/**
 * The action as the runner runs it: inputs come in the environment and the
 * results go to the files that the runner names. Nothing is replaced, only
 * the host that serves the distribution.
 */
describe("Action run", () => {
  const archive = createZip(ghidraDistribution("ghidra_99.0_PUBLIC", "99.1"));
  const sum = sha256(archive);
  let runnerDir = "";
  let server: TestServer;
  let errors: string[];

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve({ "/ghidra.zip": archive });
  });

  beforeEach(() => {
    fs.rmSync(runnerDir, { recursive: true, force: true });
    fs.mkdirSync(runnerDir, { recursive: true });
    fs.writeFileSync(path.join(runnerDir, "env"), "");
    fs.writeFileSync(path.join(runnerDir, "output"), "");
    server.requests.length = 0;

    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
    process.env["GITHUB_ENV"] = path.join(runnerDir, "env");
    process.env["GITHUB_OUTPUT"] = path.join(runnerDir, "output");
    // The runner fills in the defaults of the inputs that were not given...
    setInputs({
      download_url: "",
      owner: "NationalSecurityAgency",
      repo: "ghidra",
      version: "latest",
      sha256sum: "online",
      auth_token: "",
    });

    errors = [];
    jest.spyOn(process.stdout, "write").mockImplementation((chunk: any) => {
      const line = String(chunk).trimEnd();
      if (line.startsWith("::error::")) errors.push(line.slice(9));
      return true;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const name of Object.keys(process.env))
      if (name.startsWith("INPUT_")) delete process.env[name];
    delete process.env["GHIDRA_INSTALL_DIR"];
    // @actions/core fails an action by setting the exit code, which must not
    // become the exit code of the test run...
    process.exitCode = undefined;
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  function setInputs(inputs: Record<string, string>) {
    for (const [name, value] of Object.entries(inputs))
      process.env[`INPUT_${name.toUpperCase()}`] = value;
  }

  /** Read what the runner would, from a file of key and value commands. */
  function readCommands(file: string): Record<string, string> {
    const values: Record<string, string> = {};
    const commands = /^([\w-]+)<<(\S+)\r?\n([\s\S]*?)\r?\n\2/gm;
    for (const match of fs.readFileSync(file, "utf8").matchAll(commands))
      values[match[1]] = match[3];
    return values;
  }

  it("Installs the distribution of a download url", async () => {
    setInputs({ download_url: `${server.base}/ghidra.zip`, sha256sum: sum });

    await run();

    expect(errors).toEqual([]);
    expect(process.exitCode).not.toBe(1);

    const env = readCommands(path.join(runnerDir, "env"));
    expect(
      fs.existsSync(path.join(env["GHIDRA_INSTALL_DIR"], "ghidraRun")),
    ).toBe(true);
    const outputs = readCommands(path.join(runnerDir, "output"));
    expect(outputs["version"]).toBe("99.1");
    expect(outputs["java_version"]).toBe("21");
  });

  it("Installs without downloading again what is in the tool cache", async () => {
    setInputs({ download_url: `${server.base}/ghidra.zip`, sha256sum: sum });

    await run();
    await run();

    expect(errors).toEqual([]);
    expect(server.requests).toHaveLength(1);
  });

  it("Asks for a sum when given a download url", async () => {
    setInputs({ download_url: `${server.base}/ghidra.zip` }); // sum: online

    await run();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("sha256sum must be either");
    expect(process.exitCode).toBe(1);
    expect(server.requests).toEqual([]);
  });

  it("Fails when the download is not the one that was expected", async () => {
    setInputs({
      download_url: `${server.base}/ghidra.zip`,
      sha256sum: "a".repeat(64),
    });

    await run();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("SHA256 sum does not match");
    expect(process.exitCode).toBe(1);
  });

  it("Refuses a version that is not one", async () => {
    setInputs({ version: "newest" });

    await run();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Version parameter");
    expect(process.exitCode).toBe(1);
    expect(server.requests).toEqual([]);
  });
});
