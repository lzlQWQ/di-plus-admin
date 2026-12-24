/**
 * 仓库与库位请求契约
 * @author lzl
 */
import { describe, expect, it, vi } from 'vitest';
import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
import { locationApi } from '/@/api/business/basic/location/location-api';
import type { WarehouseQueryDTO } from '/@/api/business/basic/warehouse/warehouse-model';

const http = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
  getDownload: vi.fn(),
}));
vi.mock('/@/lib/axios', () => http);

const warehouseId = '9021440011223344556';
const otherId = '9021440011223344557';
const target = { id: warehouseId, version: 0 };
const location = { id: '9021440011223344558', version: 3 };
const batch = { warehouseId, rows: [location, { id: '9021440011223344559', version: 0 }] };

describe('仓库与库位请求', () => {
  it('业务树、关联选仓与角色及个人授权参数互不混用', async () => {
    const queries: WarehouseQueryDTO[] = [
      { warehouse: '00A', produceUnit: '一厂' },
      { purpose: 'customer' },
      { purpose: 'transfer' },
      { purpose: 'parent' },
      { purpose: 'locationTarget' },
      { purpose: 'material' },
      { purpose: 'grantRead', roleId: warehouseId },
      { purpose: 'grantOperate', userId: otherId },
    ];
    for (const query of queries) {
      const result = { code: 0, data: [{ id: warehouseId, code: '00A' }] };
      http.getRequest.mockResolvedValueOnce(result);
      expect(await warehouseApi.queryTree(query)).toEqual(result);
    }
    expect(http.getRequest.mock.calls).toStrictEqual(queries.map((query) => ['/admin/basic/warehouse/tree', query]));
  });

  it('仓库与库位新增均允许成功但无可见主键，详情按字符串主键读取', async () => {
    const result = { code: 0, data: null };
    http.postRequest.mockResolvedValueOnce(result).mockResolvedValueOnce(result);
    const warehouseInput = { parentId: warehouseId, name: '分仓', code: '001-a' };
    const locationInput = { warehouseId, name: '一区', enabled: false };
    expect(await warehouseApi.create(warehouseInput)).toEqual(result);
    expect(await locationApi.create(locationInput)).toEqual(result);
    expect(http.postRequest.mock.calls).toStrictEqual([
      ['/admin/basic/warehouse', warehouseInput],
      ['/admin/basic/location', locationInput],
    ]);
    await warehouseApi.queryDetail(warehouseId);
    await locationApi.queryDetail(location.id);
    expect(http.getRequest.mock.calls).toStrictEqual([[`/admin/basic/warehouse/${warehouseId}`], [`/admin/basic/location/${location.id}`]]);
  });

  it('保留显式清空、空集合、关闭和零，不补造未提交的属性', async () => {
    await warehouseApi.update({ ...target, floor: null, heavyGoodsMaxLayerNo: 0, isAddStock: false });
    await locationApi.update({ ...location, customerIds: [], shelfNo: null, capacityQty: 0, isEmptyBox: false });
    expect(http.putRequest.mock.calls).toStrictEqual([
      ['/admin/basic/warehouse', { ...target, floor: null, heavyGoodsMaxLayerNo: 0, isAddStock: false }],
      ['/admin/basic/location', { ...location, customerIds: [], shelfNo: null, capacityQty: 0, isEmptyBox: false }],
    ]);
  });

  it('移仓、换序与删除各自传递定位和版本', async () => {
    const move = { ...target, targetParentId: otherId };
    const order = { ...target, direction: 'UP' as const, adjacentId: otherId, adjacentVersion: 2 };
    await warehouseApi.move(move);
    await warehouseApi.order(order);
    await warehouseApi.delete(target);
    expect(http.putRequest.mock.calls).toStrictEqual([
      ['/admin/basic/warehouse/parent', move],
      ['/admin/basic/warehouse/order', order],
    ]);
    expect(http.deleteRequest).toHaveBeenCalledWith('/admin/basic/warehouse', target);
  });

  it('批量请求保留原仓和逐项版本，空箱动作与普通编辑字段分开', async () => {
    await locationApi.move({ ...batch, targetWarehouseId: otherId });
    await locationApi.updateStatus({ ...batch, enabled: false });
    await locationApi.updateEmptyBox({ ...batch, emptyBox: false });
    await locationApi.delete(batch);
    expect(http.putRequest.mock.calls).toStrictEqual([
      ['/admin/basic/location/warehouse', { ...batch, targetWarehouseId: otherId }],
      ['/admin/basic/location/status', { ...batch, enabled: false }],
      ['/admin/basic/location/empty-box', { ...batch, emptyBox: false }],
    ]);
    expect(http.deleteRequest).toHaveBeenCalledWith('/admin/basic/location', batch);
  });

  it('库位分页与全量导出使用相同的筛选与排序', async () => {
    const filter = { warehouseId, order: 'natural' as const, enabled: false, name: '北区' };
    const page = { ...filter, pageSize: 20, pageNum: 2 };
    const result = { code: 0, data: { total: 21, list: [location] } };
    http.getRequest.mockResolvedValueOnce(result);
    expect(await locationApi.queryPage(page)).toEqual(result);
    expect(http.getRequest).toHaveBeenCalledWith('/admin/basic/location/page', page);
    await locationApi.exportExcel(filter);
    await warehouseApi.exportExcel({ warehouse: '分仓', produceUnit: '一厂' });
    expect(http.getDownload.mock.calls).toStrictEqual([
      ['/admin/basic/location/exports', filter],
      ['/admin/basic/warehouse/exports', { warehouse: '分仓', produceUnit: '一厂' }],
    ]);
  });

  it.each([
    ['warehouse', warehouseApi],
    ['location', locationApi],
  ] as const)('%s 下载模板并按 file 上传，解包错误行', async (resource, api) => {
    const file = new File(['样本'], '档案.xlsx');
    const result = { status: 'VALIDATION_FAILED', savedCount: 0, rows: [{ rowNumber: 5 }] };
    http.postRequest.mockResolvedValueOnce({ data: result });
    await api.downloadTemplate();
    expect(http.getDownload).toHaveBeenCalledWith(`/admin/basic/${resource}/import-template`);
    expect(await api.importExcel(file)).toEqual(result);
    const [[path, data]] = http.postRequest.mock.calls;
    expect(path).toBe(`/admin/basic/${resource}/imports/excel`);
    expect(data).toBeInstanceOf(FormData);
    expect(data.get('file')).toBe(file);
  });

  it('重传完整原始文本及物理行号，返回导入结果', async () => {
    const warehouse = { parentCode: 'Warehouse', code: '001', name: '北仓', type: '成品仓', warehouseType: '', floor: '01', remark: '' };
    const warehouses = [{ rowNumber: 2, data: warehouse }, { rowNumber: 5, data: { ...warehouse, code: '002', name: '南仓' } }];
    const row = {
      warehouseCode: '001', warehouseName: '北仓', code: '01', name: '货架',
      enabled: '0', isEmptyBox: '是', replenishEmptyBox: '否', shelfNo: '0', layerNo: '1', layerHeight: '',
    };
    const locations = [{ rowNumber: 8, data: row }];
    const result = { status: 'SUCCESS', savedCount: 2 };
    http.postRequest.mockResolvedValueOnce({ data: result }).mockResolvedValueOnce({ data: { ...result, savedCount: 1 } });
    expect(await warehouseApi.importRows(warehouses)).toEqual(result);
    expect(await locationApi.importRows(locations)).toEqual({ ...result, savedCount: 1 });
    expect(http.postRequest.mock.calls).toStrictEqual([
      ['/admin/basic/warehouse/imports', { rows: warehouses }],
      ['/admin/basic/location/imports', { rows: locations }],
    ]);
  });
});
