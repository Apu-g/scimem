import { defineConfig } from 'wxt';

// See the integrated module for React plugin setup (auto-detected via @wxt-dev/module-react).

const localMode = process.env.SCIMEM_EXTENSION_MODE === 'local';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: localMode ? 'SCIMEM Local' : 'SCIMEM',
    description: localMode
      ? 'Scrape readable web pages and AI conversations into paired local SQLite project memory'
      : 'One-click full-page capture + ask against your project memory',
    version: '0.3.0',
    permissions: ['sidePanel', 'storage', 'activeTab', 'scripting', 'contextMenus', 'tabs'],
    host_permissions: localMode
      ? ['http://127.0.0.1:4318/*', 'http://localhost:4318/*']
      : [
        // page capture reads the live DOM + takes screenshots on the active tab
        '<all_urls>',
        // cloud API during development
        'http://localhost:3000/*',
        'http://127.0.0.1:3000/*',
        // Supabase project (auth + storage)
        'https://xccudezjjdtzpyojyodp.supabase.co/*',
      ],
    // Local capture requests access to the active HTTP(S) website only when
    // the user presses Capture. Never grant broad access at installation time.
    optional_host_permissions: localMode
      ? ['*://*/*']
      : ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'],
    side_panel: { default_path: 'sidepanel.html' },
    action: { default_title: 'Open SCIMEM' },
  },
  dev: {
    server: { port: 3131 },
  },
});