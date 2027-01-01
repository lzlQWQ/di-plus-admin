import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apsNodeApi } from '/@/api/business/aps/node/node-api';
import { apsPeriodApi } from '/@/api/business/aps/period/period-api';
import { apsWorkflowApi } from '/@/api/business/aps/workflow/workflow-api';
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
const production = vi.hoisted(() => ({ sources: vi.fn(), notice: vi.fn(), materialMonth: vi.fn() }));
const linked = vi.hoisted(() => ({ sample: vi.fn(), sales: vi.fn(), tasks: vi.fn() }));
const gradeOptions = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/personnel/grade/grade-api', () => ({ personnelGradeApi: { queryOptions: gradeOptions } }));
const skillOptions = vi.hoisted(() => vi.fn());
vi.mock('/@/api/business/personnel/employee/employee-api', () => ({ employeeApi: { skillOptions } }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/api/business/mps/sample/sample-api', () => ({ mpsSampleApi: { options: linked.sample } }));
vi.mock('/@/api/business/sales/order/order-api', () => ({ salesApi: { options: linked.sales } }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { options: linked.tasks } }));
vi.mock('/@/api/business/mps/order/order-api', () => ({ mpsApi: { sources: production.sources } }));
vi.mock('/@/api/business/notice/notice-api', () => ({
  noticeApi: (kind: string) => ({ options: (params: unknown) => production.notice(kind, params) }),
}));
vi.mock('/@/api/business/stock/material-month-api', () => ({ stockMaterialMonthApi: { warehouses: production.materialMonth } }));
vi.mock('/@/api/business/supply/supply-api', () => ({
  supplyApi: (kind: string) => ({ options: (field: string, params: unknown) => business.inspection(kind, field, params) }),
}));
vi.mock('/@/api/business/finance/finance-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/api/business/finance/finance-api')>()),
  financeApi: (kind: string) => ({ options: (...args: unknown[]) => business.finance(kind, ...args) }),
}));
vi.mock('/@/api/business/stock/month-api', () => ({ stockMonthApi: { warehouses: business.month } }));

