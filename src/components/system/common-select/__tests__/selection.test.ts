import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import CommonSelect from '../index.vue';
import { COMMON_SELECT_LOADER_MAP } from '../loaders';
import { errorReporter } from '/@/lib/error-reporter';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';

vi.mock('../loaders', () => ({
  COMMON_SELECT_LOADER_MAP: {
    schedule: vi.fn().mockResolvedValue([]),
    fabricQualityInspector: vi.fn().mockResolvedValue([]),
    notice: vi.fn().mockResolvedValue([]),
    mpsProduction: vi.fn().mockResolvedValue([]),
    stockMaterialMonthWarehouse: vi.fn().mockResolvedValue([]),
    customer: vi.fn().mockResolvedValue([]),
    department: vi.fn().mockResolvedValue([{ value: '90071992547409999', label: '研发部' }]),
    user: vi.fn().mockResolvedValue([{ value: '90071992547409999', label: '张三' }]),
  },
  excludeOptions: (options: unknown[]) => options,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mount(
  multiple = false,
  value: string | string[] = '90071992547409999',
  type: keyof typeof COMMON_SELECT_LOADER_MAP = 'department',
  remoteSearch = false,
  historicalLabels?: Record<string, string>
) {
  const update = vi.fn();
  const change = vi.fn();
  const root = node('root');
  const app = renderer.createApp(CommonSelect, { type, multiple, value, remoteSearch, historicalLabels, 'onUpdate:value': update, onChange: change });
  app.component('a-select', container('select'));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return { select: () => all(root).find((item) => item.type === 'select')!, update, change };
}

describe('通用下拉单选和多选', () => {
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
