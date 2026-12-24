import { beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi } from '/@/api/business/customer/customer-api';
import { productColorApi } from '/@/api/business/product/color/color-api';
import { departmentApi } from '/@/api/system/department-api';
import { userApi } from '/@/api/system/user-api';
import { userGroupApi } from '/@/api/system/user-group/user-group-api';
import { COMMON_SELECT_LOADER_MAP, excludeOptions } from '/@/components/system/common-select/loaders';

vi.mock('/@/api/business/customer/customer-api', () => ({ customerApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/product/color/color-api', () => ({ productColorApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/department-api', () => ({ departmentApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/user-api', () => ({ userApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/user-group/user-group-api', () => ({ userGroupApi: { queryOptions: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());

describe('通用下拉加载与排除', () => {
  it('部门下拉复用部门 options 并保留服务端标签与长 ID', async () => {
    const rows = [{ value: '90071992547409993', label: '研发部' }];
    vi.mocked(departmentApi.queryOptions).mockResolvedValueOnce({ data: rows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.department()).toBe(rows);
    expect(departmentApi.queryOptions).toHaveBeenCalledWith(undefined);

    vi.mocked(departmentApi.queryOptions).mockResolvedValueOnce({ data: rows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.department({ keyword: '研发' })).toBe(rows);
    expect(departmentApi.queryOptions).toHaveBeenLastCalledWith({ keywords: '研发' });
  });

  it('人员下拉保留后端顺序、名称与字符串主键', async () => {
    const rows = [{ value: '9007199254740993', label: '用户甲' }];
    vi.mocked(userApi.queryOptions).mockResolvedValue({ data: rows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.user()).toBe(rows);
    expect(userApi.queryOptions).toHaveBeenCalledOnce();
    expect(userApi.queryOptions).toHaveBeenCalledWith();
  });

  it('用户组下拉保留后端顺序与字符串主键，支持排除指定值', async () => {
    const rows = [
      { value: '9007199254740993', label: '测试分组A' },
      { value: '8', label: '测试分组B' },
    ];
    vi.mocked(userGroupApi.queryOptions).mockResolvedValue({ data: rows } as never);
    const options = await COMMON_SELECT_LOADER_MAP.userGroup();
    expect(options).toBe(rows);
    expect(excludeOptions(options, ['9007199254740993'])).toEqual([rows[1]]);
    expect(excludeOptions(options)).toEqual(rows);
  });

  it('颜色下拉只取服务端授权的可用候选，保留色号标签和长 ID', async () => {
    const rows = [
      { value: '90071992547409993', label: 'C101 · 藏蓝' },
      { value: '8', label: 'C102 · 孔雀蓝' },
    ];
    vi.mocked(productColorApi.queryOptions).mockResolvedValueOnce({ data: rows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.productColor()).toBe(rows);
    expect(productColorApi.queryOptions).toHaveBeenCalledOnce();
  });

  it('客户下拉透传母公司、含停用及排除主键参数，并保留服务端字符串主键', async () => {
    const rows = [
      { value: '90071992547409993', label: 'CU001 · 华南母公司' },
      { value: '90071992547409994', label: 'CU002 · 华东客户' },
    ];
    vi.mocked(customerApi.queryOptions).mockResolvedValueOnce({ data: rows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.customer()).toBe(rows);
    expect(customerApi.queryOptions).toHaveBeenCalledWith(undefined);

    vi.mocked(customerApi.queryOptions).mockResolvedValueOnce({ data: [rows[0]] } as never);
    expect(
      await COMMON_SELECT_LOADER_MAP.customer({
        parentCompanyOnly: true,
        includeDisabled: false,
        excludeId: '90071992547409994',
      })
    ).toEqual([rows[0]]);
    expect(customerApi.queryOptions).toHaveBeenLastCalledWith({
      parentCompanyOnly: true,
      includeDisabled: false,
      excludeId: '90071992547409994',
    });
  });

  it('失败传给公共组件，组件可在再次展开时重试', async () => {
    const error = new Error('候选加载失败');
    vi.mocked(departmentApi.queryOptions)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({ data: [] } as never);
    await expect(COMMON_SELECT_LOADER_MAP.department()).rejects.toBe(error);
    expect(await COMMON_SELECT_LOADER_MAP.department()).toEqual([]);
  });
});
