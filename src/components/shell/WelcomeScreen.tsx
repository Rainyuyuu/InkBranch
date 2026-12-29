import React, { useState } from 'react';
import { Feather } from 'lucide-react';
import { getObsidianHost } from '../../lib/hostBridge';
import { useNovelData } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export const WelcomeScreen: React.FC = () => {
  const { tr } = useI18n();
  const { createVaultInParent, openDemoVault } = useNovelData();
  const [welcomeTitle, setWelcomeTitle] = useState('');
  const [welcomeBusy, setWelcomeBusy] = useState(false);

  const rootFolder = getObsidianHost()?.getRootFolder() || 'InkBranch';

  return (
    <div
      className="h-full w-full flex items-center justify-center p-6 overflow-y-auto"
      style={{ background: 'var(--bg-canvas)' }}
    >
      <div className="paper-elevated w-full max-w-md rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Feather className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif-editorial text-lg font-bold tracking-wide">
              {tr('墨枝 InkBranch', 'InkBranch')}
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '在当前库中创建你的第一部长篇小说大纲',
                'Create your first long-form novel outline in this vault'
              )}
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const title = welcomeTitle.trim();
            if (!title || welcomeBusy) return;
            void (async () => {
              setWelcomeBusy(true);
              await createVaultInParent(rootFolder, title);
              setWelcomeBusy(false);
            })();
          }}
          className="space-y-3"
        >
          <div>
            <label
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('作品名称', 'Novel title')}
            </label>
            <input
              value={welcomeTitle}
              onChange={(e) => setWelcomeTitle(e.target.value)}
              placeholder={tr('例如：长夜行 / 苍穹纪事…', 'e.g. Chronicles of the long night…')}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none ink-field"
              autoFocus
            />
            <p
              className="text-[11px] mt-1.5 font-mono-code"
              style={{ color: 'var(--text-faint)' }}
            >
              {tr('将保存至：', 'Saved to: ')}
              {rootFolder}/{welcomeTitle.trim() || tr('作品名', 'BookTitle')}/
            </p>
          </div>

          <button
            type="submit"
            disabled={welcomeBusy || !welcomeTitle.trim()}
            className="w-full py-2.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-45 transition"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {welcomeBusy
              ? tr('正在初始化作品库…', 'Initializing novel vault…')
              : tr('创建空白作品并开始构思', 'Create blank novel and start outlining')}
          </button>
        </form>

        <div
          className="pt-4 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {tr('想先看看多分支与画布怎么玩？', 'Want to explore branching and canvas first?')}
          </span>
          <button
            type="button"
            disabled={welcomeBusy}
            onClick={() => {
              void (async () => {
                setWelcomeBusy(true);
                await openDemoVault();
                setWelcomeBusy(false);
              })();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--accent-text)',
              border: '1px solid var(--border-ink)',
            }}
          >
            {tr('体验演示作品', 'Try demo novel')}
          </button>
        </div>
      </div>
    </div>
  );
};
