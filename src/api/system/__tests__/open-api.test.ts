import { describe, expect, it, vi } from 'vitest';
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn(), postRequest: vi.fn() }));
import { getRequest } from '/@/lib/axios';
import { visibleRoutes, applyVisible, platform } from '../open-api';
const rows = ['GET /openapi/foo', 'POST /openapi/foo', 'GET /openapi/bar'].map((key, i) => ({
  key,
  group: i === 2 ? '客户' : '物料',
  title: '入口',
  permissions: ['query'],
  any: false,
}));
describe('开放平台授权', () => {
  it('先请求分类，再按模块和接口键分别取数',()=>{
    const query = {keyword:'仓库',verb:'GET'};
    platform.catalog(query);
    expect(getRequest).toHaveBeenCalledTimes(1);
    expect(getRequest).toHaveBeenCalledWith('/admin/open-platform/catalog', query);
    platform.routes('基础档案·仓库',query);
    expect(getRequest).toHaveBeenCalledWith('/admin/open-platform/catalog/routes',{...query, group:'基础档案·仓库'});
    const key='GET /openapi/basic/warehouse/{id}';
    platform.document(key);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/open-platform/catalog/document',{key});
  });
  it('筛选后仅增删命中的接口，其他模块保持不变', () => {
    const filtered = visibleRoutes(rows, 'foo', '物料', 'GET');
    expect(filtered).toHaveLength(1);
    expect(applyVisible([rows[2].key], filtered, true)).toEqual([rows[2].key, rows[0].key]);
    expect(
      applyVisible(
        rows.map((r) => r.key),
        filtered,
        false
      )
    ).toEqual([rows[2].key, rows[1].key]);
  });
  it('未登记的应用操作不能拼接路径', () => {
    expect(() => platform.change({ id: '1', version: 0 }, 'unknown')).toThrow();
  });
});
