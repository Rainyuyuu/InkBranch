import React from 'react';
import type { Point2D } from '../../types/novel';
import {
  markerIdForColor,
  type RenderedCharEdge,
  type RenderedFactionEdge,
} from './characterGraphShared';

export interface CharacterGraphEdgePathsProps {
  arrowColors: string[];
  renderedFactionEdges: RenderedFactionEdge[];
  renderedCharEdges: RenderedCharEdge[];
  focusActive: boolean;
  onSelectFactionRel: (relId: string) => void;
  onSelectCharRel: (relId: string) => void;
  connectSourceId: string | null;
  connectStartPoint: Point2D | null;
  cursorWorld: Point2D | null;
}

export const CharacterGraphEdgePaths: React.FC<CharacterGraphEdgePathsProps> = ({
  arrowColors,
  renderedFactionEdges,
  renderedCharEdges,
  focusActive,
  onSelectFactionRel,
  onSelectCharRel,
  connectSourceId,
  connectStartPoint,
  cursorWorld,
}) => {
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
      {arrowColors.length > 0 && (
        <defs>
          {arrowColors.map((col) => (
            <marker
              key={col}
              id={markerIdForColor(col)}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={col} />
            </marker>
          ))}
        </defs>
      )}
      {/* Faction edges */}
      {renderedFactionEdges.map(({ rel, lineColor, pathD, isSel, isHighlighted }) => {
        const dimmed = focusActive && !isHighlighted;
        return (
          <g
            key={`fedge-${rel.id}`}
            data-graph-edge="1"
            className="pointer-events-auto cursor-pointer transition-opacity duration-200"
            style={{ opacity: dimmed ? 0.16 : 1 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectFactionRel(rel.id);
            }}
          >
            <path d={pathD} fill="none" stroke="transparent" strokeWidth={18} />
            <path
              d={pathD}
              fill="none"
              stroke={lineColor}
              strokeWidth={isSel ? 4.2 : 3}
              strokeDasharray={rel.dashed ? '9 6' : undefined}
              markerEnd={rel.directed ? `url(#${markerIdForColor(lineColor)})` : undefined}
              opacity={isSel ? 1 : 0.72}
            />
          </g>
        );
      })}

      {/* Character edges */}
      {renderedCharEdges.map(({ rel, lineColor, pathD, isSel, isHighlighted }) => {
        const dimmed = focusActive && !isHighlighted;
        return (
          <g
            key={`cedge-${rel.id}`}
            data-graph-edge="1"
            className="pointer-events-auto cursor-pointer transition-opacity duration-200"
            style={{ opacity: dimmed ? 0.16 : 1 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCharRel(rel.id);
            }}
          >
            <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
            <path
              d={pathD}
              fill="none"
              stroke={lineColor}
              strokeWidth={isSel ? 3.2 : 2}
              strokeDasharray={rel.dashed ? '6 4' : undefined}
              markerEnd={rel.directed ? `url(#${markerIdForColor(lineColor)})` : undefined}
              opacity={isSel ? 1 : 0.85}
            />
          </g>
        );
      })}

      {/* Live rubber-band preview line while dragging a character port */}
      {connectSourceId && connectStartPoint && cursorWorld && (
        <line
          x1={connectStartPoint.x}
          y1={connectStartPoint.y}
          x2={cursorWorld.x}
          y2={cursorWorld.y}
          stroke="var(--accent-indigo)"
          strokeWidth={2.5}
          strokeDasharray="6 4"
          opacity={0.9}
        />
      )}
    </svg>
  );
};

export interface CharacterGraphEdgeLabelsProps {
  renderedCharEdges: RenderedCharEdge[];
  renderedFactionEdges: RenderedFactionEdge[];
  focusActive: boolean;
  onSelectCharRel: (relId: string) => void;
  onSelectFactionRel: (relId: string) => void;
}

export const CharacterGraphEdgeLabels: React.FC<CharacterGraphEdgeLabelsProps> = ({
  renderedCharEdges,
  renderedFactionEdges,
  focusActive,
  onSelectCharRel,
  onSelectFactionRel,
}) => {
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
      {renderedCharEdges.map(
        ({ rel, stageCount, changedAtStep, lineColor, labelX, labelY, isSel, isHighlighted }) => {
          if (!rel.label) return null;
          const dimmed = focusActive && !isHighlighted;
          const text = stageCount > 0 ? `${rel.label} ⇄${stageCount}` : rel.label;
          const halfW = text.length * 6 + 12;
          return (
            <g
              key={`clbl-${rel.id}`}
              data-graph-edge="1"
              transform={`translate(${labelX}, ${labelY})`}
              className="pointer-events-auto cursor-pointer transition-opacity duration-200"
              style={{ opacity: dimmed ? 0.16 : 1 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCharRel(rel.id);
              }}
            >
              <rect
                x={-halfW}
                y={-11}
                width={halfW * 2}
                height={22}
                rx={11}
                fill={changedAtStep ? 'var(--accent-amber-soft)' : 'var(--bg-elevated)'}
                stroke={
                  changedAtStep
                    ? 'var(--accent-amber)'
                    : isSel
                      ? lineColor
                      : 'var(--border-ink)'
                }
                strokeWidth={changedAtStep || isSel ? 1.8 : 1}
              />
              <text
                textAnchor="middle"
                dy="4"
                fontSize="11"
                fill={changedAtStep ? 'var(--accent-amber)' : 'var(--text-ink)'}
                fontWeight={changedAtStep ? '600' : '500'}
              >
                {text}
              </text>
            </g>
          );
        }
      )}

      {renderedFactionEdges.map(
        ({ rel, stageCount, changedAtStep, lineColor, labelX, labelY, isSel, isHighlighted }) => {
          if (!rel.label) return null;
          const dimmed = focusActive && !isHighlighted;
          const text = stageCount > 0 ? `⚔ ${rel.label} ⇄${stageCount}` : `⚔ ${rel.label}`;
          const halfW = Math.max(32, text.length * 6 + 10);
          return (
            <g
              key={`flbl-${rel.id}`}
              data-graph-edge="1"
              transform={`translate(${labelX}, ${labelY})`}
              className="pointer-events-auto cursor-pointer transition-opacity duration-200"
              style={{ opacity: dimmed ? 0.16 : 1 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectFactionRel(rel.id);
              }}
            >
              <rect
                x={-halfW}
                y={-12}
                width={halfW * 2}
                height={24}
                rx={6}
                fill={lineColor}
                stroke={
                  changedAtStep
                    ? 'var(--accent-amber)'
                    : isSel
                      ? 'var(--text-ink)'
                      : 'var(--bg-elevated)'
                }
                strokeWidth={changedAtStep || isSel ? 2.2 : 1.5}
              />
              <text
                textAnchor="middle"
                dy="4"
                fontSize="11"
                fill="#FFFFFF"
                fontWeight="600"
              >
                {text}
              </text>
            </g>
          );
        }
      )}
    </svg>
  );
};
