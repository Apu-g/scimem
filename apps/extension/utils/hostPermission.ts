export interface HostPermissionRequester {
  request(details: { origins: string[] }): Promise<boolean>;
}

export function hostPatternForPage(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Could not identify the active website. Open a normal HTTP(S) page and try again.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Chrome does not allow capture from this protected page. Open a normal HTTP(S) website instead.');
  }
  return `${url.protocol}//${url.hostname}/*`;
}

/**
 * Request access to only the active website. Call directly from the user's
 * Capture button handler so Chrome can show its permission prompt.
 */
export async function ensureCaptureHostPermission(
  rawUrl: string,
  permissions: HostPermissionRequester,
): Promise<string> {
  const pattern = hostPatternForPage(rawUrl);
  const granted = await permissions.request({ origins: [pattern] });
  if (!granted) {
    const hostname = new URL(rawUrl).hostname;
    throw new Error(`Website access was not granted for ${hostname}. Click Capture again and allow access to this website.`);
  }
  return pattern;
}
