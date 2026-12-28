import { beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi } from '/@/api/business/customer/customer-api';
import { processGroupApi } from '/@/api/business/process/group/group-api';
import { processOperationApi } from '/@/api/business/process/operation/operation-api';
import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
import { processPartApi } from '/@/api/business/process/part/part-api';
import { productColorApi } from '/@/api/business/product/color/color-api';
import { departmentApi } from '/@/api/system/department-api';
import { userApi } from '/@/api/system/user-api';
import { userGroupApi } from '/@/api/system/user-group/user-group-api';
import { COMMON_SELECT_LOADER_MAP, excludeOptions } from '/@/components/system/common-select/loaders';

const business = vi.hoisted(() => ({ inspection: vi.fn(), finance: vi.fn(), month: vi.fn() }));
vi.mock('/@/api/business/supply/supply-api', () => ({
  supplyApi: (kind: string) => ({ options: (field: string, params: unknown) => business.inspection(kind, field, params) }),
}));
vi.mock('/@/api/business/finance/finance-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/api/business/finance/finance-api')>()),
  financeApi: (kind: string) => ({ options: (...args: unknown[]) => business.finance(kind, ...args) }),
}));
vi.mock('/@/api/business/stock/month-api', () => ({ stockMonthApi: { warehouses: business.month } }));

vi.mock('/@/api/business/customer/customer-api', () => ({ customerApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/process/group/group-api', () => ({ processGroupApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/process/operation/operation-api', () => ({ processOperationApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/process/part/part-api', () => ({ processPartApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/process/outsource/outsource-api', () => ({
  processOutsourceApi: { queryOptions: vi.fn(), queryFactoryTypeOptions: vi.fn() },
}));
vi.mock('/@/api/business/product/color/color-api', () => ({ productColorApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/department-api', () => ({ departmentApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/user-api', () => ({ userApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/system/user-group/user-group-api', () => ({ userGroupApi: { queryOptions: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());

describe('通用下拉加载与排除', () => {
  it('两类检验单按模块和字段分别取候选，主键按字符串透传', async () => {
    const params = { keyword: '检', selectedId: '9007199254740993002' };
    const rows = [{ value: params.selectedId, label: '检验员甲' }];
    business.inspection.mockResolvedValue({ data: rows });
    for (const [loader, kind, field] of [
      ['fabricQualityInspector', 'FabricQuality', 'inspectorId'],
      ['fabricQualitySource', 'FabricQuality', 'sourceId'],
      ['accessoryQualityInspector', 'AccessoryQuality', 'inspectorId'],
      ['accessoryQualitySource', 'AccessoryQuality', 'sourceId'],
    ] as const) {
      expect(await COMMON_SELECT_LOADER_MAP[loader](params)).toBe(rows);
      expect(business.inspection).toHaveBeenLastCalledWith(kind, field, params);
    }
  });
  it('财务缺少字段时不请求，指定往来类型、选中键与月结仓库分别透传', async () => {
    const selectedId = '9007199254740993002';
    business.month.mockResolvedValue({ data: [] });
    business.finance.mockResolvedValue({ data: [] });
    expect(await COMMON_SELECT_LOADER_MAP.finance({ financeKind: 'advance' })).toEqual([]);
    expect(business.finance).not.toHaveBeenCalled();
    await COMMON_SELECT_LOADER_MAP.finance({
      financeKind: 'advance',
      financeField: 'partnerId',
      partnerType: 'CUSTOMER',
      keyword: '客户',
      selectedId,
    });
    expect(business.finance).toHaveBeenCalledWith('advance', 'partnerId', 'CUSTOMER', '客户', selectedId);
    const query = {
      financeKind: 'payableexpense',
      financeField: 'fabricPurchaseId',
      partnerType: 'SUPPLIER',
      keyword: '采购单',
      selectedId,
    } as const;
    expect(await COMMON_SELECT_LOADER_MAP.finance(query)).toEqual([]);
    expect(business.finance).toHaveBeenCalledTimes(1);
    await COMMON_SELECT_LOADER_MAP.finance({ ...query, financePartnerId: '9007199254740993004' });
    expect(business.finance).toHaveBeenCalledWith(
      'payableexpense',
      'fabricPurchaseId',
      'SUPPLIER',
      '采购单',
      selectedId,
      '9007199254740993004',
      undefined
    );
    await COMMON_SELECT_LOADER_MAP.stockMonthWarehouse({ keyword: '布料' });
    expect(business.month).toHaveBeenCalledWith('布料');
  });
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

  it('工序领域 5 个下拉加载器透传参数并保留服务端顺序与长 ID', async () => {
    const groupRows = [{ value: '1933058779095909001', label: 'PG001 · 车缝组' }];
    vi.mocked(processGroupApi.queryOptions).mockResolvedValueOnce({ data: groupRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processGroup()).toBe(groupRows);
    expect(processGroupApi.queryOptions).toHaveBeenCalledOnce();

    const opRows = [{ value: '1933058779095909011', label: 'PO001 · 合肩' }];
    vi.mocked(processOperationApi.queryOptions).mockResolvedValueOnce({ data: opRows } as never);
    expect(
      await COMMON_SELECT_LOADER_MAP.processOperation({ onlyEnabled: true, groupId: '1933058779095909001', excludeId: '1933058779095909012' })
    ).toBe(opRows);
    expect(processOperationApi.queryOptions).toHaveBeenLastCalledWith({
      onlyEnabled: true,
      groupId: '1933058779095909001',
      excludeId: '1933058779095909012',
    });

    const partRows = [{ value: '1933058779095909021', label: 'PT001 · 前片' }];
    vi.mocked(processPartApi.queryOptions).mockResolvedValueOnce({ data: partRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processPart({ partType: 2, onlyEnabled: true })).toBe(partRows);
    expect(processPartApi.queryOptions).toHaveBeenLastCalledWith({ partType: 2, onlyEnabled: true });

    const outsourceRows = [{ value: '1933058779095909031', label: 'OW001 · 绣花外发' }];
    vi.mocked(processOutsourceApi.queryOptions).mockResolvedValueOnce({ data: outsourceRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processOutsource({ outsourceType: 4, onlyEnabled: true })).toBe(outsourceRows);
    expect(processOutsourceApi.queryOptions).toHaveBeenLastCalledWith({ outsourceType: 4, onlyEnabled: true });

    const factoryTypeRows = [{ value: '1933058779095909041', label: '印花厂' }];
    vi.mocked(processOutsourceApi.queryFactoryTypeOptions).mockResolvedValueOnce({ data: factoryTypeRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processOutsourceFactoryType()).toBe(factoryTypeRows);
    expect(processOutsourceApi.queryFactoryTypeOptions).toHaveBeenCalledOnce();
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
