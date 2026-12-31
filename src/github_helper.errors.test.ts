// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { jest, describe, it, expect } from "@jest/globals";
import * as github_helper from "./github_helper.js";

function failure(status: number, message: string): Error {
  const error: any = new Error(message);
  error.status = status;
  return error;
}

/** An API whose release lookups fail with the given error. */
function failingApi(error: Error) {
  return {
    rest: {
      repos: {
        getLatestRelease: jest.fn(async (_params: any) => {
          throw error;
        }),
        getReleaseByTag: jest.fn(async (_params: any) => {
          throw error;
        }),
      },
    },
  };
}

describe("Release lookup errors", () => {
  it("Names the tag and the repository that were not found", async () => {
    const api = failingApi(failure(404, "Not Found"));

    const lookup = github_helper.getReleaseInfoWithApi(
      api,
      "someone",
      "ghidra-fork",
      "11.3.2",
    );

    await expect(lookup).rejects.toThrow("'Ghidra_11.3.2_build'");
    await expect(lookup).rejects.toThrow("'someone/ghidra-fork'");
    await expect(lookup).rejects.toThrow("Not Found");
    await expect(lookup).rejects.toThrow("Ghidra_<version>_build");
  });

  it("Names the repository that has no latest release", async () => {
    const api = failingApi(failure(404, "Not Found"));

    const lookup = github_helper.getReleaseInfoWithApi(
      api,
      "someone",
      "ghidra-fork",
      "latest",
    );

    await expect(lookup).rejects.toThrow(
      "latest release in 'someone/ghidra-fork'",
    );
    await expect(lookup).rejects.toThrow("pre-release");
  });

  it("Keeps the original error as the cause", async () => {
    const original = failure(404, "Not Found");
    const api = failingApi(original);

    const error: any = await github_helper
      .getReleaseInfoWithApi(api, "someone", "ghidra-fork", "11.3.2")
      .catch((e) => e);

    expect(error.cause).toBe(original);
  });

  it("Does not hide other failures behind a not found message", async () => {
    const unavailable = failure(500, "Server Error");
    const api = failingApi(unavailable);

    const error: any = await github_helper
      .getReleaseInfoWithApi(api, "someone", "ghidra-fork", "11.3.2")
      .catch((e) => e);

    expect(error).toBe(unavailable);
  });
});
