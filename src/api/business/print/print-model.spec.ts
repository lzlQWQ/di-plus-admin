import { describe, expect, it, vi } from 'vitest';
import { modules, type Module } from '/@/components/business/design/modules';
import { canPreview, printableModules, selectionError } from '/@/api/business/print/print-model';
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
