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
            id.includes('/src/lib/') ||
            id.includes('/src/store/') ||
            id.includes('/src/components/ConfirmDialog.tsx') ||
            id.includes('/src/components/ContextMenu.tsx') ||
            id.includes('/src/components/MentionField.tsx') ||
            id.includes('/src/components/AutoResizeTextarea.tsx') ||
            id.includes('/src/components/SmartImage.tsx') ||
            id.includes('/src/components/ActFilterDropdown.tsx') ||
            id.includes('/src/components/EditorialSelect.tsx')
          ) {
            return 'core-runtime';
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
          if (id.includes('/src/components/codex/')) {
            return 'views-codex';
          }
          if (id.includes('/src/components/characters/CharacterNameGeneratorModal.tsx')) {
            return 'views-namegen';
          }
          if (
            id.includes('/src/components/characters/CharacterGraphCanvas.tsx') ||
            id.includes('/src/components/characters/RelationStagesPopover.tsx')
          ) {
            return 'views-graph';
          }
          if (
            id.includes('/src/components/scene-workbench/CharacterInspectorPanel.tsx') ||
            id.includes('/src/components/scene-workbench/WorldInspectorPanel.tsx') ||
            id.includes('/src/components/characters/')
          ) {
            return 'views-workspace';
          }
          if (
            id.includes('/src/components/ScenesHubView.tsx') ||
            id.includes('/src/components/PlotCanvasView.tsx') ||
            id.includes('/src/components/ForeshadowingView.tsx') ||
            id.includes('/src/components/SceneWorkbenchModal.tsx') ||
            id.includes('/src/components/canvas/') ||
            id.includes('/src/components/scene-workbench/') ||
            id.includes('/src/components/timeline/')
          ) {
            return 'views-plot';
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
