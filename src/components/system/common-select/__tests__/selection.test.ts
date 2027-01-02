import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref } from 'vue';
import CommonSelect from '../index.vue';
import { COMMON_SELECT_LOADER_MAP, type CommonSelectParams, type CommonSelectType } from '../loaders';
import { accessoryReference, referenceId, selectReference, type ReferenceOption } from '../references';
import { errorReporter } from '/@/lib/error-reporter';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';

vi.mock('../loaders', () => ({
  COMMON_SELECT_LOADER_MAP: {
    annualSource: vi.fn().mockResolvedValue([]),
    schedule: vi.fn().mockResolvedValue([]),
    fabricQualityInspector: vi.fn().mockResolvedValue([]),
    notice: vi.fn().mockResolvedValue([]),
    mpsProduction: vi.fn().mockResolvedValue([]),
    mpsSampleEmployee: vi.fn().mockResolvedValue([]),
    mpsSampleWarehouse: vi.fn().mockResolvedValue([]),
    ruleDepartment: vi.fn().mockResolvedValue([]),
    deliverySupplier: vi.fn().mockResolvedValue([]),
    freightSupplier: vi.fn().mockResolvedValue([]),
    stockMaterialMonthWarehouse: vi.fn().mockResolvedValue([]),
    customer: vi.fn().mockResolvedValue([]),
    basicCompany: vi.fn().mockResolvedValue([]),
    fabricQualitySource: vi.fn().mockResolvedValue([]),
    accessoryQualitySource: vi.fn().mockResolvedValue([]),
    finance: vi.fn().mockResolvedValue([]),
    salesOrder: vi.fn().mockResolvedValue([]),
    department: vi.fn().mockResolvedValue([{ value: '90071992547409999', label: '研发部' }]),
    user: vi.fn().mockResolvedValue([{ value: '90071992547409999', label: '张三' }]),
  },
  excludeOptions: (options: ReferenceOption[], exclude: string[]) => options.filter((item) => !exclude.includes(item.value)),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

type Candidate = ReferenceOption & { label: string; disabled?: boolean };
interface ReferenceConfig {
  source: () => string | undefined;
  id: (row: Candidate) => string | undefined;
  enabled: () => boolean;
  rows: () => Candidate[];
  refreshKey: () => unknown;
}
const fields: ReferenceConfig[] = [];
const failed = ref(false);
const reading = ref(false);
const allowed = ref(true);
const sourceAvailable = ref(true);
const denied = ref(new Set<string>());
const initial = () => ({
  id: '81', loginStamp: 'A', departmentId: '3', permissionVersion: '1',
  permissionsReady: true, permissionRefreshing: false, fieldPermissionMap: new Map<string, boolean>(),
});
const profile = reactive(initial());
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get id() { return profile.id; },
    get loginStamp() { return profile.loginStamp; },
    get departmentId() { return profile.departmentId; },
    get permissionVersion() { return profile.permissionVersion; },
    get fieldPermissionMap() { return profile.fieldPermissionMap; },
    get permissionsReady() { return profile.permissionsReady; },
    get permissionRefreshing() { return profile.permissionRefreshing; },
    hasPermission: (permission: string) => !denied.value.has(permission),
    canViewField: (resource: string, key: string) => !denied.value.has(resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields(config: ReferenceConfig) {
    fields.push(config);
    return {
      failed,
      loading: reading,
      available: computed(() => sourceAvailable.value && !!config.source()),
      columns: computed(() => !sourceAvailable.value || !allowed.value || !config.enabled() ? [] : [{
        title: '档案·测试',
        companyDisplay(row: Candidate) {
          return config.id(row) === '7' ? '—' : '色组' + config.id(row);
        },
      }]),
    };
  },
}));

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  fields.length = 0;
  reading.value = failed.value = false;
  allowed.value = sourceAvailable.value = true;
  denied.value.clear();
  Object.assign(profile, initial());
  vi.clearAllMocks();
});

async function mount(
  multiple = false,
  value: string | string[] = '90071992547409999',
  type: keyof typeof COMMON_SELECT_LOADER_MAP = 'department',
  remoteSearch = false,
  historicalLabels?: Record<string, string>,
  historicalLabel?: string,
  params?: CommonSelectParams
) {
  const update = vi.fn();
  const change = vi.fn();
  const root = node('root');
  const app = renderer.createApp(CommonSelect, { type, multiple, value, remoteSearch, historicalLabels, historicalLabel, params, 'onUpdate:value': update, onChange: change });
  app.component('a-select', container('select'));
  app.component('a-popover', container('popover'));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return { select: () => all(root).find((item) => item.type === 'select')!, update, change };
}

