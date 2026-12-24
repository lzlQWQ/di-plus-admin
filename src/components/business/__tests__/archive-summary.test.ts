import { describe, expect, it } from 'vitest';
import { archiveSummaryFields } from '../archive-summary';

const record = {
  disabledFlag: false,
  approvedFlag: true,
  approvedByName: '审核员',
  approvedBy: '3',
  createByName: '设计员',
  createBy: '90071992547409939',
  createTime: '2026-12-24 08:00:00',
  updateByName: null,
  updateBy: '0',
  updateTime: null,
};
describe('档案详情的只读信息', () => {
  it('状态、人员和时间连续显示，仅管理员可以在末尾看到有效 ID', () => {
    const fields = archiveSummaryFields(record, () => true, true);
    expect(fields.map((f) => f.title)).toEqual(['状态', '审核状态', '审核人', '创建人', '创建时间', '更新人', '更新时间', '审核人 ID', '创建人 ID']);
    expect(fields.map((f) => f.text)).toEqual(['启用', '已审核', '审核员', '设计员', record.createTime, '—', '—', '3', record.createBy]);
  });
  it('普通用户即使收到原始 ID 也只看获授权的姓名', () => {
    expect(archiveSummaryFields(record, (key) => key === 'createBy', false)).toEqual([{ key: 'createByName', title: '创建人', text: '设计员' }]);
  });
  it('管理员无人员字段权时不展示姓名和 ID，时间独立授权', () => {
    expect(archiveSummaryFields(record, (key) => key === 'updateTime', true)).toEqual([{ key: 'updateTime', title: '更新时间', text: '—' }]);
  });
  it('不补出原档案没有的状态、无权限字段或无效人员 ID', () => {
    expect(archiveSummaryFields({ createBy: '', updateBy: '0', approvedBy: null }, () => true, true)).toEqual([]);
    expect(archiveSummaryFields(record, () => false, true)).toEqual([]);
  });
});
