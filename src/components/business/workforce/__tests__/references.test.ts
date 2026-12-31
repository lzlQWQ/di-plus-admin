import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, effectScope, h, reactive, ref } from 'vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import SampleField from '/@/components/business/sample/field.vue';
import { documentLinks, materialLinks } from '/@/components/business/sample/references';
import { referenceId, shownColumn, useOptionNotes, useSourceColumns } from '../references';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ generation: 1 }), isCurrentSession: () => true }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'common-select' }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const user = reactive({
  permissionsReady: true,
  permissionVersion: 'initial',
  dynamicResources: new Set<string>(),
  fieldPermissionMap: new Map<string, boolean>(),
  denied: new Set<string>(),
  hasPermission(key: string) { return !this.denied.has(key); },
  canViewField(module: string, field: string) { return !this.denied.has(module + '.' + field); },
});
const cleanup: (() => void)[] = [];
let scope = effectScope();
beforeEach(() => {
  scope = effectScope();
  user.denied.clear();
  user.permissionsReady = true;
  user.dynamicResources = new Set(['productItem', 'sampleOrder', 'personnelTeam', 'materialItem', 'materialAccessory', 'personnelEmployee']);
  api.get.mockReset().mockImplementation(async (path: string, query: { ids?: string }) => {
    if (path.includes('/options/')) return { data: [{ id: '52', label: path.endsWith('styleId') ? '款号甲' : '样衣辅料' }] };
    const source = path.split('/')[3];
    return { data: {
      columns: [{ code: 'ext_place', label: '地区' }],
      rows: (query.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_place: source + '-' + id } })),
    } };
  });
});
afterEach(() => {
  cleanup.splice(0).forEach((fn) => fn());
  scope.stop();
});

