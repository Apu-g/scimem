import { describe, expect, it, vi } from 'vitest';
import { requestPagePermission } from './pagePermission';

describe('requestPagePermission', () => {
  it('requests only the active HTTPS origin', async () => {
    const request = vi.fn().mockResolvedValue(true);
    await requestPagePermission('https://en.wikipedia.org/wiki/OpenCV', request);
    expect(request).toHaveBeenCalledWith({ origins: ['https://en.wikipedia.org/*'] });
  });

  it('preserves a non-default port for local development sites', async () => {
    const request = vi.fn().mockResolvedValue(true);
    await requestPagePermission('http://localhost:5173/docs', request);
    expect(request).toHaveBeenCalledWith({ origins: ['http://localhost:5173/*'] });
  });

  it('does not request permission for browser-internal pages', async () => {
    const request = vi.fn().mockResolvedValue(true);
    await expect(requestPagePermission('chrome://extensions', request)).rejects.toThrow('Only HTTP(S) pages');
    expect(request).not.toHaveBeenCalled();
  });

  it('fails clearly when the user denies the site permission', async () => {
    const request = vi.fn().mockResolvedValue(false);
    await expect(requestPagePermission('https://example.com', request)).rejects.toThrow('Permission was not granted for example.com');
  });
});
