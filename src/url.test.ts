// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "@jest/globals";
import { getUrlSecrets, redactUrl } from "./url.js";

describe("redactUrl", () => {
  it("Leaves a url without credentials as it is", () => {
    expect(redactUrl("https://example.com/ghidra.zip")).toBe(
      "https://example.com/ghidra.zip",
    );
  });

  it("Hides the values of the query string but keeps its names", () => {
    expect(
      redactUrl("https://example.com/ghidra.zip?X-Sig=abc123&expires=99"),
    ).toBe("https://example.com/ghidra.zip?X-Sig=***&expires=***");
  });

  it("Hides user information", () => {
    expect(redactUrl("https://user:password@example.com/ghidra.zip")).toBe(
      "https://example.com/ghidra.zip",
    );
    expect(redactUrl("https://0123456789abcdef@example.com/g.zip")).toBe(
      "https://example.com/g.zip",
    );
  });

  it("Drops the fragment", () => {
    expect(redactUrl("https://example.com/ghidra.zip#secretpart")).toBe(
      "https://example.com/ghidra.zip",
    );
  });

  it("Does not echo what it can not parse", () => {
    expect(redactUrl("not a url with a secret=value")).toBe("(invalid url)");
  });
});

describe("getUrlSecrets", () => {
  it("Finds nothing in a url without credentials", () => {
    expect(getUrlSecrets("https://example.com/ghidra.zip")).toEqual([]);
  });

  it("Finds the values of the query string and the query string itself", () => {
    const secrets = getUrlSecrets(
      "https://example.com/ghidra.zip?sig=Zm9vYmFyYmF6&mode=inline",
    );
    expect(secrets).toContain("Zm9vYmFyYmF6");
    expect(secrets).toContain("sig=Zm9vYmFyYmF6&mode=inline");
  });

  it("Finds user information", () => {
    expect(
      getUrlSecrets("https://deploy:hunter2hunter2@example.com/g.zip"),
    ).toContain("hunter2hunter2");
  });

  it("Ignores values that are too short to be credentials", () => {
    const secrets = getUrlSecrets("https://example.com/g.zip?download=true");
    expect(secrets).not.toContain("true");
  });

  it("Finds nothing in what is not a url", () => {
    expect(getUrlSecrets("not a url")).toEqual([]);
  });
});
