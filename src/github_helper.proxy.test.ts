// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import * as http from "http";
import type { AddressInfo } from "net";

/**
 * The proxy of the API client is chosen when @actions/github is loaded, from
 * the environment of that moment, so the environment is prepared first and the
 * code under test imported afterwards.
 */
describe("API client behind a proxy", () => {
  const variables = [
    "HTTPS_PROXY",
    "https_proxy",
    "HTTP_PROXY",
    "http_proxy",
    "NO_PROXY",
    "no_proxy",
    "GITHUB_API_URL",
  ];
  const saved: Record<string, string | undefined> = {};
  const tunnels: string[] = [];
  let proxy: http.Server;
  let github_helper: typeof import("./github_helper.js");

  beforeAll(async () => {
    // A proxy that records the tunnels it is asked for and refuses them all...
    proxy = http.createServer((_req, res) => {
      res.statusCode = 502;
      res.end();
    });
    proxy.on("connect", (req, socket) => {
      tunnels.push(req.url ?? "");
      socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const proxyUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;

    for (const name of variables) saved[name] = process.env[name];
    process.env["HTTPS_PROXY"] = proxyUrl;
    process.env["https_proxy"] = proxyUrl;
    delete process.env["HTTP_PROXY"];
    delete process.env["http_proxy"];
    delete process.env["NO_PROXY"];
    delete process.env["no_proxy"];
    // A runner of a GitHub Enterprise Server points the toolkit to its own API.
    process.env["GITHUB_API_URL"] = "https://ghes.example.invalid/api/v3";

    github_helper = await import("./github_helper.js");
  });

  afterAll(async () => {
    for (const name of variables) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    proxy.closeAllConnections();
    await new Promise<void>((resolve) => proxy.close(() => resolve()));
  });

  it("Sends the release lookup through the proxy", async () => {
    tunnels.length = 0;
    await expect(
      github_helper.getReleaseInfo(
        "NationalSecurityAgency",
        "ghidra",
        "latest",
      ),
    ).rejects.toThrow();
    expect(tunnels).toContain("api.github.com:443");
  });

  it("Keeps looking releases up in github.com on other servers", async () => {
    tunnels.length = 0;
    await github_helper
      .getReleaseInfo("NationalSecurityAgency", "ghidra", "latest")
      .catch(() => {});
    expect(tunnels).not.toContain("ghes.example.invalid:443");
  });
});
