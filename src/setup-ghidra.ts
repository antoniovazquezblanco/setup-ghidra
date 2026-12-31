// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import * as core from "@actions/core";
import * as github_helper from "./github_helper.js";
import * as installer from "./installer.js";
import { paramCheck, regexSha256sum } from "./params.js";
import { maskUrlSecrets, redactUrl } from "./url.js";

export async function run() {
  try {
    // Collect action parameters
    let paramDownloadUrl = core.getInput("download_url");
    const paramOwner = core.getInput("owner");
    const paramRepo = core.getInput("repo");
    const paramVersion = core.getInput("version");
    let paramSha256sum = core.getInput("sha256sum");
    const paramAuthToken = core.getInput("auth_token");

    // A url may carry credentials, such as the signature of a pre-signed one...
    maskUrlSecrets(paramDownloadUrl);

    // Log the inputs so that a job log is enough to tell what the action was
    // asked to do. The auth token is never printed, only whether one was given
    // and the credentials of the url are left out.
    core.startGroup("Action inputs");
    core.info(
      `download_url: ${paramDownloadUrl ? redactUrl(paramDownloadUrl) : "(empty)"}`,
    );
    core.info(`owner: ${paramOwner}`);
    core.info(`repo: ${paramRepo}`);
    core.info(`version: ${paramVersion}`);
    core.info(`sha256sum: ${paramSha256sum}`);
    core.info(`auth_token: ${paramAuthToken ? "(provided)" : "(empty)"}`);
    core.endGroup();

    // Check parameters
    paramCheck(paramVersion, paramSha256sum, paramDownloadUrl);

    // First obtain a valid download url..
    let sha256sum = null;
    if (!paramDownloadUrl) {
      core.info("Using owner, repo and version inputs to locate a release...");
      [paramDownloadUrl, sha256sum] = await github_helper.getReleaseInfo(
        paramOwner,
        paramRepo,
        paramVersion,
        paramAuthToken,
      );
      core.info(`Release download url is '${paramDownloadUrl}'...`);
      core.info(`Release sha256sum is '${sha256sum}'...`);
    } else {
      core.info(
        "The download_url input was provided; ignoring owner, repo and version inputs...",
      );
    }

    // Handle release validation
    if (paramSha256sum == "online") {
      if (!sha256sum || !regexSha256sum.test(sha256sum))
        throw new Error("Could not obtain an SHA256 sum online!");
      paramSha256sum = sha256sum;
    }

    // Find out whether there is anything to download before installing...
    const cacheHit = installer.isCached(paramDownloadUrl, paramSha256sum);

    // Install Ghidra
    const ghidraPath = await installer.installFromUrl(
      paramDownloadUrl,
      paramSha256sum,
    );

    // Set environmental variable
    core.exportVariable("GHIDRA_INSTALL_DIR", ghidraPath);

    // Set outputs
    const version = installer.getInstalledVersion(ghidraPath);
    core.setOutput("version", version);
    const javaVersion = installer.getRequiredJavaVersion(ghidraPath);
    core.setOutput("java_version", javaVersion);
    core.setOutput("cache-hit", cacheHit ? "true" : "false");

    // Log the outputs so that they may be compared against the inputs that
    // produced them.
    core.startGroup("Action outputs");
    core.info(`version: ${version || "(unknown)"}`);
    core.info(`java_version: ${javaVersion || "(unknown)"}`);
    core.info(`cache-hit: ${cacheHit}`);
    core.info(`GHIDRA_INSTALL_DIR: ${ghidraPath}`);
    core.endGroup();
  } catch (err) {
    core.setFailed((err as Error).message);
  }
}
