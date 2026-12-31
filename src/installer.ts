// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import * as tc from "@actions/tool-cache";
import * as core from "@actions/core";
import * as path from "path";
import * as fs from "fs";
import * as crypto from "crypto";
import { maskUrlSecrets, redactUrl } from "./url.js";

async function downloadZip(url: string): Promise<string> {
  // The download tool retries by itself: three attempts, a few seconds apart,
  // for network errors, server errors and requests that were refused for being
  // too many or too slow. Retrying on top of that was never effective, as the
  // errors it raises do not have the shape the retry checked for...
  const assetPath = await tc.downloadTool(url);

  // Distributions are always zip archives, whatever their url looks like. The
  // extension is not taken from the url because it may have no extension at
  // all or end in a query string, such as the signed urls of many mirrors.
  // Extractors on some platforms refuse archives that are not named .zip...
  fs.renameSync(assetPath, assetPath + ".zip");
  return assetPath + ".zip";
}

async function calculateSha256Hash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);

    stream.on("data", (data) => hash.update(data));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", (error) => reject(error));
  });
}

/**
 * Derive the tool cache version that identifies a download.
 *
 * The tool cache only looks up versions that are valid semver. Anything else
 * is taken as a version range and matched against the semver directories found
 * in the cache, so a bare hash would be stored but never found again. The hash
 * is therefore carried in the prerelease part of a placeholder version.
 *
 * The expected sha256sum is part of the identity so that a download that was
 * cached unverified (sha256sum "skip") is never handed to a run that asked for
 * it to be verified.
 *
 * The url may hold credentials, as signed urls do, so it is only ever stored
 * hashed. The hash does not protect anything, it only has to tell downloads
 * apart, but SHA-256 is used all the same: SHA-1 is deprecated and code
 * scanning flags it whenever the data it is given may be secret.
 *
 * Ghidra has paths of over a hundred characters and Windows limits paths to
 * 260, so the hash is cut short to leave room for them below the tool cache.
 * Sixteen hexadecimal characters are plenty to tell apart the few downloads
 * that a runner sees.
 */
