import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';
import { displayDecimal } from '/@/lib/decimal';
import type { SRM_SCORE_CENTER_ENUM, SRM_SCORE_STATUS_ENUM } from '/@/constants/business/srm/score/score-const';

export type Center = keyof typeof SRM_SCORE_CENTER_ENUM;
export type ApplicationStatus = keyof typeof SRM_SCORE_STATUS_ENUM;
export type Decision = Extract<ApplicationStatus, 'APPROVED' | 'RETURNED' | 'REJECTED'>;
export interface ScoreQuery extends PageParamModel {
  archiveId?: Id;
  relationId?: Id;
  center?: Center;
  effectiveGrade?: string;
  keyword?: string;
  categoryName?: string;
  primaryFlag?: boolean;
  ownerId?: Id;
  cooperationState?: string;
  status?: ApplicationStatus;
  mine?: boolean;
  extensionFilter?: string;
}
export interface ScoreItem {
  id?: Id;
  code?: string;
  name?: string;
  center?: Center;
  description?: string;
  weight?: string;
  required?: boolean;
  oldScore?: string | null;
  score?: string | null;
  reason?: string;
  rowExtensions?: Values;
}
interface Result {
  id: Id;
  relationId: Id;
  archiveName?: string;
  categoryName?: string;
  version: number;
  ruleId?: Id;
  devScore?: string;
  supplyScore?: string;
  totalScore?: string;
  effectiveGrade?: string;
  items?: ScoreItem[];
}
export interface Score extends Result {
  archiveId?: Id;
  categoryId?: Id;
  primaryFlag?: boolean;
  ownerName?: string;
  cooperationState?: string;
  devVersion?: number;
  supplyVersion?: number;
  devManual?: boolean;
  supplyManual?: boolean;
  devCoverage?: string;
  supplyCoverage?: string;
  devRemark?: string;
  supplyRemark?: string;
  autoGrade?: string;
  gradeSource?: string;
  gradeReason?: string;
  effectiveTime?: string;
  applicationId?: Id;
  operation?: string;
  allowedCenters?: Center[];
  pendingCenters?: Center[];
}
export interface Application extends Result {
  applicationType?: 'FIRST' | 'REVIEW';
  applicationNo?: string;
  applicantName?: string;
  departmentName?: string;
  approverName?: string;
  createTime?: string;
  decisionTime?: string;
  center?: Center;
  centerVersion?: number;
  otherVersion?: number;
  remark?: string;
  status?: ApplicationStatus;
  opinion?: string;
  currentDevScore?: string;
  currentSupplyScore?: string;
  currentTotalScore?: string;
  currentGrade?: string;
  currentOtherVersion?: number;
  currentVersion?: number;
  needConfirm?: boolean;
  canApprove?: boolean;
  /** 仅评分申请详情返回，可退回或驳回，不代表可批准。 */
  canReturnOrReject?: boolean;
  canWithdraw?: boolean;
  canReassign?: boolean;
  extensions?: Values;
}
export interface ScoreDraft {
  relationId: Id;
  version: number;
  center: Center;
  ruleId: Id;
  remark?: string;
  items: { code: string; score: string | null; reason?: string; rowExtensions?: Values }[];
  extensions?: Values;
}
export interface Withdrawal {
  id: Id;
  version: number;
  opinion: string;
}
export interface Approval extends Withdrawal {
  decision: Decision;
  confirmVersion?: number;
}

export function scoreDraftItems(row: Score, center: Center): ScoreItem[] {
  const manual = center === 'DEV' ? row.devManual : row.supplyManual;
  return (row.items ?? [])
    .filter((item) => item.center === center)
    .map(({ code, name, weight, description, required, score }) => ({
      code,
      name,
      weight,
      description,
      required,
      center,
      oldScore: score,
      score: manual && score != null ? displayDecimal(score) : undefined,
    }));
}
export function validScore(value: string) {
  return /^(?:[0-9](?:\.\d)?|10(?:\.0)?)$/.test(value);
}
export function scoreError(item: ScoreItem, manual: boolean) {
  const value = item.score?.trim() || '';
  if (!value && (item.center === 'DEV' || item.required)) return '请填写分值';
  if (value && !validScore(value)) return '请输入 0 至 10 分，最多一位小数';
  if (manual && (value ? displayDecimal(value) : '') !== (item.oldScore == null ? '' : displayDecimal(item.oldScore)) && !item.reason?.trim())
    return '改分请逐项说明原因';
}
// 仅解释单项贡献，申报的分数、等级和门槛判断以服务端试算为准。
export function contribution(item: ScoreItem, rows: ScoreItem[]) {
  if (item.weight == null || !item.score || !validScore(item.score)) return '—';
  const scored = rows.filter((x) => x.center === item.center && x.score != null && x.score !== '');
  if (scored.some((x) => x.weight == null || !validScore(x.score!))) return '—';
  const weight = scored.reduce((sum, x) => sum.plus(x.weight!), new Decimal(0));
  return weight.isZero() ? '—' : new Decimal(item.score).times(item.weight).div(weight).toDecimalPlaces(3).toString();
}
