import React from 'react';
import { Trash2, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { CanvasFrame } from '../../types/novel';
import { useContextMenu } from '../ContextMenu';
import type { DraggingFrameState } from './useCanvasInteraction';

export interface CanvasFramesLayerProps {
  frames: CanvasFrame[];
  selectedFrameId: string | null;
  draggingFrame: DraggingFrameState | null;
  dimmedFrameIds?: ReadonlySet<string>;
  onSelectFrame: (frameId: string | null) => void;
  onUpdateFrame: (frameId: string, patch: Partial<CanvasFrame>) => void;
  onDeleteFrame: (frameId: string) => void;
  onFrameMovePointerDown: (e: React.PointerEvent, frame: CanvasFrame) => void;
  onFrameResizePointerDown: (e: React.PointerEvent, frame: CanvasFrame) => void;
}

export const CanvasFramesLayer: React.FC<CanvasFramesLayerProps> = ({
  frames,
  selectedFrameId,
  draggingFrame,
  dimmedFrameIds,
  onSelectFrame,
  onUpdateFrame,
  onDeleteFrame,
  onFrameMovePointerDown,
  onFrameResizePointerDown,
}) => {
  const { tr } = useI18n();
  const { openContextMenu } = useContextMenu();

  return (
    <>
      {frames.map((frame) => {
        const isSelFrame = selectedFrameId === frame.id;
        const isDimmedFrame = dimmedFrameIds?.has(frame.id) ?? false;
        const isThisDragging = draggingFrame?.id === frame.id;
        const effX =
          isThisDragging && draggingFrame.mode === 'move'
            ? draggingFrame.origFrame.x + draggingFrame.dx
            : frame.x;
        const effY =
          isThisDragging && draggingFrame.mode === 'move'
            ? draggingFrame.origFrame.y + draggingFrame.dy
            : frame.y;
        const effW =
          isThisDragging && draggingFrame.mode === 'resize'
            ? Math.max(240, draggingFrame.origFrame.width + draggingFrame.dx)
            : frame.width;
        const effH =
          isThisDragging && draggingFrame.mode === 'resize'
            ? Math.max(180, draggingFrame.origFrame.height + draggingFrame.dy)
            : frame.height;

        return (
          <div
            key={frame.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectFrame(frame.id);
            }}
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  {
                    label: tr('删除分组框（保留框内场景）', 'Delete frame (keep scenes)'),
                    danger: true,
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    onClick: () => {
                      onDeleteFrame(frame.id);
                      if (selectedFrameId === frame.id) {
                        onSelectFrame(null);
                      }
                    },
                  },
                ],
                tr(`分组框：${frame.title}`, `Frame: ${frame.title}`)
              )
            }
            className="absolute rounded-2xl z-0"
            style={{
              left: effX,
              top: effY,
              width: effW,
              height: effH,
              opacity: isDimmedFrame ? 0.3 : 1,
              transition: 'opacity 160ms ease',
              background: `color-mix(in srgb, ${frame.color} 7%, transparent)`,
              border: isSelFrame ? `2px solid ${frame.color}` : `1.5px dashed ${frame.color}`,
            }}
          >
            {/* Frame Draggable Title Header */}
            <div
              onPointerDown={(e) => onFrameMovePointerDown(e, frame)}
              className="px-3 py-2 flex items-center justify-between gap-2 cursor-move rounded-t-2xl"
              style={{
                background: `color-mix(in srgb, ${frame.color} 14%, transparent)`,
              }}
              title={tr(
                '拖拽此栏可连同框内所有场景一起平移',
                'Drag header to move the frame along with enclosed scenes'
              )}
            >
              <input
                value={frame.title}
                onChange={(e) => onUpdateFrame(frame.id, { title: e.target.value })}
                className="font-serif-editorial font-semibold text-xs bg-transparent outline-none flex-1 min-w-0 border-0 shadow-none"
                style={{ color: `color-mix(in srgb, ${frame.color} 58%, var(--text-ink))` }}
              />
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="color"
                  value={frame.color}
                  onChange={(e) => onUpdateFrame(frame.id, { color: e.target.value })}
                  className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
                  title={tr('修改分组框颜色', 'Change frame color')}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteFrame(frame.id);
                    onSelectFrame(null);
                  }}
                  className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                  style={{ color: frame.color }}
                  title={tr('删除分组框（场景卡保留）', 'Delete frame (scenes kept)')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Resize Corner Handle */}
            <div
              onPointerDown={(e) => onFrameResizePointerDown(e, frame)}
              className="absolute right-1 bottom-1 w-6 h-6 cursor-nwse-resize rounded-br-xl flex items-end justify-end p-1 opacity-70 hover:opacity-100"
              title={tr('拖拽调整分组框大小', 'Drag to resize frame')}
            >
              <span
                className="w-2.5 h-2.5 border-r-2 border-b-2 rounded-br"
                style={{ borderColor: frame.color }}
              />
            </div>
          </div>
        );
      })}
    </>
  );
};
