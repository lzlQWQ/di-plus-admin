import { describe, expect, it, vi } from 'vitest';
import type { RelationVO } from '/@/api/business/srm/relation/relation-model';
import { actionIssue, buildChange, canDecide } from '/@/views/business/srm/relation/change';
import { relationApi } from '/@/api/business/srm/relation/relation-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));

const primary: RelationVO = {
  id: '9223372036854775807',
  archiveId: '990',
  categoryId: '1',
  primaryFlag: true,
  version: 0,
  enabled: true,
  cooperationState: 'PAUSED',
  ownerId: '15',
};
const other: RelationVO = { ...primary, id: '9223372036854775806', categoryId: '2', primaryFlag: false };
const removed: RelationVO = { ...other, id: '10', enabled: false, categoryId: '3' };
const draft = { reason: '  业务调整  ', replacementId: other.id };
function grants(...denied: string[]) {
  const allowed = (resource: string, key: string) => !denied.includes(resource + '.' + key);
  return { id: '15', canViewField: allowed, canEditField: allowed, hasPermission: (code: string) => !denied.includes(code) };
}
describe('组合变更与交接', () => {
  it('解除唯一主要组合或跨档替换均被阻止，保留原版本零和大整数标识', () => {
    for (const list of [[primary], [primary, removed], [primary, { ...other, archiveId: '1' }]]) {
      expect(buildChange(grants(), 'REMOVE', primary, draft, list)).toContain('必须同时指定');
    }
    expect(buildChange(grants(), 'REMOVE', primary, draft, [primary, other])).toEqual({
      action: 'REMOVE',
      archiveId: '990',
      relationId: primary.id,
      version: 0,
      replacementId: other.id,
      reason: '业务调整',
    });
  });
  it('不允许对未授权主次和缺失关联状态使用默认值', () => {
    expect(actionIssue(grants(), 'PRIMARY', { ...other, primaryFlag: undefined })).toBeTruthy();
    expect(actionIssue(grants(), 'RESTORE', { ...removed, enabled: undefined })).toBeTruthy();
    expect(actionIssue(grants('srmRelation.primaryFlag'), 'REMOVE', primary)).toBeTruthy();
    expect(actionIssue(grants('srmRelationChangeCreate.targetState'), 'STATE', other)).toContain('目标状态');
  });
  it('追加去重且不复用已解除关系，恢复需另行确认', () => {
    const selected = [primary, other, removed];
    expect(buildChange(grants(), 'ADD', primary, { ...draft, categoryIds: ['3'] }, selected)).toContain('核对历史');
    expect(buildChange(grants(), 'ADD', primary, { ...draft, categoryIds: ['4', '5', '4'] }, selected)).toEqual({
      action: 'ADD',
      archiveId: '990',
      reason: '业务调整',
      categoryIds: ['4', '5'],
    });
    expect(buildChange(grants(), 'RESTORE', removed, draft, [])).toContain('确认恢复');
    expect(buildChange(grants(), 'RESTORE', removed, { ...draft, confirmed: true }, [])).toEqual({
      action: 'RESTORE',
      archiveId: '990',
      relationId: '10',
      reason: '业务调整',
      version: 0,
    });
  });
  it('状态变更限定本分类维护人，开发演练可发起但不能跳过操作权限', () => {
    const assigned = { ...primary, ownerId: '29' };
    expect(actionIssue(grants(), 'STATE', assigned)).toContain('当前分类维护人');
    expect(actionIssue(grants(), 'STATE', { ...assigned, adminTrial: true })).toBe('');
    expect(actionIssue(grants('srm:relation:state'), 'STATE', { ...assigned, adminTrial: true })).toContain('操作权限');
  });
  it('合作状态仅在明确申请时同时转主，目标只能是当前其他分类，不能越权或盲审', () => {
    const form = { reason: '恢复合作', targetState: 'FORMAL', promotePrimary: true, replacementId: '999' } as const;
    expect(buildChange(grants(), 'STATE', other, form, [])).toEqual({
      action: 'STATE',
      archiveId: other.archiveId,
      relationId: other.id,
      replacementId: other.id,
      version: 0,
      reason: form.reason,
      targetState: 'FORMAL',
    });
    for (const permission of ['srm:relation:primary', 'srmRelation.primaryFlag', 'srmRelationChangeCreate.replacementId']) {
      expect(buildChange(grants(permission), 'STATE', other, form, [])).toContain('切主权限');
    }
    expect(buildChange(grants(), 'STATE', primary, form, [])).toContain('切主权限');
    expect(buildChange(grants(), 'STATE', other, { reason: '仅切主', promotePrimary: true }, [])).toMatchObject({
      replacementId: other.id,
      targetState: other.cooperationState,
    });
    const pending = { id: '5', version: 0, action: 'STATE', status: 'PENDING', canDecide: true, replacementId: other.id } as const;
    expect(canDecide(grants(), pending)).toBe(true);
    expect(canDecide(grants('srmRelationChange.replacementId'), pending)).toBe(false);
    expect(canDecide(grants('srmRelation.primaryFlag'), pending)).toBe(false);
  });
  it('状态变更只发送本次必要字段，撤权后不夹带附件', () => {
    expect(buildChange(grants(), 'STATE', primary, { ...draft, targetState: 'PAUSED' }, [])).toContain('不同');
    expect(
      buildChange(
        grants('srmRelationChangeCreate.attachmentId'),
        'STATE',
        primary,
        { ...draft, targetState: 'ELIMINATED', attachmentId: '20', targetOwnerId: '90' },
        []
      )
    ).toEqual({
      action: 'STATE',
      archiveId: '990',
      relationId: primary.id,
      reason: '业务调整',
      version: 0,
      targetState: 'ELIMINATED',
    });
  });
  it('原维护人、主管代发和接手人权限彼此独立', () => {
    expect(actionIssue(grants('srm:relation:delegate'), 'TRANSFER', primary)).toBe('');
    expect(actionIssue(grants('srm:relation:delegate'), 'TRANSFER', { ...primary, ownerId: '2' })).toContain('代发');
    expect(buildChange(grants(), 'TRANSFER', primary, { ...draft, targetOwnerId: '15' }, [])).toContain('其他接手人');
    const pending = { id: '7', version: 0, canDecide: true, status: 'PENDING', action: 'TRANSFER' } as const;
    expect(canDecide(grants('srm:relation:approve'), pending)).toBe(true);
    expect(canDecide(grants('srm:relation:accept'), pending)).toBe(false);
    expect(canDecide(grants('srmRelationChange.opinion'), pending)).toBe(false);
    expect(canDecide(grants(), { ...pending, status: 'APPROVED' })).toBe(false);
    expect(canDecide(grants(), { ...pending, canDecide: false })).toBe(false);
  });
  it('六类申请独立授权，接手不走普通审批', () => {
    const routes = { ADD: 'addition', PRIMARY: 'primary', REMOVE: 'removal', RESTORE: 'restoration', STATE: 'state', TRANSFER: 'transfer' } as const;
    for (const action of Object.keys(routes) as (keyof typeof routes)[]) {
      const input = { archiveId: '1', action, reason: '测试' };
      relationApi.apply(input, {});
      expect(postRequest).toHaveBeenLastCalledWith('/admin/srm/relation/changes/' + routes[action], input, {});
    }
    const input = { id: '3', version: 0, decision: 'APPROVED', opinion: '已确认' } as const;
    relationApi.accept(input, {});
    expect(putRequest).toHaveBeenLastCalledWith('/admin/srm/relation/acceptance', input, {});
    relationApi.decide(input, {});
    expect(putRequest).toHaveBeenLastCalledWith('/admin/srm/relation/decision', input, {});
  });
  it('开发演练允许接手其他维护人的组合，仍核对代发权限并且不向后端提交演练标识', () => {
    const assigned = { ...primary, ownerId: '28' };
    const transfer = { reason: '交接演练', targetOwnerId: '15' };
    expect(buildChange(grants(), 'TRANSFER', assigned, transfer, [])).toContain('其他接手人');
    const trial = { ...assigned, adminTrial: true };
    expect(buildChange(grants('srm:relation:delegate'), 'TRANSFER', trial, transfer, [])).toContain('主管代发');
    expect(buildChange(grants(), 'TRANSFER', trial, transfer, [])).toEqual({
      ...transfer,
      action: 'TRANSFER',
      archiveId: trial.archiveId,
      relationId: trial.id,
      version: 0,
    });
    expect(buildChange(grants(), 'TRANSFER', trial, { ...transfer, targetOwnerId: trial.ownerId }, [])).toContain('其他接手人');
  });
  it('查看附件按申请定位，不发送文件键', async () => {
    const data = new Blob(['test'], { type: 'application/pdf' });
    vi.mocked(getRequest).mockResolvedValueOnce({ data } as Awaited<ReturnType<typeof getRequest>>);
    expect(await relationApi.attachment('93', {})).toBe(data);
    expect(getRequest).toHaveBeenCalledExactlyOnceWith('/admin/srm/relation/changes/93/attachment', undefined, { responseType: 'blob' });
  });
  it('目录或申请关键字段不可见时禁止盲审', () => {
    const pending = { id: '7', version: 0, canDecide: true, status: 'PENDING', action: 'STATE' } as const;
    for (const denied of ['srm:directory:query', 'srmDirectory.firstName', 'srmRelationChange.targetState', 'srmRelationChange.reason']) {
      expect(canDecide(grants(denied), pending)).toBe(false);
    }
  });
});