describe('通用下拉单选和多选', () => {
  it('企划年度可显示和选择同值年份，其他来源和长编号仍隐藏且不可提交', async () => {
    for (const [annualSource, value, visible] of [
      ['productYear', '2027', true],
      ['productYear', '90071992547409999', false],
      ['seasonId', '2027', false],
    ] as const) {
      vi.mocked(COMMON_SELECT_LOADER_MAP.annualSource).mockResolvedValueOnce([{ value, label: value }]);
      const view = await mount(false, '', 'annualSource', false, undefined, undefined, { annualSource });
      const select = view.select().props;
      expect(select.options).toEqual([{ value, label: visible ? value : '—' }]);
      expect(select['filter-option'](value, select.options[0])).toBe(visible);
      select.onChange(value);
      if (visible) expect(view.update).toHaveBeenCalledWith(value);
      else expect(view.update).not.toHaveBeenCalled();
    }
  });
  it('排产选项缺失时不显示生产行主键，翻页保留已选的授权名称', async () => {
    const id = '90071992547409999';
    const hidden = await mount(false, id, 'schedule', true);
    expect(hidden.select().props.options).toEqual([{ value: id, label: '—', disabled: true }]);
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.schedule);
    const label = '生产单 A · 本行可新排 5';
    loader.mockResolvedValueOnce([{ value: id, label }]);
    const view = await mount(false, id, 'schedule', true);
    view.select().props.onSearch('生产单 B');
    await new Promise((resolve) => setTimeout(resolve, 280));
    await settle();
    expect(view.select().props.options).toEqual([{ value: id, label, disabled: true }]);
  });
  it('切换领料来源时清空旧候选，忽略旧请求，同条件重绘不重查', async () => {
    const root = node('root');
    const id = '90071992547409999';
    const sourceId = ref('1');
    const repaint = ref(false);
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.notice);
    let finish!: (options: { value: string; label: string }[]) => void;
    loader
      .mockResolvedValueOnce([{ value: id, label: '制单甲' }])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValueOnce([{ value: '8', label: '制单丙' }]);
    const app = renderer.createApp({
      render: () =>
        h(CommonSelect, {
          type: 'notice',
          remoteSearch: true,
          value: id,
          disabled: repaint.value,
          params: { kind: 'fabric', field: 'mpsId', sourceType: 'plan', sourceId: sourceId.value },
        }),
    });
    app.component('a-select', container('select'));
    app.component('a-popover', container('popover'));
    app.mount(root);
    cleanups.push(() => app.unmount());
    const options = () => all(root).find((item) => item.type === 'select')!.props.options;
    await settle();
    expect(options()).toEqual([{ value: id, label: '制单甲' }]);
    repaint.value = true;
    await settle();
    expect(loader).toHaveBeenCalledOnce();
    sourceId.value = '2';
    await settle();
    expect(options()).toEqual([{ value: id, label: '—', disabled: true }]);
    sourceId.value = '3';
    await settle();
    expect(loader).toHaveBeenLastCalledWith({ kind: 'fabric', field: 'mpsId', sourceType: 'plan', sourceId: '3', selectedId: id, keyword: '' });
    finish([{ value: id, label: '制单乙' }]);
    await settle();
    expect(options()).toEqual([
      { value: '8', label: '制单丙' },
      { value: id, label: '—', disabled: true },
    ]);
  });
  it('制单和物料月结远程选择不展示内部主键，翻页后保留已选名称', async () => {
    const id = '90071992547409999';
    const hidden = await mount(false, id, 'mpsProduction', true);
    expect(hidden.select().props.options).toEqual([{ value: id, label: '—', disabled: true }]);
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.stockMaterialMonthWarehouse);
    loader.mockResolvedValueOnce([{ value: id, label: '面料仓' }]);
    const view = await mount(false, id, 'stockMaterialMonthWarehouse', true);
    view.select().props.onSearch('辅料');
    await new Promise((resolve) => setTimeout(resolve, 280));
    await settle();
    expect(loader).toHaveBeenLastCalledWith({ selectedId: id, keyword: '辅料' });
    expect(view.select().props.options).toEqual([{ value: id, label: '面料仓', disabled: true }]);
  });
  it('检验员历史值仅显示当前关联的授权姓名，缺失时不回退主键', async () => {
    const id = '90071992547409999';
    const history = await mount(false, id, 'fabricQualityInspector', true, { [id]: '李华' });
    expect(history.select().props.options).toEqual([{ value: id, label: '李华', disabled: true }]);
    const hidden = await mount(false, id, 'fabricQualityInspector', true);
    expect(hidden.select().props.options).toEqual([{ value: id, label: '—', disabled: true }]);
  });
  it('单选沿用字符串值，清空发出undefined', async () => {
    vi.mocked(COMMON_SELECT_LOADER_MAP.department).mockResolvedValueOnce([{ value: '8', label: '部门乙' }]);
    const view = await mount();
    expect(COMMON_SELECT_LOADER_MAP.department).toHaveBeenCalledOnce();
    expect(view.select().props.value).toBe('90071992547409999');
    expect(view.select().props.mode).toBeUndefined();
    view.select().props.onChange('8');
    expect(view.update).toHaveBeenLastCalledWith('8');
    view.select().props.onChange(undefined);
    expect(view.change).toHaveBeenLastCalledWith(undefined);
  });

  it('多选回显字符串数组，选择和清空都发出数组', async () => {
    vi.mocked(COMMON_SELECT_LOADER_MAP.user).mockResolvedValueOnce([{ value: '8', label: '成员乙' }]);
    const view = await mount(true, ['90071992547409999'], 'user');
    expect(COMMON_SELECT_LOADER_MAP.user).toHaveBeenCalledOnce();
    expect(view.select().props).toMatchObject({ mode: 'multiple', value: ['90071992547409999'] });
    view.select().props.onChange(['90071992547409999', '8']);
    expect(view.update).toHaveBeenLastCalledWith(['90071992547409999', '8']);
    view.select().props.onChange(undefined);
    expect(view.change).toHaveBeenLastCalledWith([]);
  });

  it('首次加载失败时通过 kebab-case 下拉展开事件重试加载', async () => {
    const error = new Error('网络异常');
    vi.mocked(COMMON_SELECT_LOADER_MAP.department)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce([{ value: '90071992547409999', label: '研发部' }]);
    const view = await mount();
    expect(errorReporter.captureError).toHaveBeenCalledWith(error);
    expect(view.select().props.onDropdownVisibleChange).toBeTypeOf('function');
    view.select().props.onDropdownVisibleChange(true);
    await settle();
    expect(COMMON_SELECT_LOADER_MAP.department).toHaveBeenCalledTimes(2);
    expect(view.select().props.options).toEqual([{ value: '90071992547409999', label: '研发部' }]);
  });
});

it('远程检索把关键字和选中值交给既有loader，保留字符串主键', async () => {
  const view = await mount(false, '90071992547409999', 'department', true);
  view.select().props.onSearch('研发');
  await new Promise((resolve) => setTimeout(resolve, 280));
  await settle();
  expect(COMMON_SELECT_LOADER_MAP.department).toHaveBeenLastCalledWith({ keyword: '研发', selectedId: '90071992547409999' });
  expect(view.select().props['filter-option']).toBe(false);
});

it('仓库的多选客户按授权标签回显失效项，移除后不串位也不展示主键', async () => {
  const view = await mount(true, ['8', '9'], 'customer', false, { '8': '锦色', '9': '青禾' });
  view.select().props.onChange(['9']);
  await settle();
  expect(view.select().props.options).toEqual([{ value: '9', label: '青禾（已停用）', disabled: false }]);
});
it('部门候选加载失败时只显示授权的历史名称', async () => {
  vi.mocked(COMMON_SELECT_LOADER_MAP.department).mockRejectedValueOnce(new Error('加载失败'));
  const view = await mount(false, '9', 'department', false, { '9': '生产部' });
  expect(view.select().props.options).toEqual([{ value: '9', label: '生产部', disabled: true }]);
});

