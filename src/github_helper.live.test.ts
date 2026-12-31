// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, test, expect } from "@jest/globals";
import * as github_helper from "./github_helper.js";

/**
 * The tests below talk to the real GitHub API. Unauthenticated API usage is
 * rate limited per IP address, and that limit is easily exhausted in shared CI
 * runners, so any available token is used to authenticate the requests.
 */
describe("Live GitHub API", () => {
  const authToken = process.env["GITHUB_TOKEN"];
  const liveTestTimeoutMs = 60 * 1000;

  test(
    "Verify Ghidra 11.1 release info",
    async () => {
      const [url, sha256] = await github_helper.getReleaseInfo(
        "NationalSecurityAgency",
        "ghidra",
        "11.1",
        authToken,
      );
      expect(url).toBe(
        "https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_11.1_build/ghidra_11.1_PUBLIC_20240607.zip",
      );
      expect(sha256).toBe(
        "293f60e04fa480315d2c467f4b2b4b10b3b6b5c8a8416bf7167fe082406e3be8",
      );
    },
    liveTestTimeoutMs,
  );

  test(
    "Verify latest Ghidra release info",
    async () => {
      const [url, sha256] = await github_helper.getReleaseInfo(
        "NationalSecurityAgency",
        "ghidra",
        "latest",
        authToken,
      );
      expect(url).toMatch(
        new RegExp(
          "^https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_[0-9.]+_build/ghidra_[0-9.]+_PUBLIC_[0-9]+.zip$",
        ),
      );
      expect(sha256).toMatch(new RegExp("^[0-9a-fA-F]{64}$"));
    },
    liveTestTimeoutMs,
  );

  test(
    "Verify exception on wrong version",
    async () => {
      await expect(
        github_helper.getReleaseInfo(
          "NationalSecurityAgency",
          "ghidra",
          "dummyversion",
          authToken,
        ),
      ).rejects.toThrow();
    },
    liveTestTimeoutMs,
  );
});
