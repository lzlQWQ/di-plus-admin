import { describe, it, expect, vi, beforeEach } from 'vitest';
import { warehouseRuleApi, recommendWarehouse, importRules } from '../warehouse-rule-api';
import {
  allowsMaterialCategory,
  WAREHOUSE_BUSINESS_ENUM,
  matchWarehouseBusiness,
} from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';
import { COMMON_SELECT_LOADER_MAP } from '/@/components/system/common-select/loaders';

const http = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getDownload: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
}));
vi.mock('/@/lib/axios', () => http);
const id = '90071992547409935';
const option = { label: 'G · 通用仓', value: id };
beforeEach(() => {
  vi.resetAllMocks();
  http.getRequest.mockResolvedValue({ data: [option] });
});

describe('默认仓库规则', () => {
  it('采购收货按来源行请求，保留长主键和服务端标签', async () => {
    const match = await recommendWarehouse('supply', 'Receipt', { field: 'warehouseId', purchaseId: id });
    expect(http.getRequest).toHaveBeenCalledWith('/admin/basic/warehouse-rule/recommendation', { business: 'receipt', purchaseId: id });
    expect(match).toEqual({ id, label: option.label });
  });
  it('调拨出入分开，调入可按物料试算', async () => {
    await recommendWarehouse('stock', 'transfer', { field: 'warehouseId' });
    await recommendWarehouse('stock', 'transfer', { field: 'targetWarehouseId', materialId: id });
    expect(http.getRequest.mock.calls.map(([, params]) => params)).toEqual([{ business: 'transfer' }, { business: 'transferin', materialId: id }]);
  });
  it('原仓退回、非调拨目标仓均不取默认仓', async () => {
    for (const kind of ['refund', 'consume', 'processreturn', 'buyreturn']) {
      expect(await recommendWarehouse('cooperation', kind, { field: 'warehouseId' })).toBeUndefined();
    }
    expect(await recommendWarehouse('stock', 'otherin', { field: 'targetWarehouseId' })).toBeUndefined();
    expect(http.getRequest).not.toHaveBeenCalled();
  });
  it('无可用仓、响应缺失名称或多条结果都不自动选择', async () => {
    for (const data of [[], [{ value: id }], [option, option]]) {
      http.getRequest.mockResolvedValueOnce({ data });
      expect(await recommendWarehouse('cooperation', 'processin', { field: 'warehouseId' })).toBeUndefined();
    }
  });
  it('成品和必须先选仓的场景不开放物料分类', () => {
    expect(Object.keys(WAREHOUSE_BUSINESS_ENUM).filter(allowsMaterialCategory)).toEqual([
      'receipt',
      'fabricpick',
      'accessorypick',
      'fabricissue',
      'accessoryissue',
      'fabricin',
      'accessoryin',
      'transferin',
      'otherin',
      'safety',
    ]);
    expect(allowsMaterialCategory(undefined)).toBe(false);
  });
  it('业务类型支持中文名和编码模糊搜索', () => {
    const all = Object.values(WAREHOUSE_BUSINESS_ENUM);
    expect(WAREHOUSE_BUSINESS_ENUM.selfin.desc).toBe('成品入库');
    expect(all.filter((option) => matchWarehouseBusiness('成品入库单', option))).toEqual([WAREHOUSE_BUSINESS_ENUM.selfin]);
    expect(all.filter((option) => matchWarehouseBusiness(' 自制 ', option))).toEqual([WAREHOUSE_BUSINESS_ENUM.selfin]);
    expect(all.filter((option) => matchWarehouseBusiness('SELF', option))).toEqual([WAREHOUSE_BUSINESS_ENUM.selfin]);
    expect(all.filter((option) => matchWarehouseBusiness('调拨', option))).toHaveLength(2);
  });
  it('关联候选仅提交白名单字段、搜索词、业务和原值', async () => {
    const params = { business: 'fabricpick', keyword: '面料', selectedId: id };
    await COMMON_SELECT_LOADER_MAP.ruleWarehouse({ ...params, categoryId: '3' });
    await COMMON_SELECT_LOADER_MAP.ruleCategory({ ...params, categoryId: '3' });
    await COMMON_SELECT_LOADER_MAP.ruleDepartment(params);
    expect(http.getRequest.mock.calls.map(([, p]) => p)).toEqual([
      { ...params, field: 'warehouseId', categoryId: '3' },
      { ...params, field: 'categoryId' },
      { ...params, business: undefined, field: 'departmentId' },
    ]);
  });
  it('独立启停仅提交标识和版本，保留版本 0', async () => {
    for (const disabledFlag of [true, false]) await warehouseRuleApi.updateDisabled({ id, version: 0, disabledFlag });
    expect(http.putRequest.mock.calls).toEqual([
      ['/admin/basic/warehouse-rule/disable', { id, version: 0 }],
      ['/admin/basic/warehouse-rule/enable', { id, version: 0 }],
    ]);
  });
  it('列表按查看范围筛选历史仓与分类，编辑仍要求可操作的有效仓', async () => {
    await COMMON_SELECT_LOADER_MAP.ruleWarehouse({ filter: true });
    await COMMON_SELECT_LOADER_MAP.ruleCategory({ filter: true });
    await COMMON_SELECT_LOADER_MAP.ruleWarehouse({ business: 'receipt' });
    expect(http.getRequest.mock.calls.map(([, p]) => p)).toEqual([
      { field: 'warehouseId', filter: true },
      { field: 'categoryId', filter: true },
      { field: 'warehouseId', business: 'receipt' },
    ]);
  });
  it('导入核对原始错误行，导出保留查询范围与动态条件', async () => {
    const failure = { status: 'VALIDATION_FAILED', savedCount: 0 };
    http.postRequest.mockResolvedValue({ data: failure });
    const rows = [
      {
        rowNumber: 3,
        data: {
          name: '收货',
          business: 'receipt',
          priority: '0',
          warehouseCode: '001',
          categoryCode: '',
          departmentName: '',
          remark: '',
          extensions: '编号|01\n年份|2027',
        },
      },
    ];
    expect(await importRules.importRows(rows)).toBe(failure);
    expect(http.postRequest).toHaveBeenCalledWith('/admin/basic/warehouse-rule/imports', { rows });
    const params = { extensionFilter: 'sample', disabledFlag: false, warehouseId: id };
    await warehouseRuleApi.exportExcel(params);
    expect(http.getDownload).toHaveBeenCalledWith('/admin/basic/warehouse-rule/exports', params);
  });
});