it('缺失候选、历史文字或候选名称等于主键时都不直出主键', async () => {
  const id = '90071992547409999';
  const hidden = await mount(false, id, 'finance');
  expect(hidden.select().props.options).toEqual([{ value: id, label: '—', disabled: true }]);
  const history = await mount(false, id, 'customer', false, { [id]: id });
  expect(history.select().props.options).toEqual([{ value: id, label: '—', disabled: true }]);
  vi.mocked(COMMON_SELECT_LOADER_MAP.salesOrder).mockResolvedValueOnce([{ value: id, label: id }]);
  const invalid = await mount(false, id, 'salesOrder');
  expect(invalid.select().props.options).toEqual([{ value: id, label: '—' }]);
});

it('旧式接单公司历史名称按原关联键绑定，换序与移除不会串位，未知项不能由旧点击加入', async () => {
  const view = await mount(true, ['8', '9'], 'basicCompany', false, undefined, '锦色、青禾');
  view.select().props.onChange(['9', '8']);
  await settle();
  expect(view.select().props.options).toEqual([
    { value: '9', label: '青禾（已失效）', disabled: false },
    { value: '8', label: '锦色（已失效）', disabled: false },
  ]);
  view.select().props.onChange(['9', '7']);
  await settle();
  expect(view.update).toHaveBeenCalledTimes(1);
  expect(view.select().props.value).toEqual(['9', '8']);
  view.select().props.onChange(['9']);
  await settle();
  expect(view.select().props.options).toEqual([{ value: '9', label: '青禾（已失效）', disabled: false }]);
});

it('远程多选仅回显当前勾选的授权名称，检索失败时清除旧候选及跨页缓存', async () => {
  const error = new Error('查询失败');
  vi.mocked(COMMON_SELECT_LOADER_MAP.schedule)
    .mockResolvedValueOnce([{ value: '8', label: '生产单甲' }, { value: '9', label: '生产单乙' }])
    .mockResolvedValueOnce([{ value: '7', label: '生产单丙' }])
    .mockRejectedValueOnce(error);
  const view = await mount(true, ['8', '9', '10'], 'schedule', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    view.select().props.onSearch('丙');
    vi.advanceTimersByTime(260);
    await settle();
    expect(view.select().props.options).toEqual([
      { value: '7', label: '生产单丙' },
      { value: '8', label: '生产单甲', disabled: false },
      { value: '9', label: '生产单乙', disabled: false },
      { value: '10', label: '—', disabled: false },
    ]);
    view.select().props.onChange(['9']);
    await settle();
    expect(view.select().props.options.map((row: Candidate) => row.label)).toEqual(['生产单丙', '生产单乙']);
    view.select().props.onSearch('丁');
    vi.advanceTimersByTime(260);
    await settle();
    expect(errorReporter.captureError).toHaveBeenCalledWith(error);
    expect(view.select().props.options).toEqual([{ value: '9', label: '—', disabled: false }]);
    expect(view.change).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

async function mountReferences(
  options: Candidate[],
  {
    type = 'customer', params = {}, value = '8', excluded = [],
  }: { type?: CommonSelectType; params?: CommonSelectParams; value?: string | string[]; excluded?: string[] } = {}
) {
  const root = node('root');
  const start = ref(0);
  const query = ref(params);
  const change = vi.fn();
  const update = vi.fn();
  const optionChange = vi.fn();
  const loader = COMMON_SELECT_LOADER_MAP[type] as (params?: CommonSelectParams) => Promise<Candidate[]>;
  vi.mocked(loader).mockResolvedValueOnce(options);
  const app = renderer.createApp({
    render: () => h(CommonSelect, {
      type, params: query.value, value, excludeValues: excluded, multiple: Array.isArray(value),
      historicalLabels: { '99': '旧档案' }, 'dropdown-style': { maxWidth: '80vw' },
      onChange: change, 'onUpdate:value': update, onOptionChange: optionChange,
    }),
  });
  app.component('a-select', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('select', attrs,
      (attrs.options as Candidate[]).slice(start.value, start.value + 2).flatMap((row) => slots.option?.(row) ?? [])),
  }));
  app.component('a-popover', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('popover', attrs,
      [...(slots.default?.() ?? []), ...(attrs.open ? slots.content?.() ?? [] : [])]),
  }));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const element = (type: string) => all(root).find((item) => item.type === type);
  const select = () => element('select')!.props;
  const inspect = async (open: boolean) => {
    element('popover')!.props['onUpdate:open'](open);
    await settle();
  };
  return { root, select, inspect, element, start, query, change, update, optionChange };
}

