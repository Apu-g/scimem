import { describe, expect, it, vi } from 'vitest';
import { ensureCaptureHostPermission, hostPatternForPage } from './hostPermission.js';

describe('local capture website permissions', () => {
  it('requests only the active HTTP website origin', async () => {
    const request = vi.fn().mockResolvedValue(true);
    await expect(ensureCaptureHostPermission('https://en.wikipedia.org/wiki/OpenCV', { request }))
      .resolves.toBe('https://en.wikipedia.org/*');
    expect(request).toHaveBeenCalledWith({ origins: ['https://en.wikipedia.org/*'] });
  });

  it('supports HTTP sites and non-default ports without widening the host grant', async () => {
    expect(hostPatternForPage('http://localhost:8080/docs')).toBe('http://localhost/*');
  });

  it('rejects browser-internal pages that Chrome does not permit extensions to read', async () => {
    const request = vi.fn();
    await expect(ensureCaptureHostPermission('chrome://extensions', { request }))
      .rejects.toThrow('Chrome does not allow capture from this protected page');
    expect(request).not.toHaveBeenCalled();
  });

  it('reports when the user denies access to the current website', async () => {
    const request = vi.fn().mockResolvedValue(false);
    await expect(ensureCaptureHostPermission('https://example.com/', { request }))
      .rejects.toThrow('Website access was not granted for example.com');
  });
});
