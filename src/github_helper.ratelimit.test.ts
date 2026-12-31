// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import {
  jest,
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
} from "@jest/globals";
import * as github_helper from "./github_helper.js";

const now = new Date("2026-01-01T00:00:00Z");

/** An error shaped like the ones Octokit throws for a refused request. */
function refusal(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Error {
  return Object.assign(new Error(message), { status, response: { headers } });
}

/** The answer to an unauthenticated request once the hourly allowance is used. */
function allowanceUsedUp(secondsUntilReset: number): Error {
  return refusal(403, "API rate limit exceeded for 1.2.3.4.", {
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String(now.getTime() / 1000 + secondsUntilReset),
  });
}

describe("Rate limited requests", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("Does not wait for an allowance that comes back in an hour", async () => {
    const fn = jest.fn(async () => {
      throw allowanceUsedUp(3600);
    });

    // No timers are advanced: waiting is not attempted at all...
    const error: any = await github_helper.retryOnRateLimit(fn).catch((e) => e);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(error.message).toContain("rate limit exceeded");
    expect(error.message).toContain("2026-01-01T01:00:00.000Z");
    expect(error.message).toContain("auth_token");
  });

  it("Waits for an allowance that is about to come back", async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      if (++calls == 1) throw allowanceUsedUp(20);
      return "ok";
    });

    const promise = github_helper.retryOnRateLimit(fn);
    await jest.advanceTimersByTimeAsync(5000);

    expect(await promise).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("Retries the secondary limit, which has no allowance to read", async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      if (++calls == 1)
        throw refusal(403, "You have exceeded a secondary rate limit.");
      return "ok";
    });

    const promise = github_helper.retryOnRateLimit(fn);
    await jest.advanceTimersByTimeAsync(5000);

    expect(await promise).toBe("ok");
  });

  it("Retries a 429", async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      if (++calls == 1) throw refusal(429, "Too Many Requests");
      return "ok";
    });

    const promise = github_helper.retryOnRateLimit(fn);
    await jest.advanceTimersByTimeAsync(5000);

    expect(await promise).toBe("ok");
  });

  it("Suggests a token when it gives up waiting", async () => {
    const fn = jest.fn(async () => {
      throw refusal(403, "You have exceeded a secondary rate limit.");
    });

    const promise = github_helper.retryOnRateLimit(fn).catch((e) => e);
    // The waits double from five seconds until the next one is too long...
    for (const seconds of [5, 10, 20, 40, 80])
      await jest.advanceTimersByTimeAsync(seconds * 1000);
    const error: any = await promise;

    expect(fn).toHaveBeenCalledTimes(6);
    expect(error.message).toContain("rate limit exceeded");
    expect(error.message).toContain("auth_token");
  });

  it("Says how long it retried for", async () => {
    const fn = jest.fn(async () => {
      throw refusal(403, "You have exceeded a secondary rate limit.");
    });

    const promise = github_helper.retryOnRateLimit(fn).catch((e) => e);
    for (const seconds of [5, 10, 20, 40, 80])
      await jest.advanceTimersByTimeAsync(seconds * 1000);
    const error: any = await promise;

    // Five, ten, twenty, forty and eighty seconds, not "over 300"...
    expect(error.cause.message).toContain("retrying for 155 seconds");
  });

  it("Passes on the errors that are not about the rate limit", async () => {
    const forbidden = refusal(403, "Resource not accessible by integration");
    const fn = jest.fn(async () => {
      throw forbidden;
    });

    await expect(github_helper.retryOnRateLimit(fn)).rejects.toBe(forbidden);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