describe('通用下拉权限和在途候选', () => {
  it.each([
    ['mpsSampleEmployee', 'system:user:query'],
    ['mpsSampleEmployee', 'mps:sample:query'],
    ['mpsSampleEmployee', 'systemUser.realName'],
    ['mpsSampleEmployee', 'mpsSample.employeeId'],
    ['mpsSampleWarehouse', 'mps:sample:query'],
    ['mpsSampleWarehouse', 'stock:otherout:query'],
    ['mpsSampleWarehouse', 'basic:warehouse:query'],
    ['mpsSampleWarehouse', 'mpsSample.warehouseId'],
    ['ruleDepartment', 'system:department:query'],
    ['deliverySupplier', 'partner:supplieraddress:query'],
    ['deliverySupplier', 'partnerSupplierAddress.supplierId'],
    ['freightSupplier', 'basic:freight:query'],
    ['freightSupplier', 'partnerSupplier.name'],
    ['mpsProduction', 'mps:order:transfer'],
    ['stockMaterialMonthWarehouse', 'supply:inbound:inventory'],
    ['fabricQualityInspector', 'supplyFabricQuality.inspectorId'],
    ['fabricQualitySource', 'supply:fabricquality:transfer'],
  ] as const)('%s 缺少 %s 时选项不加载且已失效的点击无效', async (type, permission) => {
    denied.value.add(permission);
    const view = await mount(false, '8', type, true, { '8': '失效名称' });
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP[type]);
    expect(loader).not.toHaveBeenCalled();
    expect(view.select().props.disabled).toBe(true);
    expect(view.select().props.options).toEqual([{ value: '8', label: '—', disabled: true }]);
    const old = view.select().props.onChange;
    denied.value.delete(permission);
    await settle();
    expect(loader).toHaveBeenCalledOnce();
    old(undefined);
    expect(view.update).not.toHaveBeenCalled();
  });
  it('人员查询换代时先终止旧选中项的后续读取，按新授权重新取人', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.mpsSampleEmployee);
    const view = await mount(false, '8', 'mpsSampleEmployee', true);
    const [params, current] = loader.mock.calls[0];
    expect(params).toEqual({ keyword: '', selectedId: '8' });
    expect(current?.()).toBe(true);
    profile.permissionVersion = '2';
    expect(current?.()).toBe(false);
    await settle();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(loader.mock.calls[1][1]?.()).toBe(true);
    expect(view.change).not.toHaveBeenCalled();
  });
  it('搜索未返回时宿主切换到列表已有的人员，旧人员的补查失效', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.mpsSampleEmployee);
    const selected = ref('8');
    let finish!: (options: Candidate[]) => void;
    loader.mockResolvedValueOnce([{ value: '8', label: '甲' }, { value: '9', label: '乙' }])
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce([{ value: '9', label: '乙' }]);
    const root = node('root');
    const app = renderer.createApp(defineComponent({
      setup: () => () => h(CommonSelect, { type: 'mpsSampleEmployee', value: selected.value, remoteSearch: true }),
    }));
    app.component('a-select', container('select'));
    app.component('a-popover', container('popover'));
    app.mount(root);
    cleanups.push(() => app.unmount());
    const select = () => all(root).find((item) => item.type === 'select')!;
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      select().props.onSearch('乙');
      vi.advanceTimersByTime(260);
      await settle();
      const current = loader.mock.calls[1][1];
      expect(current?.()).toBe(true);
      selected.value = '9';
      await settle();
      expect(current?.()).toBe(false);
      expect(loader.mock.calls[2][0]).toEqual({ keyword: '乙', selectedId: '9' });
      finish([{ value: '8', label: '旧结果' }]);
      await settle();
      expect(select().props.options).toEqual([{ value: '9', label: '乙' }]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('在新的一页可用后，旧页的搜索与选中事件不触发新查询或修改', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.department);
    loader.mockResolvedValueOnce([{ value: '8', label: '第一页' }]).mockResolvedValueOnce([{ value: '9', label: '第二页' }]);
    const view = await mount(false, '8', 'department', true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { onSearch, onChange } = view.select().props;
      onSearch('第二页');
      vi.advanceTimersByTime(260);
      await settle();
      onSearch('第一轮迟到');
      onChange('9');
      vi.advanceTimersByTime(260);
      await settle();
      expect(loader).toHaveBeenCalledTimes(2);
      expect(view.change).not.toHaveBeenCalled();
      view.select().props.onChange('9');
      expect(view.update).toHaveBeenCalledExactlyOnceWith('9');
    } finally {
      vi.useRealTimers();
    }
  });
  it('重试中的下拉反复展开不会同时占用多次相同查询', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.department);
    let finish!: (options: Candidate[]) => void;
    loader.mockRejectedValueOnce(new Error('加载失败')).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const view = await mount();
    view.select().props.onDropdownVisibleChange(true);
    view.select().props.onDropdownVisibleChange(false);
    view.select().props.onDropdownVisibleChange(true);
    expect(loader).toHaveBeenCalledTimes(2);
    finish([{ value: '8', label: '新候选' }]);
    await settle();
    expect(view.select().props.options[0].label).toBe('新候选');
  });
  it('同一岗位缩小范围后清掉候选、已选和浮层名称，保留宿主主键，当前授权回读后才可切换', async () => {
    const view = await mountReferences([{ value: '8', label: '原客户' }, { value: '9', label: '原候选' }]);
    await view.inspect(true);
    expect(content(view.root)).toContain('原客户');
    const stale = view.select().onChange;
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.customer);
    let finish!: (options: Candidate[]) => void;
    loader.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    profile.permissionVersion = '2';
    stale('9');
    await settle();
    expect(view.select().value).toBe('8');
    expect(view.select().options).toEqual([{ value: '8', label: '—', disabled: true }]);
    expect(view.element('popover')).toBeUndefined();
    expect(view.select().title).toBeUndefined();
    expect(fields[0].rows()).toEqual([]);
    finish([{ value: '9', label: '当前候选' }]);
    await settle();
    expect(loader).toHaveBeenCalledTimes(2);
    stale('9');
    view.select().onChange('42');
    expect(view.change).not.toHaveBeenCalled();
    expect(view.update).not.toHaveBeenCalled();
    expect(view.optionChange).not.toHaveBeenCalled();
    view.select().onChange('9');
    expect(view.update).toHaveBeenCalledExactlyOnceWith('9');
    expect(view.optionChange).toHaveBeenCalledExactlyOnceWith('9', '当前候选');
  });
  it('范围切换时撤销再恢复，第一轮迟到的同键响应和旧点击都不能复用', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.customer);
    const view = await mountReferences([{ value: '8', label: '第一轮' }]);
    const previous = view.select().onChange;
    let finish!: (options: Candidate[]) => void;
    loader.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    profile.departmentId = '4';
    await settle();
    loader.mockResolvedValueOnce([{ value: '8', label: '已恢复' }, { value: '9', label: '允许新选' }]);
    denied.value.add('customer:archive:query');
    profile.departmentId = '3';
    denied.value.delete('customer:archive:query');
    await settle();
    finish([{ value: '8', label: '迟到' }]);
    await settle();
    expect(view.select().options.map((item: Candidate) => item.label)).toEqual(['已恢复', '允许新选']);
    previous('9');
    expect(view.update).not.toHaveBeenCalled();
    expect(loader).toHaveBeenCalledTimes(3);
  });
  it('没有来源查询权和权限同步中均不读，不用历史文字恢复；换账号不沿用旧选中键', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.customer);
    denied.value.add('customer:archive:query');
    const view = await mount(false, '8', 'customer', true, { '8': '原名称' });
    expect(view.select().props.disabled).toBe(true);
    expect(view.select().props.options).toEqual([{ value: '8', label: '—', disabled: true }]);
    view.select().props.onDropdownVisibleChange(true);
    denied.value.delete('customer:archive:query');
    profile.permissionRefreshing = true;
    await settle();
    expect(loader).not.toHaveBeenCalled();
    loader.mockResolvedValueOnce([{ value: '8', label: '核实后名称' }]);
    profile.permissionVersion = '2';
    profile.permissionRefreshing = false;
    await settle();
    expect(view.select().props.options).toEqual([{ value: '8', label: '核实后名称' }]);
    profile.id = '82';
    profile.loginStamp = 'B';
    await settle();
    expect(view.select().props.options).toEqual([{ value: '8', label: '—', disabled: true }]);
    view.select().props.onChange(undefined);
    expect(view.update).not.toHaveBeenCalled();
    expect(loader).toHaveBeenCalledTimes(1);
  });
  it('多选撤权后清除历史、跨页缓存和潜在失效项，保留原始顺序，重授后只接受当前新增项', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.schedule);
    loader.mockResolvedValueOnce([{ value: '8', label: '第一页' }]).mockResolvedValueOnce([{ value: '9', label: '第二页' }]);
    const view = await mount(true, ['8', '9', '10'], 'schedule', true, { '10': '停用名称' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      view.select().props.onSearch('下一页');
      vi.advanceTimersByTime(260);
      await settle();
      expect(view.select().props.options.map((item: Candidate) => item.label)).toEqual(['第二页', '第一页', '停用名称']);
      const old = view.select().props;
      old.onSearch('旧条件');
      profile.permissionsReady = false;
      await settle();
      old.onSearch('重发');
      old.onChange([]);
      vi.advanceTimersByTime(260);
      await settle();
      expect(loader).toHaveBeenCalledTimes(2);
      expect(view.select().props.options.map((item: Candidate) => item.label)).toEqual(['—', '—', '—']);
      expect(view.select().props.value).toEqual(['8', '9', '10']);
      loader.mockResolvedValueOnce([{ value: '9', label: '已核第二页' }, { value: '11', label: '新项' }]);
      profile.permissionsReady = true;
      await settle();
      expect(loader).toHaveBeenLastCalledWith({ keyword: '', selectedId: undefined });
      expect(view.select().props.options.map((item: Candidate) => item.label)).toEqual(['已核第二页', '新项', '—', '—']);
      old.onChange(['11']);
      view.select().props.onChange(['9', '12']);
      expect(view.update).not.toHaveBeenCalled();
      view.select().props.onChange(['10', '9', '11']);
      expect(view.update).toHaveBeenCalledExactlyOnceWith(['10', '9', '11']);
      view.select().props.onChange([]);
      expect(view.change).toHaveBeenLastCalledWith([]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('切页期间不接受旧点击，查询失败和撤权重授都不能从字符串历史标签恢复姓名', async () => {
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.department);
    loader.mockResolvedValueOnce([{ value: '9', label: '旧候选' }]).mockRejectedValueOnce(new Error('未能复核'));
    const view = await mount(false, '8', 'department', true, undefined, '历史名称');
    expect(view.select().props.options[1].label).toContain('历史名称');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const stale = view.select().props.onChange;
      view.select().props.onSearch('查询');
      stale('9');
      profile.permissionVersion = '2';
      await settle();
      vi.advanceTimersByTime(280);
      await settle();
      expect(loader).toHaveBeenCalledTimes(2);
      expect(view.select().props.options).toEqual([{ value: '8', label: '—', disabled: true }]);
      loader.mockResolvedValueOnce([{ value: '9', label: '现候选' }]);
      view.select().props.onDropdownVisibleChange(true);
      await settle();
      stale('9');
      expect(view.update).not.toHaveBeenCalled();
      view.select().props.onChange('9');
      expect(view.change).toHaveBeenCalledExactlyOnceWith('9');
    } finally {
      vi.useRealTimers();
    }
  });
  it('权限表换代、旧命中停用或排除、选择器卸载后的回调均不写入', async () => {
    const view = await mountReferences([{ value: '8', label: '旧项' }], { excluded: ['11'] });
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.customer);
    const candidates: Candidate[] = [
      { value: '9', label: '停用', disabled: true },
      { value: '11', label: '排除' },
      { value: '14', label: '新项' },
    ];
    loader.mockResolvedValueOnce(candidates);
    profile.fieldPermissionMap = new Map();
    await settle();
    const events = view.select();
    events.onChange('9');
    events.onChange('11');
    events.onChange('8');
    expect(view.change).not.toHaveBeenCalled();
    let reject!: (error: Error) => void;
    loader.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    profile.permissionVersion = '3';
    await settle();
    cleanups.pop()!();
    reject(new Error('旧请求'));
    events.onChange('14');
    await settle();
    expect(errorReporter.captureError).not.toHaveBeenCalled();
    expect(view.update).not.toHaveBeenCalled();
    expect(view.change).not.toHaveBeenCalled();
  });
});