vi.mock('/@/api/business/aps/node/node-api', () => ({ apsNodeApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/aps/period/period-api', () => ({ apsPeriodApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/aps/workflow/workflow-api', () => ({ apsWorkflowApi: { queryOptions: vi.fn() } }));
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
  it('职务等级只向独立授权的启用候选传入搜索词，保留字符串主键和档案名称', async () => {
    const item = { value: '9007199254740997', label: 'DEMO · 演示职级' };
    gradeOptions.mockResolvedValueOnce({ data: [item] });
    expect(await COMMON_SELECT_LOADER_MAP.personnelGrade({ keyword: '演示' })).toEqual([item]);
    expect(gradeOptions.mock.calls).toEqual([['演示']]);
  });


  it('工序技能仅请求指定员工的已审启用工序候选，保持主键字符串', async () => {
    const load = COMMON_SELECT_LOADER_MAP.employeeOperation;
    expect(await load()).toEqual([]);
    expect(await load({ keyword: '示例' })).toEqual([]);
    expect(skillOptions).not.toHaveBeenCalled();
    const item = { value: '9007199254740995', label: '示例工序' };
    skillOptions.mockResolvedValueOnce({ data: [item] });
    expect(await load({ keyword: '示例', skillEmployeeId: '9007199254740993' })).toEqual([item]);
    expect(skillOptions).toHaveBeenCalledWith('9007199254740993', '示例');
  });

  it.each(['mpsSampleEmployee', 'mpsSampleWarehouse'] as const)('%s 只补入同一授权上下文的精确选中项', async (type) => {
    const field = type === 'mpsSampleEmployee' ? 'employeeId' : 'warehouseId';
    const selectedId = '9223372036854775807';
    const first = { value: '7', label: '当前候选' };
    const selected = { value: selectedId, label: '当前已选' };
    linked.sample.mockResolvedValueOnce({ data: [first] }).mockResolvedValueOnce({ data: [first, selected] });
    const params = { keyword: '候选', selectedId };
    expect(await COMMON_SELECT_LOADER_MAP[type](params, () => true)).toEqual([first, selected]);
    expect(linked.sample).toHaveBeenNthCalledWith(1, field, { keyword: '候选' });
    expect(linked.sample).toHaveBeenNthCalledWith(2, field, { selectedId });
    linked.sample.mockResolvedValueOnce({ data: [first] });
    expect(await COMMON_SELECT_LOADER_MAP[type](params, () => false)).toEqual([]);
    expect(linked.sample).toHaveBeenCalledTimes(3);
  });
  it('主查询后撤权或切换单据时，不再用旧选中键发出二次精确查询', async () => {
    const params = { keyword: '候选', selectedId: '9223372036854775807' };
    const stale = () => false;
    const result = { data: [{ id: '7', orderNo: 'MO-7', label: '候选', value: '7' }] };
    for (const api of [linked.tasks, production.sources, business.inspection, linked.sales]) api.mockResolvedValueOnce(result);
    expect(await COMMON_SELECT_LOADER_MAP.taskProduction(params, stale)).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.mpsProduction(params, stale)).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.schedule({ ...params, scheduleField: 'productionId' }, stale)).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.salesOrder({ ...params, salesField: 'customerId' }, stale)).toEqual([]);
    for (const api of [linked.tasks, production.sources, business.inspection, linked.sales]) expect(api).toHaveBeenCalledOnce();
  });
  it('制单来源分别检索候选和已选生产单，仅回填精确匹配的单号', async () => {
    const selectedId = '9007199254740993002';
    const first = { id: '7', orderNo: 'MO-7' };
    production.sources.mockResolvedValueOnce({ data: [first] }).mockResolvedValueOnce({
      data: [
        { id: '8', orderNo: 'MO-8' },
        { id: selectedId, orderNo: 'MO-9' },
      ],
    });
    expect(await COMMON_SELECT_LOADER_MAP.mpsProduction({ selectedId, keyword: 'MO-7' })).toEqual([
      { value: '7', label: 'MO-7' },
      { value: selectedId, label: 'MO-9' },
    ]);
    expect(production.sources).toHaveBeenNthCalledWith(1, 'MO-7');
    expect(production.sources).toHaveBeenNthCalledWith(2, undefined, selectedId);
    production.sources.mockResolvedValueOnce({ data: [first] });
    expect(await COMMON_SELECT_LOADER_MAP.mpsProduction({ selectedId: '7' })).toEqual([{ value: '7', label: 'MO-7' }]);
    expect(production.sources).toHaveBeenCalledTimes(3);
  });
  it('面辅料通知按各自接口查询，候选选中键与当前通知主键不混用', async () => {
    expect(await COMMON_SELECT_LOADER_MAP.notice({ kind: 'fabric' })).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.notice({ field: 'sourceId' })).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.notice({ kind: 'accessory', field: 'sourceId' })).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.notice({ kind: 'fabric', field: 'mpsId', sourceType: 'plan' })).toEqual([]);
    expect(await COMMON_SELECT_LOADER_MAP.notice({ kind: 'fabric', field: 'mpsId', sourceType: 'process', sourceId: '7' })).toEqual([]);
    expect(production.notice).not.toHaveBeenCalled();
    const selectedId = '9007199254740993002';
    const rows = [{ value: selectedId, label: '已授权名称' }];
    production.notice.mockResolvedValue({ data: rows });
    for (const kind of ['fabric', 'accessory'] as const) {
      for (const field of ['sourceId', 'mpsId', 'warehouseId'] as const) {
        const query = { field, id: '9007199254740993001', sourceType: 'plan', sourceId: '7', mpsId: '8', warehouseId: '9', keyword: '查询' } as const;
        expect(await COMMON_SELECT_LOADER_MAP.notice({ kind, selectedId, ...query })).toBe(rows);
        expect(production.notice).toHaveBeenLastCalledWith(kind, query);
      }
    }
  });
  it('物料月结仅查询本报表授权仓库，预付沿用财务往来对象查询', async () => {
    const selectedId = '9007199254740993002';
    const rows = [{ value: selectedId, label: '面料仓' }];
    production.materialMonth.mockResolvedValueOnce({ data: rows });
    expect(await COMMON_SELECT_LOADER_MAP.stockMaterialMonthWarehouse({ keyword: '面料', selectedId })).toBe(rows);
    expect(production.materialMonth).toHaveBeenCalledWith('面料');
    expect(business.month).not.toHaveBeenCalled();
    business.finance.mockResolvedValueOnce({ data: [] });
    await COMMON_SELECT_LOADER_MAP.finance({
      financeKind: 'prepayment',
      financeField: 'partnerId',
      partnerType: 'SUPPLIER',
      keyword: '供',
      selectedId,
    });
    expect(business.finance).toHaveBeenCalledWith('prepayment', 'partnerId', 'SUPPLIER', '供', selectedId);
  });
  it('排产按加工厂加载产线，订单转入时只追加精确命中的生产行', async () => {
    const selectedId = '9007199254740993002';
    const load = COMMON_SELECT_LOADER_MAP.schedule;
    expect(await load({ scheduleField: 'lineId' })).toEqual([]);
    expect(business.inspection).not.toHaveBeenCalled();
    business.inspection.mockResolvedValueOnce({ data: [] });
    await load({ scheduleField: 'lineId', scheduleFactoryId: '91' });
    expect(business.inspection).toHaveBeenLastCalledWith('Schedule', 'lineId', { parent: '91' });
    const match = { value: selectedId, label: '演示订单' };
    business.inspection.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [match, { value: '100', label: '其他订单' }] });
    expect(await load({ scheduleField: 'productionId', selectedId })).toEqual([match]);
    expect(business.inspection).toHaveBeenLastCalledWith('Schedule', 'productionId', { parent: selectedId });
  });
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

    vi.mocked(processOutsourceApi.queryOptions).mockResolvedValueOnce({ data: outsourceRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processOutsource({ onlyEnabled: true, handoverPoints: [2, 4] })).toBe(outsourceRows);
    expect(processOutsourceApi.queryOptions).toHaveBeenLastCalledWith({ onlyEnabled: true, handoverPoints: [2, 4] });

    const factoryTypeRows = [{ value: '1933058779095909041', label: '印花厂' }];
    vi.mocked(processOutsourceApi.queryFactoryTypeOptions).mockResolvedValueOnce({ data: factoryTypeRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.processOutsourceFactoryType()).toBe(factoryTypeRows);
    expect(processOutsourceApi.queryFactoryTypeOptions).toHaveBeenCalledOnce();
  });

  it('排产生产节点下拉透传适用订单类型、排除子流程与关键词参数，并保留字符串主键', async () => {
    const nodeRows = [
      { value: '900719925474099301', label: '裁剪' },
      { value: '900719925474099302', label: '车缝' },
    ];
    vi.mocked(apsNodeApi.queryOptions).mockResolvedValueOnce({ data: nodeRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.apsNode()).toBe(nodeRows);
    expect(apsNodeApi.queryOptions).toHaveBeenCalledWith(undefined);

    vi.mocked(apsNodeApi.queryOptions).mockResolvedValueOnce({ data: [nodeRows[1]] } as never);
    expect(
      await COMMON_SELECT_LOADER_MAP.apsNode({
        keyword: '车缝',
        applicableOrderType: 0,
        excludeSubProcess: true,
      })
    ).toEqual([nodeRows[1]]);
    expect(apsNodeApi.queryOptions).toHaveBeenLastCalledWith({
      name: '车缝',
      applicableOrderType: 0,
      excludeSubProcess: true,
    });

    vi.mocked(apsNodeApi.queryOptions).mockResolvedValueOnce({ data: [nodeRows[0]] } as never);
    expect(await COMMON_SELECT_LOADER_MAP.apsNode({ name: '裁剪', orderType: 1 })).toEqual([nodeRows[0]]);
    expect(apsNodeApi.queryOptions).toHaveBeenLastCalledWith({ name: '裁剪', orderType: 1 });
  });

  it('排产生产流程下拉透传名称、适用订单类型与含主排产节点条件，并保留字符串主键', async () => {
    const wfRows = [
      { value: '900719925474099501', label: '大货标准流程' },
      { value: '900719925474099502', label: '样板流程' },
    ];
    vi.mocked(apsWorkflowApi.queryOptions).mockResolvedValueOnce({ data: wfRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.apsWorkflow()).toBe(wfRows);
    expect(apsWorkflowApi.queryOptions).toHaveBeenCalledWith(undefined);

    vi.mocked(apsWorkflowApi.queryOptions).mockResolvedValueOnce({ data: [wfRows[0]] } as never);
    expect(
      await COMMON_SELECT_LOADER_MAP.apsWorkflow({
        keyword: '大货',
        orderType: 0,
        requireMainRow: true,
      })
    ).toEqual([wfRows[0]]);
    expect(apsWorkflowApi.queryOptions).toHaveBeenLastCalledWith({
      name: '大货',
      orderType: 0,
      requireMainRow: true,
    });
  });

  it('排产生产周期下拉透传名称、适用订单类型、仅启用与禁用状态参数，并保留字符串主键', async () => {
    const periodRows = [
      { value: '900719925474099801', label: '大货标准周期' },
      { value: '900719925474099802', label: '样板快速周期' },
    ];
    vi.mocked(apsPeriodApi.queryOptions).mockResolvedValueOnce({ data: periodRows } as never);
    expect(await COMMON_SELECT_LOADER_MAP.apsPeriod()).toBe(periodRows);
    expect(apsPeriodApi.queryOptions).toHaveBeenCalledWith(undefined);

    vi.mocked(apsPeriodApi.queryOptions).mockResolvedValueOnce({ data: [periodRows[0]] } as never);
    expect(
      await COMMON_SELECT_LOADER_MAP.apsPeriod({
        keyword: '大货',
        orderType: 0,
        onlyEnabled: true,
      })
    ).toEqual([periodRows[0]]);
    expect(apsPeriodApi.queryOptions).toHaveBeenLastCalledWith({
      name: '大货',
      orderType: 0,
      onlyEnabled: true,
    });

    vi.mocked(apsPeriodApi.queryOptions).mockResolvedValueOnce({ data: [periodRows[1]] } as never);
    expect(await COMMON_SELECT_LOADER_MAP.apsPeriod({ name: '样板', disabledFlag: 0 })).toEqual([periodRows[1]]);
    expect(apsPeriodApi.queryOptions).toHaveBeenLastCalledWith({ name: '样板', disabledFlag: 0 });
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
