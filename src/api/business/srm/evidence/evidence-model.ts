import type { Id } from '/@/types/id';

export type EvidenceKind = 'SAMPLE' | 'DELIVERY' | 'QUALITY' | 'PRICE' | 'PURCHASE' | 'COOPERATION' | 'FINANCE';

export interface EvidenceQuery {
  relationId: Id;
  dateStart: string;
  dateEnd: string;
}

export interface EvidenceRow {
  id: Id;
  source?: string;
  sourceKind?: string;
  sourceId?: Id;
  sourceNo?: string;
  businessDate?: string;
  itemName?: string;
  detail?: string;
}

export interface EvidenceGroup {
  kind: EvidenceKind;
  title: string;
  cutoff?: string;
  sampleCount?: number | null;
  summary?: string;
  exclusion?: string;
  rows?: EvidenceRow[];
}

// 项目仅决定首个页签，用户仍可核对其他依据。统计值不参与填分。
export const itemEvidence: Record<string, EvidenceKind> = {
  ypjq: 'SAMPLE',
  sjjg: 'PRICE',
  pz: 'SAMPLE',
  kfnl: 'SAMPLE',
  zl: 'QUALITY',
  jq: 'DELIVERY',
  scjg: 'PRICE',
  cnbz: 'COOPERATION',
  xyph: 'PURCHASE',
  sclhx: 'PURCHASE',
};
