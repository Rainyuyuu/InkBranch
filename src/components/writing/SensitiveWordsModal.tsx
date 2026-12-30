import React, { useEffect, useMemo, useState } from 'react';
import { FileText, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { getObsidianHost } from '../../lib/hostBridge';
import {
  parseSensitiveWordBank,
  type StoredSensitiveWordBank,
} from '../../lib/webnovelProofread';
import { useI18n } from '../../store/SettingsContext';

export interface SensitiveWordsModalProps {
  open: boolean;
  bank: StoredSensitiveWordBank;
  onClose: () => void;
  onSave: (nextBank: StoredSensitiveWordBank) => void;
}

export const SensitiveWordsModal: React.FC<SensitiveWordsModalProps> = ({
  open,
  bank,
  onClose,
  onSave,
}) => {
  const { tr } = useI18n();
  const [text, setText] = useState(bank.text);
  const [notePath, setNotePath] = useState(bank.notePath);
  const [vaultNotes, setVaultNotes] = useState<{ path: string; basename: string }[]>([]);
  const [loadingNote, setLoadingNote] = useState(false);
  const [loadError, setLoadError] = useState('');

  const obsHost = useMemo(() => (open ? getObsidianHost() : undefined), [open]);

  useEffect(() => {
    if (!open) return;
    setText(bank.text);
    setNotePath(bank.notePath);
    setLoadError('');
    const host = getObsidianHost();
    if (host) {
      try {
        setVaultNotes(host.listMarkdownNotes());
      } catch {
        setVaultNotes([]);
      }
    } else {
      setVaultNotes([]);
    }
  }, [open, bank.text, bank.notePath]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsed = useMemo(() => parseSensitiveWordBank(text), [text]);
  const replaceableCount = useMemo(
    () => parsed.filter((e) => typeof e.replacement === 'string').length,
    [parsed]
  );

  if (!open) return null;

  const handleLoadVaultNote = async (targetPath: string) => {
    setNotePath(targetPath);
    setLoadError('');
    if (!targetPath) return;
    const host = getObsidianHost();
    if (!host?.readVaultNote) {
      setLoadError(
        tr('当前环境不支持读取仓库笔记', 'Reading vault notes is unavailable here')
      );
      return;
    }
    setLoadingNote(true);
    try {
      const content = await host.readVaultNote(targetPath);
      if (content === null) {
        setLoadError(tr('未找到该笔记或无法读取', 'Note not found or unreadable'));
        return;
      }
      setText(content);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : tr('读取笔记失败', 'Failed to read note')
      );
    } finally {
      setLoadingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('敏感词库管理', 'Sensitive word list')}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-lg p-5 space-y-4 border"
        style={{
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-ink)',
        }}
      >
        <div
          className="flex items-center justify-between gap-2 pb-3 border-b"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
            <h3 className="font-serif-editorial text-base font-semibold truncate">
              {tr('发稿敏感词 / 违禁词库', 'Pre-publish Sensitive Words')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={{ color: 'var(--text-faint)' }}
            aria-label={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {tr(
            '仅用于发稿前预检与可选脱敏复制（不自动改动错别字，保留写作手感）。每行一个词；写成「原词 替换词」或「原词 => 替换词」可在复制时一键脱敏。',
            'Checks only sensitive/banned terms before copying prose (typos are intentionally untouched). One term per line; use "term replacement" or "term => replacement" for optional masking on copy.'
          )}
        </p>

        {obsHost?.readVaultNote && (
          <div
            className="rounded-xl p-3 space-y-2 border"
            style={{ background: 'var(--bg-subtle)', borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-medium">
              <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
              <span>{tr('绑定仓库词库笔记（可选）', 'Link a Vault Markdown note (optional)')}</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={notePath}
                onChange={(e) => {
                  void handleLoadVaultNote(e.target.value);
                }}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              >
                <option value="">{tr('（未绑定，仅使用下方本地词表）', '(None — local list below only)')}</option>
                {vaultNotes.map((n) => (
                  <option key={n.path} value={n.path}>
                    {n.basename || n.path}
                  </option>
                ))}
              </select>
              {notePath && (
                <button
                  type="button"
                  disabled={loadingNote}
                  onClick={() => {
                    void handleLoadVaultNote(notePath);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                  title={tr('从仓库笔记重新读取', 'Reload from Vault note')}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingNote ? 'animate-spin' : ''}`} />
                  <span>{tr('刷新', 'Reload')}</span>
                </button>
              )}
            </div>
            {loadError && (
              <p className="text-[11px]" style={{ color: 'var(--accent-vermilion)' }}>
                {loadError}
              </p>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--text-muted)' }}>
              {tr('词表内容（支持 Markdown 标题与列表）', 'Word list (Markdown headings & lists supported)')}
            </span>
            <span className="font-mono-code" style={{ color: 'var(--text-faint)' }}>
              {tr(
                `已解析 ${parsed.length} 词 · 含替换 ${replaceableCount} 词`,
                `${parsed.length} terms · ${replaceableCount} masked`
              )}
            </span>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={9}
            placeholder={tr(
              '# 示例\n某个敏感词\n违禁词 违*词\n旧词 => 新词',
              '# Example\nsome_banned_term\nsensitive_word s***word\nold_term => safe_term'
            )}
            className="w-full px-3 py-2.5 rounded-xl text-xs leading-relaxed font-mono-code outline-none resize-y"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
              minHeight: 168,
            }}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({ text, notePath });
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg text-xs text-white font-medium cursor-pointer transition hover:opacity-90"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('保存词库', 'Save list')}
          </button>
        </div>
      </div>
    </div>
  );
};
