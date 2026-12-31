// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

const regexVersion = new RegExp("^\\d+(\\.\\d+)*$");
export const regexSha256sum = new RegExp("^[\\da-fA-F]{64}$");

export function paramCheck(
  paramVersion: string,
  paramSha256sum: string,
  paramDownloadUrl?: string,
): void {
  // Validate version parameter
  if (
    !paramDownloadUrl &&
    paramVersion != "latest" &&
    !regexVersion.test(paramVersion)
  )
    throw new Error(
      'Version parameter is neither "latest" nor a version number, such as 11.3.2.',
    );

  // Validate sha256sum parameter
  if (
    paramDownloadUrl &&
    paramSha256sum != "skip" &&
    !regexSha256sum.test(paramSha256sum)
  )
    throw new Error(
      'Parameter sha256sum must be either "skip" or a valid hexadecimal sha256sum when using the download_url parameter.',
    );
  if (
    !paramDownloadUrl &&
    paramSha256sum != "skip" &&
    paramSha256sum != "online" &&
    !regexSha256sum.test(paramSha256sum)
  )
    throw new Error(
      'Parameter sha256sum must be either "skip", "online" or a valid hexadecimal sha256sum.',
    );
}
