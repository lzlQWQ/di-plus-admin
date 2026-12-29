import { describe, expect, it } from 'vitest';
import { developmentAccess, developmentPatch } from '/@/constants/business/material/development/development-const';
import type { DevelopmentVO } from '/@/api/business/material/development/development-model';

const row: DevelopmentVO = { id: '900719925474099312', version: 1, name: '样布', materialId: '900719925474099313', status: 'DRAFT' };
const access = (denied: string[] = []) =>
  developmentAccess({
    permissionsReady: true,
    hasPermission: (p: string) => !denied.includes(p),
    canViewField: (r: string, k: string) => !denied.includes(r + '.' + k),
    canEditField: (r: string, k: string) => !denied.includes('edit.' + r + '.' + k),
  });

describe('面料开发单', () => {
  it('叠加面料来源、操作点、原字段和开发单字段权限', () => {
    expect(access().view('materialId')).toBe(true);
    for (const key of [
      'material:item:query',
      'materialItem.code',
      'materialItem.name',
      'materialDevelopment.materialId',
      'material:development:query',
    ]) {
      expect(access([key]).view('materialId')).toBe(false);
    }
  });
  it('新增和修改隔离，撤权后不能填写隐藏项', () => {
    expect(access(['edit.materialDevelopmentCreate.name']).write('name', {})).toBe(false);
    expect(access(['edit.materialDevelopmentCreate.name']).write('name', row)).toBe(true);
    expect(access(['edit.materialDevelopment.name']).write('name', row)).toBe(false);
    expect(access(['materialDevelopment.name']).write('name', row)).toBe(false);
    expect(access().write('name', { ...row, status: 'APPROVED' })).toBe(false);
  });
  it('审核和结案正反向仅允许合法的独立动作', () => {
    const approved = { ...row, status: 'APPROVED' } as const;
    const closed = { ...row, status: 'CLOSED' } as const;
    expect(access().allow('approve', row)).toBe(true);
    expect(access().allow('revoke', approved)).toBe(true);
    expect(access().allow('close', approved)).toBe(true);
    expect(access().allow('reopen', closed)).toBe(true);
    expect(access().allow('revoke', closed)).toBe(false);
    expect(access(['material:development:revoke']).allow('revoke', approved)).toBe(false);
    expect(access(['materialDevelopment.status']).allow('approve', row)).toBe(false);
  });
  it('只发送可写差异，显式清空关联档案时保留空值语义', () => {
    const draft = { ...row, materialId: undefined, name: '受限', number: '伪单号', status: 'APPROVED' } as const;
    expect(developmentPatch(draft, row, (k) => k !== 'name')).toEqual({ materialId: null });
    expect(developmentPatch(row, {}, () => true)).toEqual({ materialId: row.materialId, name: '样布' });
    expect(developmentPatch(row, row, () => true)).toEqual({});
  });
});