describe('人事和样衣的来源档案', () => {
  it('只读取可见班组的真实字符串外键，切换来源后旧单元格失效，不更改历史名称或表单', async () => {
    const rows = ref([{ id: '11', teamId: '9007199254740993', teamName: '历史组' }, { id: '12', teamId: '', teamName: '历史组' }]);
    const list = ref([{ dataIndex: 'teamName', showFlag: false }]);
    const visible = () => shownColumn(list.value, 'teamName');
    const columns = scope.run(() => useSourceColumns(() => rows.value, visible, [
      { source: 'personnelTeam', label: '班组', slot: 'team', id: (row) => row.teamId },
    ]))!;
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    list.value[0].showFlag = true;
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/personnelTeam/references', { view: 'list', ids: '9007199254740993' });
    const old = columns.value[0];
    expect(rows.value.map(old.companyDisplay)).toEqual(['personnelTeam-9007199254740993', '—']);
    expect({ ...rows.value[0] }).toEqual({ id: '11', teamId: '9007199254740993', teamName: '历史组' });
    const previous = { ...rows.value[0] };
    rows.value[0].teamId = '42';
    expect(old.companyDisplay(previous)).toBe('—');
    await settle();
    expect(columns.value[0].companyDisplay(rows.value[0])).toBe('personnelTeam-42');
    user.denied.add('personnelTeam.ext_place');
    expect(columns.value).toEqual([]);
    expect([0, '01', '0', ' 5', '1,2', 122, '9223372036854775808'].map(referenceId).every((id) => id === undefined)).toBe(true);
  });

  it('员工账号、节点字典、纯文字色码及隐藏款号不尝试读取同号业务档案', async () => {
    const rows = [{ id: '11', employeeId: '12', nodeId: '13', sourceId: '14', styleId: '15', color: '16', size: '17' }];
    const fields = scope.run(() => useSourceColumns(() => rows, () => true,
      documentLinks<(typeof rows)[number]>((key) => key !== 'styleId' && key in rows[0]), 'detail'))!;
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/sampleOrder/references', { view: 'detail', ids: '14' });
    expect(fields.value.map((column) => column.companyDisplay(rows[0]))).toEqual(['sampleOrder-14']);
  });

  it('面辅料按真实类别分批读取，撤去其中一类权限后不沿用旧值，查询失败时隐藏', async () => {
    const lines = [{ materialId: '63', accessory: false }, { materialId: '64', accessory: true }];
    const enabled = ref(true);
    const fields = scope.run(() => useSourceColumns(() => lines, () => enabled.value,
      materialLinks<(typeof lines)[number]>((row) => row.materialId, () => true, (row) => row.accessory)))!;
    await settle();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/materialItem/references', { view: 'list', ids: '63' });
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/materialAccessory/references', { view: 'list', ids: '64' });
    expect(fields.value.map((field) => lines.map(field.companyDisplay))).toEqual([['materialItem-63', '—'], ['—', 'materialAccessory-64']]);
    const prior = fields.value[0];
    user.denied.add('material:item:query');
    expect(prior.companyDisplay(lines[0])).toBe('—');
    expect(fields.value.map((field) => field.title)).toEqual(['辅料·地区']);
    enabled.value = false;
    await settle();
    api.get.mockRejectedValueOnce(new Error('加载失败'));
    enabled.value = true;
    await settle();
    expect(fields.value).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('工资或考勤候选只给真实档案附只读提示，关窗后释放，禁用时不取数', async () => {
    const open = ref(false);
    const rows = [{ label: '同名', value: '59' }, { label: '同名', value: '60' }];
    const note = scope.run(() => useOptionNotes(() => rows, () => open.value, [
      { source: 'personnelEmployee', slot: 'employee', label: '员工', id: (row) => row.value },
    ]))!;
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    open.value = true;
    await settle();
    expect(note('59')).toBe('员工·地区 personnelEmployee-59');
    expect(note('60')).toBe('员工·地区 personnelEmployee-60');
    expect(note('同名')).toBeUndefined();
    expect(rows[0]).toEqual({ label: '同名', value: '59' });
    open.value = false;
    expect(note('59')).toBeUndefined();
    user.permissionsReady = false;
    open.value = true;
    await settle();
    expect(note('60')).toBeUndefined();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

function mount(field: 'styleId' | 'materialId') {
  const onChange = vi.fn();
  const app = renderer.createApp(SampleField, {
    kind: 'order', field, row: { styleId: '51', styleName: '历史款名' }, label: field === 'styleId' ? '款号' : '面辅料', onChange,
  });
  app.component('a-date-picker', container('date-picker'));
  app.component('a-button', container('button'));
  app.component('a-input', container('input'));
  app.component('a-select', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('select', attrs,
      (attrs.options as { value: string }[]).map((choice) => h('option', { key: choice.value }, slots.option?.(choice) ?? []))),
  }));
  const root = node('root');
  app.mount(root);
  cleanup.push(() => app.unmount());
  const select = () => all(root).find((element) => element.type === 'select')!.props;
  return { root, select, onChange };
}

describe('样衣来源选择', () => {
  it('展开才读取，保留历史标签，选择后只输出原始键与文字，关闭后不显示旧提示', async () => {
    const { root, select, onChange } = mount('styleId');
    expect(content(root)).toContain('历史款名');
    expect(api.get).not.toHaveBeenCalled();
    select().onDropdownVisibleChange(true);
    await settle();
    await settle();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/productItem/references', { view: 'list', ids: '51,52' });
    expect(content(root)).toContain('款号·地区 productItem-52');
    expect(select().options).toEqual([{ value: '51', label: '历史款名' }, { value: '52', label: '款号甲' }]);
    select().onChange('52');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('52', '款号甲');
    select().onDropdownVisibleChange(false);
    await settle();
    expect(content(root)).not.toContain('productItem-52');
  });

  it('样单用料分别校验面辅料授权，撤去目标材料分组的查看权立即移除提示', async () => {
    user.denied.add('material:item:query');
    const { root, select } = mount('materialId');
    select().onDropdownVisibleChange(true);
    await settle();
    await settle();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/materialAccessory/references', { view: 'list', ids: '52' });
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(content(root)).toContain('辅料·地区 materialAccessory-52');
    user.denied.add('sampleOrder.materials');
    await settle();
    expect(content(root)).not.toContain('materialAccessory-52');
  });
});
