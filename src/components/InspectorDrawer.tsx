import React, { useEffect } from 'react';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import { CharacterInspectorPanel } from './scene-workbench/CharacterInspectorPanel';
import { WorldInspectorPanel } from './scene-workbench/WorldInspectorPanel';

const INPUT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-input)',
  boxShadow: 'var(--shadow-input)',
  color: 'var(--text-ink)',
};

export const InspectorDrawer: React.FC = () => {
  const { tr } = useI18n();
  const {
    repo,
    addCharacter,
    updateCharacter,
    deleteCharacter,
    updateWorldEntry,
    deleteWorldEntry,
    uploadAsset,
    resolveAssetUrl,
  } = useNovelCore();
  const {
    viewMode,
    worldSubView,
    inspector,
    setInspector,
    returnToSceneId,
    returnToPreviousScene,
    notify,
  } = useWorkbenchUI();

  const isModalMode =
    (viewMode === 'characters' || (viewMode === 'world' && worldSubView === 'graph')) &&
    Boolean(inspector && inspector.kind !== 'plot');

  useEffect(() => {
    if (!isModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspector(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalMode, setInspector]);

  const data = repo?.data;

  if (!repo || !data || !inspector) return null;

  // Scenes are handled by the two-column SceneWorkbenchModal.
  if (inspector.kind === 'plot') return null;

  const returnScene = returnToSceneId
    ? data.plotCards.find((p) => p.id === returnToSceneId) ?? null
    : null;

  const isOverlay = viewMode === 'write';
  const wrapPanel = (panel: React.ReactNode) => {
    if (isModalMode) {
      return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={() => setInspector(null)}
        >
          <div
            className="w-full max-w-[540px] h-[min(86vh,760px)] rounded-2xl overflow-hidden shadow-2xl border flex flex-col"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {panel}
          </div>
        </div>
      );
    }

    return isOverlay ? (
      <div className="absolute inset-y-0 right-0 z-30 flex w-full sm:w-auto max-w-full shadow-2xl">
        {panel}
      </div>
    ) : (
      panel
    );
  };

  if (inspector.kind === 'character') {
    const ch = data.characters.find((c) => c.id === inspector.id);
    if (!ch) return null;

    return wrapPanel(
      <CharacterInspectorPanel
        character={ch}
        data={data}
        bookId={repo.data.meta.id}
        inputStyle={INPUT_STYLE}
        returnSceneTitle={returnScene?.title}
        onReturnToScene={returnScene ? returnToPreviousScene : undefined}
        resolveAssetUrl={resolveAssetUrl}
        uploadAsset={uploadAsset}
        inModal={isModalMode}
        onAddCharacter={(partial) => {
          const created = addCharacter(partial);
          if (created) setInspector({ kind: 'character', id: created.id });
          return created;
        }}
        onCreateCharacters={(items) => {
          const created = items
            .map((p) => addCharacter(p))
            .filter((c): c is NonNullable<typeof c> => Boolean(c));
          if (created.length > 0) {
            setInspector({ kind: 'character', id: created[0].id });
          }
          if (created.length > 1) {
            notify(
              tr(`已创建 ${created.length} 个新角色`, `Created ${created.length} new characters`),
              'success'
            );
          }
        }}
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
      inModal={isModalMode}
      onUpdateWorldEntry={updateWorldEntry}
      onDeleteWorldEntry={deleteWorldEntry}
      onClose={() => setInspector(null)}
    />
  );
};
