import React from 'react';
import { useNovel } from '../store/NovelContext';
import { CharacterInspectorPanel } from './scene-workbench/CharacterInspectorPanel';
import { WorldInspectorPanel } from './scene-workbench/WorldInspectorPanel';

const INPUT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-input)',
  boxShadow: 'var(--shadow-input)',
  color: 'var(--text-ink)',
};

export const InspectorDrawer: React.FC = () => {
  const {
    repo,
    viewMode,
    inspector,
    setInspector,
    returnToSceneId,
    returnToPreviousScene,
    updateCharacter,
    deleteCharacter,
    updateWorldEntry,
    deleteWorldEntry,
    uploadAsset,
    resolveAssetUrl,
  } = useNovel();

  const data = repo?.data;

  if (!repo || !data || !inspector) return null;

  // Scenes are handled by the two-column SceneWorkbenchModal.
  if (inspector.kind === 'plot') return null;

  const returnScene = returnToSceneId
    ? data.plotCards.find((p) => p.id === returnToSceneId) ?? null
    : null;

  const isOverlay = viewMode === 'write';
  const wrapPanel = (panel: React.ReactNode) =>
    isOverlay ? (
      <div className="absolute inset-y-0 right-0 z-30 flex w-full sm:w-auto max-w-full shadow-2xl">
        {panel}
      </div>
    ) : (
      panel
    );

  if (inspector.kind === 'character') {
    const ch = data.characters.find((c) => c.id === inspector.id);
    if (!ch) return null;

    return wrapPanel(
      <CharacterInspectorPanel
        character={ch}
        data={data}
        inputStyle={INPUT_STYLE}
        returnSceneTitle={returnScene?.title}
        onReturnToScene={returnScene ? returnToPreviousScene : undefined}
        resolveAssetUrl={resolveAssetUrl}
        uploadAsset={uploadAsset}
        onUpdateCharacter={updateCharacter}
        onDeleteCharacter={deleteCharacter}
        onInspectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
        onClose={() => setInspector(null)}
      />
    );
  }

  const entry = data.worldEntries.find((w) => w.id === inspector.id);
  if (!entry) return null;

  return wrapPanel(
    <WorldInspectorPanel
      entry={entry}
      data={data}
      inputStyle={INPUT_STYLE}
      returnSceneTitle={returnScene?.title}
      onReturnToScene={returnScene ? returnToPreviousScene : undefined}
      resolveAssetUrl={resolveAssetUrl}
      uploadAsset={uploadAsset}
      onUpdateWorldEntry={updateWorldEntry}
      onDeleteWorldEntry={deleteWorldEntry}
      onClose={() => setInspector(null)}
    />
  );
};
