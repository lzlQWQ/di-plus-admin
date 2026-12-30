import type { ReviewTask, ReviewCenter, ReviewKind, ReviewStatus, ReviewResult } from '/@/api/business/srm/review/review-model';
import type { EnumDefinition } from '/@/types/enum';
import type { useUserStore } from '/@/store/modules/system/user';

export const resource = 'srmReview';

const SRM_REVIEW_CENTER_ENUM = {
  DEV: { value: 'DEV', desc: '开发中心', color: 'blue' },
  SUPPLY: { value: 'SUPPLY', desc: '供应链中心', color: 'cyan' },
} satisfies EnumDefinition<ReviewCenter>;
const SRM_REVIEW_KIND_ENUM = {
  FIRST: { value: 'FIRST', desc: '首次评分', color: 'gold' },
  PERIOD: { value: 'PERIOD', desc: '周期复评' },
} satisfies EnumDefinition<ReviewKind>;
const SRM_REVIEW_STATUS_ENUM = {
  PENDING: { value: 'PENDING', desc: '待评分', color: 'gold' },
  APPROVED: { value: 'APPROVED', desc: '已批准', color: 'green' },
  KEPT: { value: 'KEPT', desc: '已保持', color: 'green' },
  FROZEN: { value: 'FROZEN', desc: '已冻结' },
  CANCELLED: { value: 'CANCELLED', desc: '已取消' },
} satisfies EnumDefinition<ReviewStatus>;

export default { SRM_REVIEW_CENTER_ENUM, SRM_REVIEW_KIND_ENUM, SRM_REVIEW_STATUS_ENUM };

export const labels = {
  archiveName: '供方',
  categoryPath: '分类路径',
  center: '评估中心',
  status: '中心状态',
  inApproval: '评分在审',
  kind: '评估类型',
  dueDate: '截止日期',
  overdue: '是否逾期',
  finished: '双中心进度',
  ownerName: '当前维护人',
  receiverName: '提醒接收人',
  unclaimed: '待认领',
  noticeFailed: '提醒失败',
  formalRound: '合作起次',
  periodStart: '周期起始日',
  scoreVersion: '本中心评分版本',
  createTime: '任务创建时间',
  completedTime: '完成时间',
  reason: '保持依据',
} satisfies Partial<Record<keyof ReviewTask, string>>;
export type Field = keyof typeof labels;
export const fields = Object.keys(labels) as Field[];
export const headerFields = ['archiveName', 'categoryPath', 'center', 'kind', 'status', 'periodStart', 'dueDate', 'formalRound', 'createTime'];

export function display(row: ReviewTask, field: Field, view?: (field: string) => boolean) {
  const value = row[field];
  if (value == null) return '—';
  if (field === 'center' && row.center) return SRM_REVIEW_CENTER_ENUM[row.center]?.desc ?? '—';
  if (field === 'kind' && row.kind) return SRM_REVIEW_KIND_ENUM[row.kind]?.desc ?? '—';
  if (field === 'status' && row.status) return SRM_REVIEW_STATUS_ENUM[row.status]?.desc ?? '—';
  if (field === 'finished') {
    if (value) return '已评估';
    if (view && ['peerPending', 'status', 'center'].every(view) && row.peerPending && (row.status === 'APPROVED' || row.status === 'KEPT')) {
      if (row.center === 'DEV') return '待供应链中心评分';
      if (row.center === 'SUPPLY') return '待开发中心评分';
    }
    return '未完成';
  }
  if (typeof value === 'boolean') return value ? '是' : '否';
  return value;
}

type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
export function reviewAccess(user: Access) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:review:query') && user.hasPermission('srm:review:' + action);
  function view(field: string) {
    if (!can('query') || !user.canViewField(resource, field)) return false;
    if (field === 'ownerName' || field === 'receiverName') return user.canViewField('systemUser', 'realName');
    if (field === 'archiveName' || field === 'archiveId')
      return (
        (user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name')) ||
        (user.hasPermission('partner:factory:query') && user.canViewField('partnerFactory', 'name'))
      );
    if (field === 'categoryPath')
      return user.hasPermission('srm:directory:query') && ['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key));
    if (field === 'overdue') return user.canViewField(resource, 'status') && user.canViewField(resource, 'dueDate');
    if (field === 'finished' || field === 'unclaimed') return user.canViewField(resource, 'status');
    return true;
  }
  const hasState = () => ['center', 'status', 'inApproval'].every(view);
  const keep = (batch: boolean) =>
    can(batch ? 'batchKeep' : 'keep') && hasState() && view('kind') && view('reason') && user.canEditField(resource, 'reason');
  const score = () => view('relationId') && hasState() && user.hasPermission('srm:score:query') && user.hasPermission('srm:score:submit');
  const source = () => view('applicationId') && user.hasPermission('srm:score:query') && user.canViewField('srmScore', 'applicationId');
  const keepIssue = (row: ReviewTask) => {
    if (!keep(false)) return '需要保持原评分、中心与任务状态查看权及保持依据填写权限';
    if (row.status !== 'PENDING') return '仅能保持待评任务';
    if (view('kind') && row.kind === 'FIRST') return '首次评分不能保持';
    if (view('inApproval') && row.inApproval) return '评分审批中，不能保持';
    return row.canKeep === true ? '' : '请核对维护人、中心授权、历史评分和保持设置';
  };
  return { can, view, keep, score, source, keepIssue };
}

export function batchIssue(rows: ReviewTask[]) {
  if (rows.length < 2) return '请勾选至少两条待评任务';
  if (rows.length > 100) return '每次最多保持 100 条';
  if (rows.some((row) => row.status !== 'PENDING')) return '请仅勾选待评任务';
  if (rows.every((row) => row.kind === 'FIRST' || row.inApproval)) return '首次评分或审批中的任务均不能保持，请选择未在审的周期复评任务';
  return '';
}

export function keepItem(row: ReviewTask, reason: string) {
  return { id: row.id, version: row.version, reason: reason.trim() };
}

export function keepResults(rows: ReviewTask[], response: ReviewResult[]) {
  const result = new Map(response.map((item) => [item.id, item]));
  return rows.map((row) => ({
    ...row,
    success: result.get(row.id)?.success === true,
    message: result.get(row.id)?.message || (result.get(row.id)?.success ? '保持成功' : '结果未明，请刷新核对'),
  }));
}
