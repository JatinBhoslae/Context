import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'ContextOS',
    short_name: 'ContextOS',
    description:
      'Local-first AI conversation continuity engine for transferring conversational state across AI platforms.',
    permissions: ['storage', 'contextMenus'],
    incognito: 'not_allowed',
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self';",
    },
  },
});
