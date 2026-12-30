import { describe, expect, it, vi } from 'vitest';
import { modules, type Module } from '/@/components/business/design/modules';
import { canPreview, printableModules, selectionError, standardPackPage } from '/@/api/business/print/print-model';
import { printApi } from '/@/api/business/print/print-api';
import { getRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));

const identity = (...grants: string[]) => ({
  permissionsReady: true,
  hasPermission: (key: string) => grants.includes(key),
  canViewField: () => true,
  canEditField: () => false,
  administratorFlag: false,
});

describe('打印预览与工作台', () => {
  it('逐模块授权，导出、工作台查询和相邻档案的打印权限不可替代', () => {
    for (const module of printableModules) {
      const key = modules[module].permission;
      expect(canPreview(module, identity(key + ':query', key + ':export', 'print:workbench:query'))).toBe(false);
      expect(canPreview(module, identity(key + ':print'))).toBe(false);
    }
    const user = identity('material:item:query', 'material:accessory:query', 'material:item:print');
    expect(canPreview('materialItem', user)).toBe(true);
    expect(canPreview('materialAccessory', user)).toBe(false);
    expect(canPreview('materialItem', { ...user, permissionsReady: false })).toBe(false);
  });

  it('投影和专用打印不接通用入口，白名单没有重复', () => {
    expect(new Set(printableModules).size).toBe(printableModules.length);
    for (const module of ['stockCount', 'basicWarehouse', 'productBarcode', 'finishedInspection'] as Module[]) {
      expect(printableModules).not.toContain(module);
    }
  });

  it('检验项目独立授权，工作台仅用原业务查询选单', async () => {
    const query = 'quality:criterion:query';
    expect(canPreview('qualityCriterion', identity(query, 'quality:criterion:export'))).toBe(false);
    expect(canPreview('qualityCriterion', identity(query, 'quality:criterion:print'))).toBe(true);
    const row = { id: '9007199254740993', kind: 'CONTENT', parentName: '缝制', name: '线迹', version: 4, remark: '备注' };
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { list: [row], total: 1 } } as never);
    const { data } = await printApi.page('qualityCriterion', { keyword: '线', page: 2, size: 20, extensionFilter: 'x' });
    expect(getRequest).toHaveBeenCalledWith('/admin/quality/criterion/page', { keyword: '线', pageNum: 2, pageSize: 20, extensionFilter: 'x' });
    expect(data).toEqual({ total: 1, rows: [{ id: row.id, code: '检验内容', label: '缝制 · 线迹' }] });
  });

  it('进出口单据同时要求查询、独立打印与单号、类型和状态查看权', () => {
    const resource = 'financeTradeFee';
    const user = identity('finance:tradefee:query', 'finance:tradefee:print');
    expect(canPreview(resource, user)).toBe(true);
    for (const hidden of ['number', 'kind', 'status']) {
      expect(canPreview(resource, { ...user, canViewField: (module, key) => module !== resource || key !== hidden })).toBe(false);
    }
    expect(canPreview(resource, identity('finance:tradefee:query', 'finance:tradefee:export', 'print:workbench:query'))).toBe(false);
  });

  it('进出口工作台沿用财务单号及动态筛选，隐藏来源、金额、说明和内部主键展示', async () => {
    const first = '9223372036854775806';
    const second = '9007199254740993';
    const list = [
      { id: first, number: 'DEMO-A', kind: '出口发票', status: '草稿', itemized: true, invoiceItems: [{ amount: '12.00' }], voucher: '参考' },
      { id: second, number: 'DEMO-B', kind: '进口费用', status: '已财审', remark: '内部说明', amount: '15.00' },
    ];
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { list, total: 2 } } as never);
    const { data } = await printApi.page('financeTradeFee', { page: 3, size: 20, keyword: ' DEMO ', extensionFilter: 'x' });
    expect(getRequest).toHaveBeenCalledWith('/admin/finance/tradefee/page', { pageNum: 3, pageSize: 20, number: 'DEMO', extensionFilter: 'x' });
    expect(data).toEqual({
      total: 2,
      rows: [
        { id: first, code: 'DEMO-A', label: '出口发票 · 分行计价 · 草稿' },
        { id: second, code: 'DEMO-B', label: '进口费用 · 已财审' },
      ],
    });
    printApi.preview('financeTradeFee', [second, first]);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/pageFields/financeTradeFee/print-preview', { ids: second + ',' + first });
  });

  it('标准包装保留全部授权子行，其他资料和不匹配的版本行数不进入专项预览', () => {
    const pack = { title: '款号标准包装', columns: ['适用子款'], rows: [['主包装'], ['子款']] };
    const code = { label: '款号', value: 'S001' };
    const record = { fields: [code, { label: '备注', value: '其他' }], sections: [{ ...pack, title: '其他' }, pack] };
    const data = { title: '款号档案', documents: [record] };
    expect(standardPackPage(data, 2)).toEqual({ title: '标准包装', documents: [{ fields: [code], sections: [pack] }] });
    expect(standardPackPage(data, 1)).toBeUndefined();
    expect(standardPackPage({ ...data, documents: [record, record] }, 2)).toBeUndefined();
    expect(standardPackPage({ ...data, documents: [{ ...record, sections: [] }] }, 2)).toBeUndefined();
  });

  it('库存单据同时核对仓库查询以及仓库编码和名称', () => {
    const permission = ['stock:transfer:query', 'stock:transfer:print'];
    const user = identity(...permission, 'basic:warehouse:query');
    expect(canPreview('stockTransfer', identity(...permission))).toBe(false);
    expect(canPreview('stockTransfer', user)).toBe(true);
    expect(canPreview('stockTransfer', { ...user, canViewField: (_, field) => field !== 'code' })).toBe(false);
    expect(canPreview('stockTransfer', { ...user, canViewField: (_, field) => field !== 'name' })).toBe(false);
  });

  it('限制批量条数并保留大整数主键的字符串和选择顺序', () => {
    for (const ids of [[], ['0'], [''], ['1', '1'], ['4.2'], Array.from({ length: 21 }, (_, index) => String(index + 1))]) {
      expect(selectionError(ids)).not.toBe('');
    }
    const ids = ['9223372036854775806', '9007199254740993'];
    expect(selectionError(ids)).toBe('');
    printApi.preview('stockTransfer', ids);
    expect(getRequest).toHaveBeenCalledWith('/admin/pageFields/stockTransfer/print-preview', { ids: '9223372036854775806,9007199254740993' });
  });
});
