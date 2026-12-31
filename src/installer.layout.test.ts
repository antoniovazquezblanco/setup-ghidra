// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import {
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

describe("Location of the distribution in an archive", () => {
  let dir = "";

  function touch(...parts: string[]) {
    const file = path.join(dir, ...parts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "");
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-layout-"));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("Finds the distribution in the only folder of the archive", () => {
    touch("ghidra_12.0_PUBLIC", "ghidraRun");
    expect(installer.findGhidraRoot(dir)).toBe(
      path.join(dir, "ghidra_12.0_PUBLIC"),
    );
  });

  it("Finds a distribution at the top of the archive", () => {
    touch("ghidraRun");
    touch("Ghidra", "application.properties");
    expect(installer.findGhidraRoot(dir)).toBe(dir);
  });

  it("Recognises the Windows launcher", () => {
    touch("ghidra_12.0_PUBLIC", "ghidraRun.bat");
    expect(installer.findGhidraRoot(dir)).toBe(
      path.join(dir, "ghidra_12.0_PUBLIC"),
    );
  });

  it("Ignores the folders that are not a distribution", () => {
    touch("__MACOSX", "ghidra_12.0_PUBLIC", "._ghidraRun");
    touch("docs", "readme.txt");
    touch("ghidra_12.0_PUBLIC", "ghidraRun");
    expect(installer.findGhidraRoot(dir)).toBe(
      path.join(dir, "ghidra_12.0_PUBLIC"),
    );
  });

  it("Fails if there is no distribution", () => {
    touch("something", "else.txt");
    expect(() => installer.findGhidraRoot(dir)).toThrow(
      "does not contain a Ghidra distribution",
    );
  });

  it("Fails if the archive is empty", () => {
    expect(() => installer.findGhidraRoot(dir)).toThrow(
      "does not contain a Ghidra distribution",
    );
  });

  it("Fails if there are several distributions", () => {
    touch("ghidra_11.0_PUBLIC", "ghidraRun");
    touch("ghidra_12.0_PUBLIC", "ghidraRun");
    expect(() => installer.findGhidraRoot(dir)).toThrow(
      "several Ghidra distributions: ghidra_11.0_PUBLIC, ghidra_12.0_PUBLIC",
    );
  });
});

describe("Installation of archives with different layouts", () => {
  const archives: Record<string, Buffer> = {
    "/wrapped.zip": createZip(ghidraDistribution("ghidra_99.0_PUBLIC")),
    "/flat.zip": createZip(ghidraDistribution("")),
    "/macos.zip": createZip({
      "__MACOSX/ghidra_99.0_PUBLIC/._ghidraRun": "",
      ...ghidraDistribution("ghidra_99.0_PUBLIC"),
    }),
    "/other.zip": createZip({ "readme.txt": "Not Ghidra\n" }),
  };
  let runnerDir = "";
  let server: TestServer;

  beforeAll(async () => {
    runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), "setup-ghidra-"));
    server = await serve(archives);
  });

  beforeEach(() => {
    fs.rmSync(path.join(runnerDir, "tools"), { recursive: true, force: true });
    process.env["RUNNER_TOOL_CACHE"] = path.join(runnerDir, "tools");
    process.env["RUNNER_TEMP"] = path.join(runnerDir, "temp");
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(runnerDir, { recursive: true, force: true });
  });

  async function install(name: string): Promise<string> {
    return installer.installFromUrl(
      `${server.base}${name}`,
      sha256(archives[name]),
    );
  }

  it.each(["/wrapped.zip", "/flat.zip", "/macos.zip"])(
    "Installs %s with the distribution at the root",
    async (name) => {
      const installDir = await install(name);
      expect(fs.existsSync(path.join(installDir, "ghidraRun"))).toBe(true);
      expect(installer.getInstalledVersion(installDir)).toBe("99.0");
      expect(installer.getRequiredJavaVersion(installDir)).toBe("21");
    },
  );

  it("Refuses an archive that is not a Ghidra distribution", async () => {
    await expect(install("/other.zip")).rejects.toThrow(
      "does not contain a Ghidra distribution",
    );
  });
});
