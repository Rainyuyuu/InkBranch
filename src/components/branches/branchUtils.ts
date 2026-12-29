import type { BranchEvaluation } from '../../types/novel';

export function normalizeEval(
  branchName: string,
  raw?: Partial<BranchEvaluation> & { verdict?: string }
): BranchEvaluation {
  return {
    branchName,
    tagline: raw?.tagline ?? '',
    authorNote: raw?.authorNote ?? raw?.verdict ?? '',
    updatedAt: raw?.updatedAt ?? new Date().toISOString(),
  };
}
