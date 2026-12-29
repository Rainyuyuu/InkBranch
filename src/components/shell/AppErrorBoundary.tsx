import React from 'react';
import { createTranslator, resolveLocale, type LanguagePref } from '../../lib/i18n';
import { loadVaultStorage } from '../../lib/storage';

const SETTINGS_KEY = 'inkbranch_settings_v1';

function detectFallbackTranslator(): (zh: string, en: string) => string {
  let pref: LanguagePref = 'auto';
  try {
    const raw = loadVaultStorage(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { language?: unknown };
      if (parsed.language === 'zh' || parsed.language === 'en' || parsed.language === 'auto') {
        pref = parsed.language;
      }
    }
  } catch {
    // ignore storage read errors inside error boundary
  }
  return createTranslator(resolveLocale(pref));
}

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('InkBranch Render Error:', error, info);
  }

  render() {
    if (this.state.error) {
      const tr = detectFallbackTranslator();
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ background: 'var(--bg-canvas)', color: 'var(--text-ink)' }}
        >
          <div className="paper-elevated rounded-2xl max-w-xl w-full p-6 space-y-3">
            <h2
              className="font-serif-editorial font-bold text-base"
              style={{ color: 'var(--accent-vermilion)' }}
            >
              {tr('页面渲染遇到异常', 'Something went wrong while rendering')}
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '墨枝遇到了未预期的界面错误，你的大纲数据已自动保存，可安全重新加载。',
                'InkBranch encountered an unexpected UI error. Your outline data is preserved and you can safely reload.'
              )}
            </p>
            <pre
              className="text-xs font-mono-code p-3 rounded-xl overflow-auto max-h-64 whitespace-pre-wrap"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {this.state.error.message}
              {'\n'}
              {this.state.error.stack}
            </pre>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {tr('重新加载页面', 'Reload page')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
