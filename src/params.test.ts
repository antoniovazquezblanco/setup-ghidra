// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "@jest/globals";
import { paramCheck } from "./params.js";

const sum = "a".repeat(64);
const url = "https://example.com/ghidra_11.3.2_PUBLIC_20250415.zip";

describe("Parameter check with a release lookup", () => {
  it.each(["latest", "11", "11.3", "11.3.2"])("Accepts version %s", (v) => {
    expect(() => paramCheck(v, "online")).not.toThrow();
  });

  it.each(["1.2.3.4.5", "0", "10.0.0"])("Accepts version %s", (v) => {
    expect(() => paramCheck(v, "online")).not.toThrow();
  });

  it.each(["1.", ".1", "1..2", "1.2.x", " 1.2"])(
    "Rejects the malformed version '%s'",
    (v) => {
      expect(() => paramCheck(v, "online")).toThrow(/Version parameter/);
    },
  );

  it("Gives an example of a version and does not call it semver", () => {
    let message = "";
    try {
      paramCheck("newest", "online");
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("11.3.2");
    expect(message).not.toMatch(/semver/i);
  });

  it.each(["", "v11.3.2", "11.3.2-beta", "newest"])(
    "Rejects version '%s'",
    (v) => {
      expect(() => paramCheck(v, "online")).toThrow(/Version parameter/);
    },
  );

  it.each(["online", "skip", sum, sum.toUpperCase()])(
    "Accepts sha256sum %s",
    (s) => {
      expect(() => paramCheck("latest", s)).not.toThrow();
    },
  );

  it.each(["", "none", "a".repeat(63), "g".repeat(64)])(
    "Rejects sha256sum '%s'",
    (s) => {
      expect(() => paramCheck("latest", s)).toThrow(/Parameter sha256sum/);
    },
  );
});

describe("Parameter check with a download url", () => {
  it.each(["skip", sum, sum.toUpperCase()])("Accepts sha256sum %s", (s) => {
    expect(() => paramCheck("latest", s, url)).not.toThrow();
  });

  // There are no release notes to read a sum from when a url is given...
  it.each(["online", "", "none", "a".repeat(63)])(
    "Rejects sha256sum '%s'",
    (s) => {
      expect(() => paramCheck("latest", s, url)).toThrow(/Parameter sha256sum/);
    },
  );

  it("Ignores the version", () => {
    expect(() => paramCheck("not a version", "skip", url)).not.toThrow();
  });
});
