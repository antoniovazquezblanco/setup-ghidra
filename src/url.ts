// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

import * as core from "@actions/core";

/**
 * Shorter values are not masked: they are not secret enough to be worth it and
 * masking them would hide every other appearance of words such as "true".
 */
const MIN_SECRET_LENGTH = 8;

/**
 * Describe a url in logs without what may be secret in it.
 *
 * Pre-signed urls carry their credentials in the query string and some urls
 * carry them as user information. The names of the query parameters are kept
 * as they help to tell what the url is.
 */
export function redactUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "(invalid url)";
  }
  url.username = "";
  url.password = "";
  url.hash = "";
  for (const key of new Set(url.searchParams.keys())) {
    url.searchParams.set(key, "***");
  }
  return url.toString();
}

/**
 * Obtain the parts of a url that are likely to be credentials.
 */
export function getUrlSecrets(value: string): string[] {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return [];
  }

  const secrets = new Set<string>();
  const add = (secret: string) => {
    if (secret.length >= MIN_SECRET_LENGTH) secrets.add(secret);
  };
  add(url.username);
  add(url.password);
  add(url.search.slice(1));
  for (const [, parameter] of url.searchParams) add(parameter);
  return [...secrets];
}

/**
 * Make the runner mask the credentials of a url wherever they are printed,
 * including the messages of the tools that are given the url.
 */
export function maskUrlSecrets(value: string): void {
  for (const secret of getUrlSecrets(value)) core.setSecret(secret);
}