describe('共享候选与已选档案只读展示', () => {
  it('单条候选转为已选时即使来源主键集合相同也重新核实动态值', async () => {
    const view = await mountReferences([{ value: '8', label: '客户甲' }], { value: '' });
    view.select().onDropdownVisibleChange(true);
    await settle();
    const source = fields[0];
    const ids = () => source.rows().map(source.id);
    expect(ids()).toEqual(['8']);
    const candidate = source.refreshKey();
    view.select().onChange('8');
    await settle();
    expect(ids()).toEqual(['8']);
    const selected = source.refreshKey();
    expect(selected).not.toBe(candidate);
    view.select().onFocus();
    view.select().onDropdownVisibleChange(false);
    await settle();
    expect(ids()).toEqual(['8']);
    expect(source.refreshKey()).toBe(selected);
    expect(view.update).toHaveBeenCalledWith('8');
  });
  it('收起再展开仅读取当前虚拟窗口，长名称在候选标题和已选资料中保留全文', async () => {
    const label = '长客户名称'.repeat(55);
    const view = await mountReferences([
      { value: '1', label: '甲' }, { value: '2', label: '乙' }, { value: '3', label: '丙' }, { value: '7', label },
    ], { value: '7' });
    view.select().onDropdownVisibleChange(true);
    await settle();
    expect(fields[0].rows().map(fields[0].id)).toEqual(['7', '1', '2']);
    view.select().onDropdownVisibleChange(false);
    view.start.value = 2;
    await settle();
    expect(fields[0].enabled()).toBe(false);
    expect(content(view.root)).not.toContain('色组');
    view.select().onDropdownVisibleChange(true);
    await settle();
    expect(fields[0].rows().map(fields[0].id)).toEqual(['7', '3']);
    expect(all(view.root).some((item) => item.props.title === label)).toBe(true);
    view.select().onDropdownVisibleChange(false);
    await settle();
    await view.inspect(true);
    expect(content(view.element('popover')!)).toContain(label);
    expect(view.change).not.toHaveBeenCalled();
  });

  it('浮层由隐藏转为可见后只聚焦一次，关窗重开和焦点移走后忽略迟到的尺寸变化', async () => {
    const view = await mountReferences([{ value: '8', label: '甲' }]);
    const button = view.element('button')!;
    // 内存渲染器用普通对象表示按钮，Vue 模板 ref 会代理它。模拟文档需返回同一个按钮实例。
    const ownerDocument = reactive({ body: node('body'), activeElement: button });
    const focus = vi.fn();
    const disconnect = vi.fn();
    let measure!: (width: number, height: number) => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(report: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        measure = (width, height) => report([{ contentRect: { width, height } }]);
      }
      observe(el: HTMLElement) {
        Object.assign(el, { focus, ownerDocument, isConnected: true });
      }
      disconnect = disconnect;
    });
    try {
      await view.inspect(true);
      measure(0, 0);
      expect(focus).not.toHaveBeenCalled();
      expect(disconnect).not.toHaveBeenCalled();
      measure(200, 40);
      measure(200, 80);
      expect(focus).toHaveBeenCalledOnce();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(disconnect).toHaveBeenCalledOnce();
      await view.inspect(false);

      focus.mockClear();
      await view.inspect(true);
      const stale = measure;
      await view.inspect(false);
      expect(disconnect).toHaveBeenCalledTimes(2);
      await view.inspect(true);
      stale(200, 40);
      expect(focus).not.toHaveBeenCalled();
      ownerDocument.activeElement = node('input');
      measure(200, 40);
      expect(focus).not.toHaveBeenCalled();
      await view.inspect(false);

      ownerDocument.activeElement = ownerDocument.body;
      await view.inspect(true);
      measure(200, 40);
      expect(focus).toHaveBeenCalledOnce();
      expect(view.change).not.toHaveBeenCalled();
      expect(view.update).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('读屏关联已选资料区域，Esc 仅收起资料并归还焦点，Tab 继续原生导航', async () => {
    const view = await mountReferences([{ value: '8', label: '甲' }]);
    const button = view.element('button')!;
    const focus = vi.fn();
    Object.assign(button, { focus });
    for (const key of ['Escape', 'Tab']) {
      await view.inspect(true);
      const panel = all(view.root).find((item) => item.props.role === 'region')!;
      expect(panel.props).toMatchObject({ 'aria-label': '已选档案资料', tabindex: '0' });
      expect(panel.props.id).toBeTruthy();
      expect(button.props['aria-controls']).toBe(panel.props.id);
      const stopPropagation = vi.fn();
      const preventDefault = vi.fn();
      panel.props.onKeydown({ key, stopPropagation, preventDefault });
      await settle();
      expect(stopPropagation).toHaveBeenCalledOnce();
      expect(preventDefault).toHaveBeenCalledTimes(key === 'Escape' ? 1 : 0);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(button.props['aria-expanded']).toBe(false);
      expect(button.props['aria-controls']).toBeUndefined();
      expect(view.change).not.toHaveBeenCalled();
      focus.mockClear();
    }
  });

  it('只读取已打开下拉的可见候选与已选项，滚动换键，已选名称与保存值保持原样', async () => {
    const id = '90071992547409999';
    const choices = ['1', '2', '3', '4', '5', id].map((value) => ({ value, label: '客户' + value }));
    const view = await mountReferences(choices, { value: id });
    expect(fields[0].source()).toBe('customer');
    expect(fields.every((field) => !field.enabled() && !field.rows().length)).toBe(true);
    expect(view.select()['dropdown-style']).toEqual({ maxWidth: '80vw' });
    expect(view.select()['dropdown-match-select-width']).toBeUndefined();
    view.select().onDropdownVisibleChange(true);
    await settle();
    const ids = () => fields[0].rows().map(fields[0].id);
    expect(ids()).toEqual([id, '1', '2']);
    expect(fields[1].enabled()).toBe(false);
    expect(view.select()['dropdown-style']).toMatchObject({ maxWidth: '80vw', minWidth: expect.stringContaining('440px') });
    expect(view.select()['dropdown-style'].minWidth).toContain('80vw');
    expect(view.select()['dropdown-match-select-width']).toBe(440);
    expect(content(view.root)).toContain('测试 色组1');
    expect(view.select().options).toEqual(choices);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      view.start.value = 1;
      await settle();
      expect(fields[0].enabled()).toBe(false);
      vi.advanceTimersByTime(50);
      view.start.value = 2;
      await settle();
      vi.advanceTimersByTime(50);
      await settle();
      expect(fields[0].enabled()).toBe(false);
      vi.advanceTimersByTime(40);
      await settle();
    } finally {
      vi.useRealTimers();
    }
    expect(ids()).toEqual([id, '3', '4']);
    expect(content(view.root)).not.toContain('色组1');
    view.select().onChange('4');
    await settle();
    expect(ids()).toEqual(['4', '3']);
    expect(view.optionChange).toHaveBeenCalledWith('4', '客户4');
    expect(view.change).toHaveBeenCalledWith('4');
    expect(view.update).toHaveBeenCalledWith('4');
    view.start.value = 3;
    await settle();
    view.select().onDropdownVisibleChange(false);
    await settle();
    expect(fields.every((field) => !field.enabled())).toBe(true);
    expect(content(view.root)).not.toContain('测试');
    expect(view.select()['dropdown-match-select-width']).toBeUndefined();
    view.select().onFocus();
    await settle();
    expect(ids()).toEqual(['4']);
    view.select().onBlur();
    await settle();
    expect(fields[0].enabled()).toBe(false);
  });

  it('来源无动态资源或已撤销授权时移除已选查看入口和字段标题，普通选择保持可用', async () => {
    sourceAvailable.value = false;
    const view = await mountReferences([{ value: '8', label: '甲' }]);
    expect(view.element('button')).toBeUndefined();
    sourceAvailable.value = true;
    await settle();
    await view.inspect(true);
    expect(content(view.root)).toContain('色组8');
    sourceAvailable.value = false;
    await settle();
    expect(view.element('button')).toBeUndefined();
    expect(view.select().title).toBeUndefined();
    expect(content(view.root)).not.toContain('色组8');
    expect(view.select().options).toEqual([{ value: '8', label: '甲' }]);
  });

  it('多选按当前勾选顺序，键盘按钮查看和退出，失效、无权、加载中或失败均不展示旧扩展', async () => {
    const view = await mountReferences([
      { value: '8', label: '甲' }, { value: '7', label: '乙' }, { value: '5', label: '丙' },
      { value: '4', label: '丁', disabled: true }, { value: '6', label: '戊' },
      { value: '10', label: '10' },
    ], { value: ['5', '8', '99', '4', '6', '7', '10'], excluded: ['6'] });
    expect(view.element('button')?.props).toMatchObject({ type: 'button', 'aria-label': '查看已选档案资料', 'aria-expanded': false });
    const stopPropagation = vi.fn();
    const preventDefault = vi.fn();
    const keydown = (key: string) => view.element('button')!.props.onKeydown({ key, stopPropagation, preventDefault });
    keydown('Escape');
    expect(stopPropagation).not.toHaveBeenCalled();
    keydown('Enter');
    keydown(' ');
    expect(stopPropagation).toHaveBeenCalledTimes(2);
    expect(preventDefault).not.toHaveBeenCalled();
    await view.inspect(true);
    expect(view.element('button')?.props['aria-expanded']).toBe(true);
    expect(fields[0].rows().map(fields[0].id)).toEqual(['5', '8', '7']);
    expect(content(view.element('popover')!)).toBe('丙测试 色组5甲测试 色组8乙');
    expect(view.select()['aria-description']).toBe('丙　测试 色组5\n甲　测试 色组8');
    for (const flag of [failed, reading, allowed]) {
      flag.value = !flag.value;
      await settle();
      expect(content(view.root)).not.toContain('色组');
      expect(view.select().title).toBeUndefined();
      flag.value = !flag.value;
    }
    keydown('Escape');
    expect(preventDefault).toHaveBeenCalledOnce();
    await settle();
    expect(view.element('popover')?.props.open).toBe(false);
    expect(view.change).not.toHaveBeenCalled();
    view.select().onChange(['99']);
    await settle();
    expect(view.element('button')).toBeUndefined();
    expect(fields[0].enabled()).toBe(false);
  });

  it('已选项切换往来类型后不能保留原名称的扩展资料', async () => {
    const view = await mountReferences([{ value: '8', label: '甲' }], {
      type: 'finance', params: { financeKind: 'payableopening', financeField: 'partnerId', partnerType: 'SUPPLIER' },
    });
    await view.inspect(true);
    expect(fields[0].source()).toBe('partnerSupplier');
    expect(content(view.root)).toContain('色组8');
    view.query.value = { ...view.query.value, partnerType: 'FACTORY' };
    await settle();
    expect(fields[0].source()).toBe('partnerFactory');
    expect(view.element('popover')).toBeUndefined();
    expect(fields[0].enabled()).toBe(false);
    expect(content(view.root)).not.toContain('色组8');
  });

  it('只从排产候选的授权单头键读扩展，原单行主键仍用于保存', async () => {
    const id = '90071992547409999';
    const view = await mountReferences([
      { value: '8', label: '生产行', referenceKeys: { productionId: { source: 'productionOrder', id } } },
      { value: '9', label: '无映射行' },
    ], { type: 'schedule', params: { scheduleField: 'productionId' } });
    view.select().onDropdownVisibleChange(true);
    await settle();
    expect(fields[0].rows().map(fields[0].id)).toEqual([id]);
    expect(content(view.root)).toContain('色组' + id);
    expect(view.select().options[0]).toEqual({ value: '8', label: '生产行' });
    view.select().onChange('8');
    expect(view.optionChange).toHaveBeenCalledWith('8', '生产行');
  });

  it('销售成本按面料和辅料各自的查询、编码和名称权限读档，撤权后不保留展示', async () => {
    const view = await mountReferences([{ value: '8', label: '成本物料' }], {
      type: 'salesOrder', params: { salesField: 'costMaterialId' },
    });
    await view.inspect(true);
    const loader = vi.mocked(COMMON_SELECT_LOADER_MAP.salesOrder);
    loader.mockResolvedValueOnce([{ value: '8', label: '已核辅料' }]);
    for (const key of ['materialItem.code', 'materialItem.name', 'material:item:query']) {
      denied.value = new Set([key]);
      await settle();
      expect(view.select().options[0].label).toBe('已核辅料');
      await view.inspect(true);
      expect(fields.map(field => field.source())).toEqual([undefined, 'materialAccessory']);
      expect(fields.map(field => field.enabled())).toEqual([false, true]);
      expect(content(view.root)).toContain('色组8');
    }
    loader.mockResolvedValueOnce([{ value: '8', label: '已核面料' }]);
    for (const key of ['materialAccessory.code', 'materialAccessory.name', 'material:accessory:query']) {
      denied.value = new Set([key]);
      await settle();
      expect(view.select().options[0].label).toBe('已核面料');
      await view.inspect(true);
      expect(fields.map(field => field.source())).toEqual(['materialItem', undefined]);
      expect(fields.map(field => field.enabled())).toEqual([true, false]);
    }
    denied.value = new Set(['materialItem.name', 'materialAccessory.code']);
    await settle();
    expect(fields.every(field => !field.enabled())).toBe(true);
    expect(view.element('popover')).toBeUndefined();
    expect(content(view.root)).not.toContain('色组');
    denied.value = new Set(['salesOrder.costs']);
    await settle();
    expect(fields.every(field => !field.source())).toBe(true);
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it('面料采购检验分别读采购头和确切的物料关联，选中和提交保留采购行与原始标签', async () => {
    const materialId = '9223372036854775807';
    const key = { source: 'materialItem', id: materialId };
    const view = await mountReferences([
      { value: '8', label: '采购行', materialId, referenceKeys: { sourceId: { source: 'fabricPurchase', id: '37' }, materialId: key } },
      { value: '9', label: '其他行', materialId, referenceKeys: { materialId: { ...key, id: '22' } } },
    ], { type: 'fabricQualitySource', params: { inspectionSource: 'PURCHASE' } });
    view.select().onDropdownVisibleChange(true);
    await settle();
    expect(fields.map(field => field.source())).toEqual(['fabricPurchase', 'materialItem']);
    expect(fields.map(field => field.rows().map(field.id))).toEqual([['37'], [materialId]]);
    expect(view.select().options).toEqual([{ value: '8', label: '采购行' }, { value: '9', label: '其他行' }]);
    expect(content(view.root)).toContain('测试 色组37　物料·测试 色组' + materialId);
    expect(content(view.root)).not.toContain('色组undefined');
    view.select().onChange('8');
    expect(view.optionChange).toHaveBeenCalledWith('8', '采购行');
    denied.value.add('supplyFabricQuality.materialId');
    await settle();
    expect(fields[1].enabled()).toBe(false);
    expect(content(view.root)).toContain('色组37');
    expect(content(view.root)).not.toContain(materialId);
  });

  it('辅料收货只使用本类物料关联，缺少字段、错类、非字符串或越界时不触发读取', async () => {
    const source = 'materialAccessory';
    const key = (id: string) => ({ materialId: { source, id } });
    const view = await mountReferences([
      { value: '8', label: '收货甲', materialId: '52', referenceKeys: key('52') },
      { value: '9', label: '收货乙', materialId: '17', referenceKeys: { materialId: { source: 'materialItem', id: '17' } } },
    ], { type: 'accessoryQualitySource', params: { inspectionSource: 'RECEIPT' } });
    view.select().onDropdownVisibleChange(true);
    await settle();
    expect(fields.map(field => field.source())).toEqual(['supplyReceipt', source]);
    expect(fields[1].rows().map(fields[1].id)).toEqual(['52']);
    expect(content(view.root)).toContain('物料·测试 色组52');
    expect(content(view.root)).not.toContain('色组17');
    denied.value.add('materialAccessory.code');
    await settle();
    expect(fields.every(field => !field.enabled())).toBe(true);
    expect(content(view.root)).not.toContain('色组52');
    expect(view.select().disabled).toBe(true);
    expect(view.select().options).toEqual([{ value: '8', label: '—', disabled: true }]);
    denied.value.clear();
    await settle();
    expect(view.select().disabled).toBe(false);
    expect(COMMON_SELECT_LOADER_MAP.accessoryQualitySource).toHaveBeenCalledTimes(2);
    expect(content(view.root)).not.toContain('色组52');
    const invalid = ['0', '-5', ' 4', '03', '1.2', '9223372036854775808', 24 as unknown as string];
    const rows: Candidate[] = [
      { value: '1', label: '无关联', materialId: '25' },
      { value: '2', label: '无物料', referenceKeys: key('26') },
      ...invalid.map((materialId, index) => ({ value: String(index + 3), label: '错误', materialId, referenceKeys: key(materialId) })),
    ];
    const blocked = await mountReferences(rows, {
      type: 'accessoryQualitySource', params: { inspectionSource: 'INBOUND' }, value: rows.map(row => row.value),
    });
    await blocked.inspect(true);
    expect(fields[3].enabled()).toBe(false);
    expect(fields[3].rows()).toEqual([]);
    expect(blocked.select().options.every((row: Candidate) => !('materialId' in row) && !('referenceKeys' in row))).toBe(true);
  });

  it('物料直检只展示一次，重复附带授权物料键也不新增读取', async () => {
    const view = await mountReferences([{
      value: '8', label: '面料', materialId: '8', referenceKeys: { materialId: { source: 'materialItem', id: '8' } },
    }], { type: 'fabricQualitySource', params: { inspectionSource: 'MATERIAL' } });
    await view.inspect(true);
    expect(fields.map(field => field.source())).toEqual(['materialItem', undefined]);
    expect(fields.map(field => field.enabled())).toEqual([true, false]);
    expect(view.select()['aria-description']).toBe('面料　测试 色组8');
  });

  it('财务、费用联动、供方、销售和质检按业务字段分派，拒绝推断来源或把子行当主档', () => {
    for (const [partnerType, target] of [['CUSTOMER', 'customer'], ['SUPPLIER', 'partnerSupplier'], ['FACTORY', 'partnerFactory']]) {
      expect(selectReference('finance', { financeKind: 'payout', financeField: 'partnerId', partnerType })).toBe(target);
    }
    expect(selectReference('finance', { financeKind: 'payout', financeField: 'partnerId' })).toBeUndefined();
    expect(selectReference('finance', { financeKind: 'payableexpense', financeField: 'processInId' })).toBe('cooperationProcessin');
    expect(selectReference('freightSupplier', {})).toBe('partnerSupplier');
    expect(selectReference('deliverySupplier', {})).toBe('partnerSupplier');
    expect(selectReference('salesOrder', { salesField: 'skuId' })).toBe('productBarcode');
    expect(selectReference('salesOrder', { salesField: 'costMaterialId' })).toBe('materialItem');
    expect(accessoryReference('salesOrder', { salesField: 'costMaterialId' })).toBe('materialAccessory');
    expect(selectReference('sampleRepair', { repairField: 'repairLineId' })).toBeUndefined();
    expect(selectReference('schedule', { scheduleField: 'lineId' })).toBeUndefined();
    expect(selectReference('user', {})).toBeUndefined();
    expect(selectReference('fabricQualitySource', { inspectionSource: 'UNKNOWN' })).toBeUndefined();
    const purchase = { inspectionSource: 'PURCHASE' };
    const candidate = { value: '9', referenceKeys: { sourceId: { source: 'fabricPurchase', id: '123' } } };
    expect(referenceId('fabricQualitySource', purchase, candidate)).toBe('123');
    expect(referenceId('accessoryQualitySource', purchase, candidate)).toBeUndefined();
    expect(referenceId('fabricQualitySource', purchase, { value: '9' })).toBeUndefined();
    candidate.referenceKeys.sourceId.id = '0';
    expect(referenceId('fabricQualitySource', purchase, candidate)).toBeUndefined();
  });
});