export function getCacheVersion(url: string, sha256sum: string): string {
  const id = crypto
    .createHash("sha256")
    .update(`${url}\n${sha256sum.toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
  return `0.0.0-sha-${id}`;
}

const launchers = ["ghidraRun", "ghidraRun.bat"];

function isGhidraRoot(dir: string): boolean {
  return launchers.some((launcher) => fs.existsSync(path.join(dir, launcher)));
}

/**
 * Locate the folder of a Ghidra distribution in an extracted archive.
 *
 * Releases wrap the distribution in a single folder, but archives of other
 * origins may hold it at their top or next to unrelated entries, such as the
 * __MACOSX folder that macOS adds. The distribution is recognised by its
 * launcher rather than by its position, and the action fails if there is none,
 * or more than one, instead of installing whatever came first.
 */
export function findGhidraRoot(extractedDir: string): string {
  if (isGhidraRoot(extractedDir)) return extractedDir;

  const candidates = fs
    .readdirSync(extractedDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => isGhidraRoot(path.join(extractedDir, name)));

  if (candidates.length == 0)
    throw new Error(
      `The downloaded archive does not contain a Ghidra distribution! None of its folders has a ${launchers[0]} launcher.`,
    );
  if (candidates.length > 1)
    throw new Error(
      `The downloaded archive contains several Ghidra distributions: ${candidates.join(", ")}!`,
    );
  return path.join(extractedDir, candidates[0]);
}

/**
 * Remove a file or folder that is no longer needed. Failing to do so, which
 * happens on Windows while a virus scanner holds a file, must not fail an
 * installation that has otherwise worked: the runner cleans its temporary
 * folder when the job ends.
 */
function discard(target: string) {
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch (error) {
    core.debug(`Could not remove '${target}': ${(error as Error).message}`);
  }
}

export async function installFromUrl(
  url: string,
  sha256sum: string,
): Promise<string> {
  // The url may carry credentials that must stay out of the logs...
  maskUrlSecrets(url);

  // Decide on a tool version based on the url and the expected sum...
  const version = getCacheVersion(url, sha256sum);

  // Check if the tool is in the cache...
  let ghidraPath = tc.find("ghidra", version);
  if (ghidraPath) {
    core.info(`Tool found in cache at '${ghidraPath}'...`);
    return ghidraPath;
  }

  // Tool is not in cache, install it...
  console.info(`Downloading Ghidra from ${redactUrl(url)}`);
  const assetPath = await downloadZip(url);
  let extractedPath: string | undefined;

  try {
    if (sha256sum != "skip") {
      console.info(`Verifying downloaded file hash...`);
      const fileHash = await calculateSha256Hash(assetPath);
      console.info(`Downloaded file sha256sum is ${fileHash}`);
      // Hexadecimal sums are written both in lower and upper case, but the hash
      // computed above is always lower case...
      if (fileHash != sha256sum.toLowerCase())
        throw new Error("File validation error! SHA256 sum does not match!");
    }

    console.info(`Extracting Ghidra in ${assetPath}...`);
    extractedPath = await tc.extractZip(assetPath, undefined);

    console.info(`Locating real Ghidra folder...`);
    ghidraPath = findGhidraRoot(extractedPath);

    // Let the cache know...
    console.info(`Caching Ghidra in ${ghidraPath}...`);
    return await tc.cacheDir(ghidraPath, "ghidra", version);
  } finally {
    // The archive and its extraction are only needed to fill the cache, and
    // together they take about as much room as the cache entry itself...
    discard(assetPath);
    if (extractedPath) discard(extractedPath);
  }
}

/**
 * Read a property out of the application.properties file of an installed
 * Ghidra distribution.
 *
 * The value of the first key in keys that is present and not empty is
 * returned. Otherwise a warning is logged and an empty string is returned, so
 * that an unexpected distribution layout never fails the action.
 */
function readApplicationProperty(
  ghidraPath: string,
  keys: string[],
  description: string,
  subject: string,
): string {
  const propertiesPath = path.join(
    ghidraPath,
    "Ghidra",
    "application.properties",
  );

  let properties = "";
  try {
    properties = fs.readFileSync(propertiesPath, "utf8");
  } catch {
    core.warning(
      `Could not read '${propertiesPath}'! Unable to determine ${subject}...`,
    );
    return "";
  }

  // Values are matched up to the end of their own line so that an empty
  // property, such as application.java.max, never takes the next line.
  for (const key of keys) {
    const regex = new RegExp(
      `^${key.replaceAll(".", "\\.")}[ \\t]*=(.*)$`,
      "m",
    );
    const value = properties.match(regex)?.[1].trim();
    if (value) return value;
  }

  core.warning(
    `Could not find ${description} in '${propertiesPath}'! Unable to determine ${subject}...`,
  );
  return "";
}

/**
 * Obtain the version of an installed Ghidra distribution.
 *
 * Every Ghidra distribution ships an application.properties file describing
 * itself. Reading the version from it makes the reported version accurate
 * regardless of how the distribution was located (release or download url).
 */
export function getInstalledVersion(ghidraPath: string): string {
  return readApplicationProperty(
    ghidraPath,
    ["application.version"],
    "an application version",
    "the installed Ghidra version",
  );
}

/**
 * Obtain the Java version required to build against an installed Ghidra.
 *
 * Ghidra's buildExtension.gradle sets the source and target compatibility of
 * extensions from application.java.compiler, so building them needs a JDK of
 * at least that version. Distributions lacking it fall back to the minimum
 * Java version they support.
 */
export function getRequiredJavaVersion(ghidraPath: string): string {
  return readApplicationProperty(
    ghidraPath,
    ["application.java.compiler", "application.java.min"],
    "a Java version",
    "the Java version required by the installed Ghidra",
  );
}

/**
 * Whether installFromUrl is going to find the distribution in the tool cache
 * of the runner instead of downloading it.
 */
export function isCached(url: string, sha256sum: string): boolean {
  return tc.find("ghidra", getCacheVersion(url, sha256sum)) !== "";
}
