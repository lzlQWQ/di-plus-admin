import { describe, expect, it, vi } from 'vitest';
import { changeLabel } from '/@/constants/business/material/item/item-const';
import { materialCategoryApi } from '/@/api/business/material/category/category-api';
import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
import { matchesMovedSelection } from '../components/move-selection';

const requests = vi.hoisted(() => ({
  getRequest: vi.fn(), putRequest: vi.fn(), postRequest: vi.fn(), deleteRequest: vi.fn(), getDownload: vi.fn(),
}));
vi.mock('/@/lib/axios', () => requests);

describe('面辅料变更与条码', () => {
  const row = { id: '910000000000000001', version: 3 };
  it('批量移动后可按最新版本继续原批次，排序变化不影响核对，失权、漏选、重复或错分类时拒绝继续', () => {
    const other = { id: '910000000000000002', version: 6 };
    const previous = [row, other];
    const first = { ...row, version: 9, categoryId: '90' };
    const second = { ...other, version: 7, categoryId: '90' };
    expect(matchesMovedSelection(previous, [second, first], '90')).toBe(true);
    expect(matchesMovedSelection(previous, [first], '90')).toBe(false);
    expect(matchesMovedSelection(previous, [first, first], '90')).toBe(false);
    expect(matchesMovedSelection(previous, [first, { ...second, version: 4 }], '90')).toBe(false);
    expect(matchesMovedSelection(previous, [first, { ...second, categoryId: undefined }], '90')).toBe(false);
    expect(matchesMovedSelection(previous, [first, { ...second, categoryId: '91' }], '90')).toBe(false);
    expect(matchesMovedSelection(previous, [first, { ...second, changeState: 'PENDING' }], '90')).toBe(false);
  });
  it.each([['item', materialItemApi], ['accessory', materialAccessoryApi]] as const)('按 %s 档案入口和记录版本提交', (path, api) => {
    const change = { ...row, changeName: '示例布', changeReason: '修订' };
    const merge = { ...row, targetId: '910000000000000002', targetVersion: 5 };
    api.applyChange(change);
    expect(requests.postRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/changes', change);
    api.approveChange(row);
    expect(requests.putRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/changes/approval', row);
    api.revokeChange(row);
    expect(requests.deleteRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/changes/approval', row);
    api.mergeMaterial(merge);
    expect(requests.putRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/merger', merge);
    api.generateBarcodes(row);
    expect(requests.postRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/barcodes', row);
    api.barcodes(row.id);
    expect(requests.getRequest).toHaveBeenLastCalledWith('/admin/material/' + path + '/' + row.id + '/barcodes');
  });
  it('同级上移只提交节点版本与方向', () => {
    materialCategoryApi.updatePosition({ ...row, direction: 'up' });
    expect(requests.putRequest).toHaveBeenCalledWith('/admin/material/category/position', { ...row, direction: 'UP' });
  });
  it('未授权或旧档案不推断申请状态', () => {
    expect([null, 'PENDING', 'APPROVED', 'REVOKED', undefined].map(changeLabel)).toEqual(['—', '待审核', '已审核', '已撤销', '—']);
  });
});
