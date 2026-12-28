import { describe, expect, it, vi } from 'vitest';
import { stockExcelApi } from '/@/api/business/stock/stock-excel-api';
import type { Kind } from '/@/api/business/stock/stock-api';

const requests = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  getDownload: vi.fn(),
}));
vi.mock('/@/lib/axios', () => requests);

describe('库存整单 Excel', () => {
  const kinds: Kind[] = ['transfer', 'count', 'adjust', 'otherin', 'otherout', 'sale', 'roll', 'safety', 'selfin', 'allocate', 'factoryreject', 'salereturn'];
  it.each(kinds)('%s 按入口下载模板和已执行筛选结果，保留原行号与价格原文', async (kind) => {
    const api = stockExcelApi(kind);
    const base = `/admin/stock/${kind}`;
    const columns = [{ field: 'quantity', title: '数量' }];
    requests.getRequest.mockResolvedValueOnce({ data: columns });
    expect(await api.columns()).toEqual(columns);
    expect(requests.getRequest).toHaveBeenCalledWith(`${base}/import-columns`);
    await api.importer.downloadTemplate();
    expect(requests.getDownload).toHaveBeenCalledWith(`${base}/import-template`);
    const rows = [{ rowNumber: 9, data: { groupKey: '0001', price: '0.00000011' } }];
    const result = { status: 'VALIDATION_FAILED', rows };
    requests.postRequest.mockResolvedValueOnce({ data: result });
    expect(await api.importer.importRows(rows)).toEqual(result);
    expect(requests.postRequest).toHaveBeenCalledWith(`${base}/imports`, { rows });
    const query = { pageNum: 5, pageSize: 100, keyword: 'AB', extensionFilter: '{"f":["1"]}', dateStart: '2026-01-01' };
    await api.exportExcel(query);
    expect(requests.getDownload).toHaveBeenCalledWith(`${base}/exports`, { ...query, pageNum: 1, pageSize: 20 });
    expect(query.pageNum).toBe(5);
  });
});
