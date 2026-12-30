import type { Id } from '/@/types/id';
import type { useUserStore } from '/@/store/modules/system/user';
import type { ChangeInput, RelationAction, RelationChangeVO, RelationState, RelationVO } from '/@/api/business/srm/relation/relation-model';
import { SRM_RELATION_ACTION_ENUM } from '/@/constants/business/srm/relation/relation-const';

type Access = Pick<ReturnType<typeof useUserStore>, 'id' | 'hasPermission' | 'canViewField' | 'canEditField'>;
export const canSeePath = (user: Access) =>
  user.hasPermission('srm:directory:query') && ['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key));
export const canQueryDirectory = (user: Access) => canSeePath(user) && user.canViewField('srmDirectory', 'enabled');
export const canSeeGrade = (user: Access) => user.hasPermission('srm:score:query') && user.canViewField('srmScore', 'effectiveGrade');
export function canReference(user: Access, type?: 'SUPPLIER' | 'FACTORY', code = false) {
  return (
    (type !== 'FACTORY' &&
      user.hasPermission('partner:supplier:query') &&
      user.canViewField('partnerSupplier', 'name') &&
      (!code || user.canViewField('partnerSupplier', 'code'))) ||
    (type !== 'SUPPLIER' && user.hasPermission('partner:factory:query') && ['name', 'code'].every((key) => user.canViewField('partnerFactory', key)))
  );
}
export const canSelectUser = (user: Access) => user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
export const canAct = (user: Access, action: RelationAction) =>
  user.hasPermission('srm:relation:query') && user.hasPermission('srm:relation:' + action.toLowerCase());

export function relationActions(user: Access, row?: RelationVO) {
  return Object.values(SRM_RELATION_ACTION_ENUM)
    .filter((item) => canAct(user, item.value))
    .map((item) => ({ ...item, issue: actionIssue(user, item.value, row) }));
}

const targetFields: Record<RelationAction, string> = {
  ADD: 'categoryId',
  PRIMARY: 'primaryFlag',
  STATE: 'cooperationState',
  TRANSFER: 'ownerId',
  REMOVE: 'enabled',
  RESTORE: 'enabled',
};
const createFields: Record<string, string> = {
  archiveId: '供方',
  action: '变更类型',
  relationId: '原组合',
  categoryIds: '追加分类',
  reason: '申请原因',
  targetState: '目标状态',
  targetOwnerId: '接手人',
  replacementId: '替代主要分类',
};

// 评分档案的快捷入口也要按组合变更权限判断。关联状态和维护人由组合详情再核实。
export function relationEntryIssue(user: Access, action: RelationAction, primaryFlag?: boolean) {
  if (!canAct(user, action)) return '缺少操作权限';
  const missing = ['action', 'archiveId', 'reason', action === 'ADD' ? 'categoryIds' : 'relationId'];
  if (action === 'STATE') missing.push('targetState');
  if (action === 'TRANSFER') missing.push('targetOwnerId');
  if (action === 'REMOVE' && primaryFlag) missing.push('replacementId');
  const denied = missing.filter((key) => !user.canEditField('srmRelationChangeCreate', key)).map((key) => createFields[key]);
  if (denied.length) return '缺少新增填写权限（' + denied.join('、') + '）';
  if (
    !user.canEditField('srmRelation', targetFields[action]) ||
    (action === 'REMOVE' && primaryFlag && !user.canEditField('srmRelation', 'primaryFlag'))
  )
    return '缺少对应组合字段修改权限';
  if (!user.canViewField('srmRelation', 'archiveId') || !canReference(user)) return '无权查看供方';
  if (!canSeePath(user) || !user.canViewField('srmRelation', 'categoryId')) return '请检查供货分类和路径查看权限';
  if (action === 'ADD') return canQueryDirectory(user) ? '' : '请检查分类目录查看权限';
  if (!user.canViewField('srmRelation', 'enabled')) return '无法核对关联状态';
  if (action === 'PRIMARY' && !user.canViewField('srmRelation', 'primaryFlag')) return '无法核对主要分类';
  if (action === 'PRIMARY' && primaryFlag === true) return '当前已是主要分类';
  if (action === 'TRANSFER' && !canSelectUser(user)) return '请检查员工查询和姓名权限';
  return '';
}

export function actionIssue(user: Access, action: RelationAction, row?: RelationVO) {
  if (!row) return canAct(user, action) ? '请选中一条供货组合' : '缺少操作权限';
  const issue = relationEntryIssue(user, action, row.primaryFlag);
  if (issue) return issue;
  if (!row.archiveId) return '无权查看供方';
  if (action === 'ADD') return '';
  if (row.enabled == null) return '无法核对关联状态';
  if (action === 'RESTORE') return row.enabled ? '只能恢复已解除的关联' : '';
  if (!row.enabled) return '请先恢复关联';
  if (action === 'STATE' && row.ownerId && row.ownerId !== user.id && !row.adminTrial) return '仅当前分类维护人可发起合作状态变更';
  if (action === 'PRIMARY' && row.primaryFlag !== false) return '请选中其他分类';
  if (action === 'REMOVE' && (row.primaryFlag == null || !user.canViewField('srmRelation', 'primaryFlag'))) return '无法核对主要分类';
  if (action === 'TRANSFER') {
    if (row.ownerId !== user.id && !user.hasPermission('srm:relation:delegate')) {
      return '仅现任维护人可移交，原维护人离职需主管代发权限';
    }
  }
  return '';
}

export function canPromote(user: Access, row: RelationVO) {
  return (
    row.enabled === true &&
    row.primaryFlag === false &&
    canAct(user, 'PRIMARY') &&
    user.canViewField('srmRelation', 'primaryFlag') &&
    user.canEditField('srmRelation', 'primaryFlag') &&
    user.canEditField('srmRelationChangeCreate', 'replacementId')
  );
}

export function canDecide(user: Access, row: RelationChangeVO) {
  return (
    row.canDecide === true &&
    row.status === 'PENDING' &&
    !!row.action &&
    user.hasPermission('srm:relation:query') &&
    user.hasPermission('srm:relation:' + (row.action === 'TRANSFER' ? 'accept' : 'approve')) &&
    canSeePath(user) &&
    canReference(user) &&
    ['action', 'status', 'archiveId', 'categoryIds', 'reason'].every((key) => user.canViewField('srmRelationChange', key)) &&
    (row.action !== 'STATE' || user.canViewField('srmRelationChange', 'targetState')) &&
    (!row.replacementId || (user.canViewField('srmRelationChange', 'replacementId') && user.canViewField('srmRelation', 'primaryFlag'))) &&
    (row.action !== 'TRANSFER' || user.canViewField('srmRelationChange', 'targetOwnerId')) &&
    user.canEditField('srmRelationChange', 'opinion')
  );
}

export interface ChangeDraft {
  reason?: string;
  categoryIds?: Id[];
  targetState?: RelationState;
  promotePrimary?: boolean;
  targetOwnerId?: Id;
  replacementId?: Id;
  attachmentId?: Id;
  confirmed?: boolean;
}

// 送审只携带本动作需要的字段，避免把列表上的结果值或上一次操作的控件带回。
export function buildChange(user: Access, action: RelationAction, row: RelationVO, draft: ChangeDraft, siblings: RelationVO[]): ChangeInput | string {
  const issue = actionIssue(user, action, row);
  if (issue || !row.archiveId) return issue || '缺少供方';
  const reason = draft.reason?.trim();
  if (!reason) return '请填写申请原因';
  const body: ChangeInput = { archiveId: row.archiveId, action, reason };
  if (draft.attachmentId && user.hasPermission('support:file:upload') && user.canEditField('srmRelationChangeCreate', 'attachmentId'))
    body.attachmentId = draft.attachmentId;
  if (action === 'ADD') {
    if (!draft.categoryIds?.length) return '请至少选择一个分类';
    if (draft.categoryIds.length > 50) return '一次最多追加 50 个分类';
    if (siblings.some((other) => other.categoryId && draft.categoryIds?.includes(other.categoryId)))
      return '分类已经关联或曾经解除，请核对历史后选择恢复';
    body.categoryIds = [...new Set(draft.categoryIds)];
    return body;
  }
  body.relationId = row.id;
  body.version = row.version;
  if (action === 'REMOVE' && row.primaryFlag) {
    if (
      !siblings.some(
        (other) =>
          other.id === draft.replacementId && other.id !== row.id && other.archiveId === row.archiveId && other.enabled && other.primaryFlag === false
      )
    )
      return '解除主要分类时必须同时指定同档其他有效分类';
    body.replacementId = draft.replacementId;
  } else if (action === 'STATE') {
    const target = draft.targetState ?? (draft.promotePrimary ? row.cooperationState : undefined);
    if (!target || (!draft.promotePrimary && target === row.cooperationState)) return '请选择不同的目标状态';
    body.targetState = target;
    if (draft.promotePrimary) {
      if (!canPromote(user, row)) return '无法同时设为主要分类，请检查分类属性和切主权限';
      body.replacementId = row.id;
    }
  } else if (action === 'TRANSFER') {
    if (!draft.targetOwnerId || draft.targetOwnerId === row.ownerId || (draft.targetOwnerId === user.id && !row.adminTrial)) return '请选择其他接手人';
    body.targetOwnerId = draft.targetOwnerId;
  } else if (action === 'RESTORE' && !draft.confirmed) return '请先核对历史值并确认恢复';
  return body;
}
