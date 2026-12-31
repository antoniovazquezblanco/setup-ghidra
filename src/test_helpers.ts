// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

/**
 * Helpers to test the installer without leaving the machine: a writer of zip
 * archives, a small HTTP server to download them from and a Ghidra look-alike.
 */

import * as crypto from "crypto";
import * as http from "http";
import type { AddressInfo } from "net";

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Build a zip archive out of a map of entry names to their text content.
 * Entries are stored without compression, which every extractor handles.
 */
export function createZip(entries: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;

  for (const [name, text] of Object.entries(entries)) {
    const nameBuffer = Buffer.from(name, "utf8");
    const data = Buffer.from(text, "utf8");
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed to extract
    local.writeUInt16LE(0x0800, 6); // names are utf-8
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(0x21, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    parts.push(local, nameBuffer, data);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // version made by
    entry.writeUInt16LE(20, 6); // version needed to extract
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(0, 10);
    entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBuffer.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, nameBuffer);

    offset += local.length + nameBuffer.length + data.length;
  }

  const directoryBuffer = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directoryBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directoryBuffer, end]);
}

/**
 * The files of a minimal Ghidra distribution, below the given folder. An empty
 * root places them at the top of the archive.
 */
export function ghidraDistribution(
  root: string,
  version = "99.0",
): Record<string, string> {
  const prefix = root ? `${root}/` : "";
  return {
    [`${prefix}ghidraRun`]: "#!/bin/sh\n",
    [`${prefix}Ghidra/application.properties`]:
      `application.name=Ghidra\napplication.version=${version}\n` +
      "application.java.min=21\napplication.java.max=\n" +
      "application.java.compiler=21\n",
  };
}

export function sha256(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export type TestServer = {
  /** Address of the server, without a trailing slash. */
  base: string;
  /** Every request received, as path and query string. */
  requests: string[];
  close: () => Promise<void>;
};

/**
 * Serve content on a free local port. Routes map a path to the body to answer
 * with or to the status code to fail with. The query string is ignored when
 * routing, as most hosts of signed urls do.
 */
export async function serve(
  routes: Record<string, Buffer | number>,
): Promise<TestServer> {
  const requests: string[] = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url ?? "");
    const route = routes[new URL(req.url ?? "/", "http://localhost").pathname];
    if (typeof route === "number") {
      res.statusCode = route;
      res.end();
    } else if (route === undefined) {
      res.statusCode = 404;
      res.end();
    } else {
      res.setHeader("content-type", "application/octet-stream");
      res.end(route);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/**
 * Stop @actions/tool-cache from sleeping between the attempts it makes to
 * download a file. Returns a function that restores the default behaviour.
 */
export function skipDownloadRetryDelays(): () => void {
  const globals = globalThis as any;
  globals.TEST_DOWNLOAD_TOOL_RETRY_MIN_SECONDS = 0;
  globals.TEST_DOWNLOAD_TOOL_RETRY_MAX_SECONDS = 0;
  return () => {
    delete globals.TEST_DOWNLOAD_TOOL_RETRY_MIN_SECONDS;
    delete globals.TEST_DOWNLOAD_TOOL_RETRY_MAX_SECONDS;
  };
}
