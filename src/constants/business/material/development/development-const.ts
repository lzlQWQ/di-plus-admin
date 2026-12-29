import type { useUserStore } from '/@/store/modules/system/user';
import type { DevelopmentVO, DevelopmentInput, DevelopmentPatch } from '/@/api/business/material/development/development-model';

export const resource = 'materialDevelopment';
export const states = { DRAFT: '待审核', APPROVED: '已审核', CLOSED: '已结案' };
export const actions = { approve: '审核', revoke: '撤审', close: '结案', reopen: '重开' };
export type Action = keyof typeof actions;
export const inputs = {
  name: '开发面料',
  fillDate: '开单日期',
  materialId: '关联面料',
  composition: '材质成分',
  spec: '规格',
  yarnCount: '纱支',
  density: '密度',
  weight: '克重说明',
  technique: '工艺要求',
  demand: '开发需求',
  remark: '备注',
};
export const inputKeys = Object.keys(inputs) as (keyof DevelopmentInput)[];
export const audit = { createByName: '创建人', createTime: '创建时间', updateByName: '更新人', updateTime: '更新时间' };
export const title = { number: '开发单号', status: '状态', ...inputs, ...audit };
const aliases: Record<string, string> = { createByName: 'createBy', updateByName: 'updateBy' };
type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;

export function developmentAccess(user: Access) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('material:development:' + op);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, aliases[key] || key) &&
    (key !== 'materialId' || (user.hasPermission('material:item:query') && ['code', 'name'].every((k) => user.canViewField('materialItem', k))));
  const edit = (row: Partial<DevelopmentVO>) => (row.id ? can('update') && view('status') && row.status === 'DRAFT' : can('add') && can('query'));
  const write = (key: string, row: Partial<DevelopmentVO>) =>
    edit(row) && view(key) && user.canEditField(row.id ? resource : resource + 'Create', key);
  const allow = (op: Action, row?: DevelopmentVO) =>
    !!row && can(op) && view('status') && row.status === ({ approve: 'DRAFT', revoke: 'APPROVED', close: 'APPROVED', reopen: 'CLOSED' } as const)[op];
  return { can, view, write, edit, allow };
}

export function developmentPatch(draft: Partial<DevelopmentVO>, original: Partial<DevelopmentVO>, write: (k: keyof DevelopmentInput) => boolean) {
  const patch: DevelopmentPatch = {};
  for (const key of inputKeys) {
    if (!write(key) || (draft[key] ?? '') === (original[key] ?? '')) continue;
    patch[key] = draft[key] || null;
  }
  return patch;
}

export const materialLabel = (row: Partial<DevelopmentVO>) => [row.materialCode, row.materialName].filter(Boolean).join(' · ');
