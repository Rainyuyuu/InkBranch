import type { GitCommit } from '../types/novel';
import { DAG_LANE_COLORS } from './storyConstants';

export interface DagNodeLayout {
  commit: GitCommit;
  row: number;
  lane: number;
  color: string;
}

export interface DagLayoutResult {
  nodes: DagNodeLayout[];
  maxLane: number;
  nodeMap: Map<string, DagNodeLayout>;
}

/**
 * 将按拓扑序排列的 GitCommit 列表分配到可视化 DAG 泳道（lane）与颜色。
 */
export function layoutDag(commits: GitCommit[]): DagLayoutResult {
  const laneOwner: (string | null)[] = [];
  const nodes: DagNodeLayout[] = [];
  const nodeMap = new Map<string, DagNodeLayout>();

  for (let row = 0; row < commits.length; row++) {
    const c = commits[row];
    let lane = laneOwner.indexOf(c.hash);
    if (lane === -1) {
      lane = laneOwner.indexOf(null);
      if (lane === -1) {
        lane = laneOwner.length;
        laneOwner.push(c.hash);
      } else {
        laneOwner[lane] = c.hash;
      }
    }

    for (let i = 0; i < laneOwner.length; i++) {
      if (i !== lane && laneOwner[i] === c.hash) laneOwner[i] = null;
    }

    const layout: DagNodeLayout = {
      commit: c,
      row,
      lane,
      color: DAG_LANE_COLORS[lane % DAG_LANE_COLORS.length],
    };
    nodes.push(layout);
    nodeMap.set(c.hash, layout);

    if (c.parents.length === 0) {
      laneOwner[lane] = null;
    } else {
      laneOwner[lane] = c.parents[0];
      for (let pIdx = 1; pIdx < c.parents.length; pIdx++) {
        const pHash = c.parents[pIdx];
        if (!laneOwner.includes(pHash)) {
          const free = laneOwner.indexOf(null);
          if (free !== -1) laneOwner[free] = pHash;
          else laneOwner.push(pHash);
        }
      }
    }
  }

  const maxLane = nodes.reduce((m, n) => Math.max(m, n.lane), 0);
  return { nodes, maxLane, nodeMap };
}
