// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "@jest/globals";
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as tc from "@actions/tool-cache";
import { fileURLToPath } from "url";
import * as installer from "./installer.js";

describe("Cache version", () => {
  const url =
    "https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_12.2_build/ghidra_12.2_PUBLIC_20261016.zip";

  it("Is a version that the tool cache is able to find", () => {
    expect(tc.isExplicitVersion(installer.getCacheVersion(url, "skip"))).toBe(
      true,
    );
  });

  it("Is short enough to leave room for the paths inside Ghidra", () => {
    // The longest path in a Ghidra distribution has 128 characters and a
    // hosted Windows runner starts its tool cache with 33 more, before the
    // version, the architecture and the separators.
    const version = installer.getCacheVersion(url, "a".repeat(64));
    expect(version.length).toBeLessThanOrEqual(26);
  });

  it("Keeps telling downloads apart", () => {
    const sum = "a".repeat(64);
    const version = installer.getCacheVersion(url, sum);
    expect(installer.getCacheVersion(url, sum.toUpperCase())).toBe(version);
    expect(installer.getCacheVersion(url + "?x", sum)).not.toBe(version);
    expect(installer.getCacheVersion(url, "b".repeat(64))).not.toBe(version);
    expect(installer.getCacheVersion(url, "skip")).not.toBe(version);
  });

  it("Is derived with SHA-256", () => {
    const expected = crypto
      .createHash("sha256")
      .update(`${url}\nskip`)
      .digest("hex")
      .slice(0, 16);
    expect(installer.getCacheVersion(url, "skip")).toBe(
      `0.0.0-sha-${expected}`,
    );
  });

  it("Does not use a weak hash anywhere in the installer", () => {
    // Code scanning rejects them for data that may be secret, and the url may
    // be, so keep them out of the code that handles it.
    const source = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "installer.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/createHash\(\s*["'](md5|sha1|md4)["']/i);
  });
});
