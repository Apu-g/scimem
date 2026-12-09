export type HostPermissionRequest = (permissions: { origins: string[] }) => Promise<boolean>;

export function pageOriginPermission(rawUrl: string): string {
  let page: URL;
  try {
    page = new URL(rawUrl);
  } catch {
    throw new Error('The active tab URL is unavailable. Reload the website and try again.');
  }

  if (page.protocol !== 'http:' && page.protocol !== 'https:') {
    throw new Error('Only HTTP(S) pages can be captured. Switch to a normal website tab.');
  }

  return page.origin + '/*';
}

export async function requestPagePermission(rawUrl: string, request: HostPermissionRequest): Promise<void> {
  const pattern = pageOriginPermission(rawUrl);
  const granted = await request({ origins: [pattern] });
  if (!granted) {
    throw new Error('Permission was not granted for ' + new URL(rawUrl).host + '. Allow Chrome\'s site-access prompt and retry.');
  }
}
