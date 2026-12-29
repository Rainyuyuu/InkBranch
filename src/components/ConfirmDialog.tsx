import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useI18n } from '../store/SettingsContext';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export const ConfirmDialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { tr } = useI18n();
  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    const normalized: ConfirmOptions =
      typeof options === 'string' ? { message: options } : options;
    setDialog(normalized);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        settle(false);
      } else if (e.key === 'Enter' && !dialog.danger) {
        // 危险确认弹窗严禁裸 Enter 误触确认；普通确认保留快捷键便利
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag !== 'BUTTON') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          settle(true);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, settle]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          style={{ background: 'rgba(15, 23, 42, 0.42)', backdropFilter: 'blur(4px)' }}
          onClick={() => settle(false)}
          role="alertdialog"
          aria-modal="true"
          aria-label={dialog.title || tr('请确认操作', 'Confirm action')}
        >
          <div
            className="paper-elevated w-full max-w-sm rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{
                  background: dialog.danger ? 'var(--accent-vermilion-soft)' : 'var(--accent-indigo-soft)',
                  color: dialog.danger ? 'var(--accent-vermilion)' : 'var(--accent-indigo)',
                }}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-sm">
                  {dialog.title || tr('请确认操作', 'Confirm action')}
                </h3>
                <p
                  className="text-xs leading-relaxed mt-1.5 whitespace-pre-wrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {dialog.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => settle(false)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-faint)' }}
                aria-label={tr('关闭', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                autoFocus={Boolean(dialog.danger)}
                onClick={() => settle(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
              >
                {dialog.cancelText || tr('取消', 'Cancel')}
              </button>
              <button
                type="button"
                autoFocus={!dialog.danger}
                onClick={() => settle(true)}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition"
                style={{
                  background: dialog.danger ? 'var(--accent-vermilion)' : 'var(--accent-indigo)',
                }}
              >
                {dialog.confirmText || tr('确认', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within ConfirmDialogProvider');
  }
  return ctx;
}
