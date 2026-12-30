import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('/src/data/demoNovel')) {
            return 'demo-data';
          }
          if (id.includes('/src/lib/nameGeneratorData')) {
            return 'name-generator-data';
          }
          if (
            id.includes('/src/components/writing/') ||
            id.includes('/src/components/WritingView.tsx')
          ) {
            return 'views-writing';
          }
          if (
            id.includes('/src/components/chapters/') ||
            id.includes('/src/components/ChaptersView.tsx')
          ) {
            return 'views-chapters';
          }
          if (
            id.includes('/src/components/canvas/') ||
            id.includes('/src/components/characters/') ||
            id.includes('/src/components/scene-workbench/') ||
            id.includes('/src/components/timeline/')
          ) {
            return 'views-workspace';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
