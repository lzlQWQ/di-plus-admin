import { describe, expect, it } from 'vitest';
import { mergeColumn } from '../table-column-merge';

describe('表格列偏好', () => {
  it('遵循个人排序、显隐和宽度，保留新列且不会重新加入已移除的列', () => {
    const { newColumns, saveFlag } = mergeColumn(
      [{ dataIndex: 'code', title: '编码' }, { dataIndex: 'name', title: '名称' }, { dataIndex: 'ip', title: 'IP' }],
      [
        { columnKey: 'code', showFlag: false, sort: 2 },
        { columnKey: 'removed', showFlag: true, sort: 0 },
        { columnKey: 'name', showFlag: true, sort: 1, width: 188 },
      ]
    );
    expect(newColumns.map((column) => column.columnKey)).toEqual(['name', 'code', 'ip']);
    expect(newColumns.map((column) => column.showFlag)).toEqual([true, false, true]);
    expect(newColumns[0].width).toBe(188);
    expect(saveFlag).toBe(false);
  });

  it('拖动列宽时优先采用本次调整，并清除一次性标记', () => {
    const { newColumns, saveFlag } = mergeColumn(
      [{ dataIndex: 'name', title: '名称', width: 235, dragAndDropFlag: true }],
      [{ columnKey: 'name', width: 115, showFlag: true, sort: 1 }]
    );
    expect(newColumns[0].width).toBe(235);
    expect(newColumns[0]).not.toHaveProperty('dragAndDropFlag');
    expect(saveFlag).toBe(true);
  });
});
