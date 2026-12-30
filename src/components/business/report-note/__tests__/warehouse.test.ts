import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
import { useChangedNoteIds, useReportNote, type NoteTarget, type NoteValue } from '../notes';
import ReportNote from '../index.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), saved: vi.fn(), warning: vi.fn(), success: vi.fn(), confirm: vi.fn(), granted: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: (code: string) => api.granted.has(code), canViewField: () => false }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { success: api.success, warning: api.warning }, Modal: { confirm: api.confirm } }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const rows = attrs['data-source'] as object[];
      const columns = attrs.columns as object[];
      return h('table', attrs, [slots.action?.(), ...rows.flatMap(record => columns.map(column => slots.bodyCell?.({ record, column })))]);
    },
  }),
}));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: container('designer') }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: container('field') }));
vi.mock('/@/components/business/design/extension-header.vue', () => ({ default: container('filter') }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null }));

let cleanup: (() => void) | undefined;
async function mount(version = 0, readonly = false, batch?: NoteTarget[], refreshAfterSave?: () => Promise<unknown>) {
  const notes = useReportNote('stockMonthNote');
  const value = ref<NoteValue>({ version, extensions: version ? { ext_1: ['原批次'] } : {} });
  const rows = ref(batch);
  const id = ref('9007199254740993');
  const app = renderer.createApp(defineComponent({
    setup() {
      provideHeaderFilters();
      return () => h(ReportNote, { notes, row: { id: id.value, note: value.value }, save: api.save, onSaved: api.saved, readonly,
        batch: rows.value, saveBatch: api.save, refreshAfterSave });
    },
  }));
  for (const name of ['button', 'alert', 'form', 'form-item', 'row', 'col', 'space', 'textarea']) app.component('a-' + name, container(name));
  app.component('a-modal', defineComponent({ setup: (_, ctx) => () => h('modal', [ctx.slots.default?.(), ctx.slots.footer?.()]) }));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const fields = () => all(root).filter((entry) => entry.type === 'field').map((entry) => entry.props);
  const textareas = () => all(root).filter((entry) => entry.type === 'textarea').map((entry) => entry.props);
  return { root, notes, fields, value, textareas, rows, id };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.granted.clear();
  api.granted.add('stock:month:query');
  api.get.mockResolvedValue({ data: { revision: 1, fields: [
    { field: { code: 'ext_1', name: '说明', active: true, inList: true, searchable: true, kind: 'TEXT', anchor: 'record' },
      create: true, edit: false, options: [] },
    { field: { code: 'ext_2', name: '处理', active: true, inList: true, searchable: false, kind: 'TEXT', anchor: 'record' },
      create: false, edit: true, options: [] },
  ] } });
});
afterEach(() => cleanup?.());

describe('报表独立备注', () => {
  it('保存后备注窗口继续显示服务器版本和修改权，二次保存使用真实新版本', async () => {
    api.granted.add('stock:month:noteAdd');
    api.granted.add('stock:month:noteUpdate');
    const refresh = vi.fn();
    const { root, fields, value } = await mount(0, false, undefined, refresh);
    refresh.mockImplementationOnce(async () => { value.value = { version: 5, extensions: { ext_1: ['首录'] } }; });
    await click(root, '填写备注');
    fields()[0]['onUpdate:value'](['首录']);
    await settle();
    await click(root, '保存备注');
    expect(fields().map(f => f.disabled)).toEqual([true, false]);
    expect(all(root).find(el => el.type === 'button' && content(el).trim() === '保存备注')!.props.disabled).toBe(true);
    expect(api.saved).not.toHaveBeenCalled();
    refresh.mockImplementationOnce(async () => { value.value = { version: 7, extensions: { ext_1: ['首录'], ext_2: ['复核'] } }; });
    fields()[1]['onUpdate:value'](['复核']);
    await settle();
    await click(root, '保存备注');
    expect(api.save).toHaveBeenLastCalledWith({ version: 5, extensions: { ext_2: ['复核'] } });
    expect(fields()).toHaveLength(2);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('批量保存重新排序后仍按原行显示，并按行回读版本及修改权限', async () => {
    api.granted.add('stock:month:noteAdd');
    api.granted.add('stock:month:noteUpdate');
    const first = { id: '91', label: '甲', note: { version: 0, extensions: {} } };
    const second = { id: '92', label: '乙', note: { version: 2, extensions: { ext_2: ['乙已核'] } } };
    const refresh = vi.fn();
    const { root, rows, textareas } = await mount(0, false, [first, second], refresh);
    refresh.mockImplementationOnce(async () => {
      rows.value = undefined;
      await settle();
      rows.value = [second, { ...first, note: { version: 4, extensions: { ext_1: ['甲已核'] } } }];
    });
    await click(root, '批量填写备注');
    textareas()[0]['onUpdate:value']('甲已核');
    await settle();
    await click(root, '保存备注');
    expect(textareas()[0].value).toBe('甲已核');
    expect(textareas()[3].value).toBe('乙已核');
    expect(textareas().map(t => t.disabled)).toEqual([true, false, true, false]);
    textareas()[1]['onUpdate:value']('甲复核');
    await settle();
    await click(root, '保存备注');
    expect(api.save).toHaveBeenLastCalledWith([{ id: '91', version: 4, extensions: { ext_2: ['甲复核'] } }]);
    expect(all(root).find(el => el.type === 'alert')?.props.message).toContain('备注已保存');
    expect(textareas()).toHaveLength(0);
  });
  it('回读结果属于另一行时保留提示，不能将旧草稿提交到其他库存记录', async () => {
    api.granted.add('stock:month:noteUpdate');
    const refresh = vi.fn();
    const { root, fields, value, id } = await mount(3, false, undefined, refresh);
    refresh.mockImplementationOnce(async () => {
      id.value = '9007199254740994';
      value.value = { version: 9, extensions: { ext_2: ['其他批次'] } };
    });
    await click(root, '填写备注');
    fields()[1]['onUpdate:value'](['复核']);
    await settle();
    const save = all(root).find(el => el.type === 'button' && content(el).trim() === '保存备注')!;
    await save.props.onClick();
    await settle();
    expect(all(root).find(el => el.type === 'alert')?.props.message).toContain('备注已保存');
    expect(fields()).toHaveLength(0);
    await save.props.onClick();
    expect(api.save).toHaveBeenCalledOnce();
  });
  it('同一行连续输入复用变更标记，改成另一行时即使数量相等也要更新', () => {
    const rows = ref([{ id: '1001', value: '一' }]);
    const changed = useChangedNoteIds(() => rows.value);
    const first = changed.value;
    rows.value = [{ id: '1001', value: '一二' }];
    expect(changed.value).toBe(first);
    rows.value = [{ id: '1002', value: '二' }];
    expect([...changed.value]).toEqual(['1002']);
    rows.value = [];
    expect(changed.value.size).toBe(0);
  });
  it('备注列使用独立筛选排序参数，未开放列与清空后的条件不提交', async () => {
    const { notes } = await mount();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/stockMonthNote/extensions');
    expect(notes.columns.value.map(c => c.headerQuery)).toEqual([true, 'resize']);
    const original = { headerSort: { field: 'note_ext_1', asc: false }, pageNum: 2 };
    notes.filters.value = { ext_1: ['返查'], ext_2: ['隐藏'] };
    expect(notes.params(original)).toEqual({ pageNum: 2, noteSort: 'ext_1', noteAsc: false, noteFilter: '{"ext_1":["返查"]}' });
    expect(original.headerSort.field).toBe('note_ext_1');
    expect(notes.retain(new Set(['note_ext_1']))).toBe(true);
    expect(notes.filters.value).toEqual({ ext_1: ['返查'] });
    notes.reset();
    expect(notes.params({ headerSort: { field: 'note_ext_2', asc: true } })).toEqual({});
    expect(notes.params({ headerSort: { field: 'closing', asc: true } })).toEqual({ headerSort: { field: 'closing', asc: true } });
  });
  it('首次填写只发送获准字段和独立版本，保存期间禁止再次提交', async () => {
    api.granted.add('stock:month:noteAdd');
    const { root, fields } = await mount();
    await click(root, '填写备注');
    expect(fields().map((f) => f.disabled)).toEqual([false, true]);
    fields()[0]['onUpdate:value'](['0']);
    await settle();
    let done!: () => void;
    api.save.mockReturnValueOnce(new Promise<void>(resolve => { done = resolve; }));
    const save = all(root).find(entry => entry.type === 'button' && content(entry).trim() === '保存备注')!;
    save.props.onClick();
    save.props.onClick();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledWith({ version: 0, extensions: { ext_1: ['0'] } });
    done();
    await settle();
    expect(api.saved).toHaveBeenCalledTimes(1);
  });
  it('整表混合首次填写和修改，交错编辑只提交有权且已改动的列以及各自的版本', async () => {
    api.granted.add('stock:month:noteAdd');
    api.granted.add('stock:month:noteUpdate');
    const batch: NoteTarget[] = [
      { id: '9007199254740993', label: '批次甲', note: { version: 0, extensions: {} } },
      { id: '2', label: '批次乙', note: { version: 3, extensions: { ext_1: ['已录'] } } },
      { id: '3', label: '批次丙', note: { version: 0, extensions: {} } },
    ];
    const { root, textareas } = await mount(0, false, batch);
    await click(root, '批量填写备注');
    expect(content(root)).toMatch(/批次甲.*批次乙.*批次丙/);
    expect(content(root)).not.toMatch(/上一条|下一条/);
    expect(textareas().map((item) => item.disabled)).toEqual([false, true, true, false, false, true]);
    expect(textareas()[2].value).toBe('已录');
    textareas()[0]['onUpdate:value']('批次甲的新备注');
    textareas()[3]['onUpdate:value']('批次乙的变更');
    textareas()[0]['onUpdate:value']('批次甲的新备注\n第二行');
    await settle();
    expect(content(root)).toContain('已修改 2 条');
    expect(textareas()[0].value).toBe('批次甲的新备注\n第二行');
    expect(batch[0].note.extensions).toEqual({});
    expect(batch[1].note.extensions).toEqual({ ext_1: ['已录'] });
    await click(root, '保存备注');
    expect(api.save).toHaveBeenCalledWith([
      { id: '9007199254740993', version: 0, extensions: { ext_1: ['批次甲的新备注\n第二行'] } },
      { id: '2', version: 3, extensions: { ext_2: ['批次乙的变更'] } },
    ]);
  });
  it('空草稿和恢复原值不提交，清空旧备注才发送空集合，放弃前保留现场', async () => {
    api.granted.add('stock:month:noteUpdate');
    const { root, textareas } = await mount(0, false, [
      { id: '99', label: '已有', note: { version: 4, extensions: { ext_2: ['旧值'] } } },
      { id: '101', label: '空值', note: { version: 1, extensions: {} } },
    ]);
    await click(root, '批量填写备注');
    const save = all(root).find(el => el.type === 'button' && content(el).trim() === '保存备注')!;
    textareas()[3]['onUpdate:value']('');
    textareas()[1]['onUpdate:value']('改动');
    await settle();
    await click(root, '取消');
    expect(api.confirm).toHaveBeenCalledOnce();
    expect(textareas()[1].value).toBe('改动');
    textareas()[1]['onUpdate:value']('旧值');
    await settle();
    expect(save.props.disabled).toBe(true);
    await save.props.onClick();
    expect(api.save).not.toHaveBeenCalled();
    textareas()[1]['onUpdate:value']('');
    await settle();
    await click(root, '保存备注');
    expect(api.save).toHaveBeenCalledWith([{ id: '99', version: 4, extensions: { ext_2: [] } }]);
  });
  it('保留动态控件和表单隐藏配置，必填校验定位到已改行，不拦截未修改行', async () => {
    api.granted.add('stock:month:noteAdd');
    const entry = (code: string, kind: string, required = false) => ({
      field: { code, kind, name: code === 'ext_1' ? '说明' : code, active: true, anchor: 'record', required },
      create: true, edit: true, options: [],
    });
    api.get.mockResolvedValueOnce({ data: {
      fields: [entry('ext_1', 'TEXT', true), entry('ext_2', 'NUMBER'), entry('ext_3', 'TEXT'), entry('ext_4', 'TEXT')],
      appearance: { hidden: ['ext_3'], formHidden: ['ext_4'] },
    } });
    const { root, fields, textareas } = await mount(0, false, [
      { id: '1', label: '空', note: { version: 0, extensions: {} } },
      { id: '2', label: '新', note: { version: 0, extensions: {} } },
    ]);
    await click(root, '批量填写备注');
    expect(textareas()).toHaveLength(2);
    expect(fields()).toHaveLength(2);
    expect(fields()[1].item.field.kind).toBe('NUMBER');
    fields()[1]['onUpdate:value'](['0']);
    await settle();
    await click(root, '保存备注');
    expect(api.warning).toHaveBeenCalledWith('第 2 行，请填写「说明」');
    expect(api.save).not.toHaveBeenCalled();
    textareas()[1]['onUpdate:value']('核实');
    await settle();
    await click(root, '保存备注');
    expect(api.save).toHaveBeenCalledWith([{ id: '2', version: 0, extensions: { ext_1: ['核实'], ext_2: ['0'] } }]);
  });
  it('空批次不提供批量入口，混选缺少新增权限时禁止提交', async () => {
    api.granted.add('stock:month:noteUpdate');
    const empty = await mount(0, false, []);
    expect(content(empty.root)).not.toContain('批量填写备注');
    cleanup?.();
    const { root } = await mount(0, false, [
      { id: '1', label: '待新增', note: { version: 0, extensions: {} } },
      { id: '2', label: '已有', note: { version: 1, extensions: {} } },
    ]);
    const open = all(root).find(el => el.type === 'button' && content(el).trim() === '批量填写备注')!;
    expect(open.props.disabled).toBe(true);
    await open.props.onClick();
    await settle();
    expect(all(root).some(el => el.type === 'modal')).toBe(false);
  });
  it('超过 100 个批次不打开，不创建输入控件和提交任务', async () => {
    api.granted.add('stock:month:noteAdd');
    const batch = Array.from({ length: 101 }, (_, index) => ({
      id: String(index + 1), label: '批次' + (index + 1), note: { version: 0, extensions: {} },
    }));
    const { root, textareas } = await mount(0, false, batch);
    await click(root, '批量填写备注');
    expect(api.warning).toHaveBeenCalledWith('每次最多选择 100 条批次备注');
    expect(textareas()).toHaveLength(0);
    expect(api.save).not.toHaveBeenCalled();
  });
  it('批量保存结果未知时保留提示并要求刷新，旧窗口不能重复提交', async () => {
    api.granted.add('stock:month:noteUpdate');
    const { root, textareas } = await mount(0, false, [
      { id: '1', label: 'A1', summary: '款号甲 · S', detail: '批号一 · 仓库甲', note: { version: 3, extensions: {} } },
      { id: '2', label: 'A2', summary: '款号甲 · M', detail: '批号二 · 仓库乙', note: { version: 5, extensions: {} } },
    ]);
    await click(root, '批量填写备注');
    expect(content(root)).toContain('款号甲 · S');
    expect(content(root)).toContain('批号二 · 仓库乙');
    textareas()[3]['onUpdate:value']('核对');
    await settle();
    const save = all(root).find(el => el.type === 'button' && content(el).trim() === '保存备注')!;
    api.save.mockRejectedValueOnce({ isAxiosError: true });
    await save.props.onClick();
    await settle();
    await save.props.onClick();
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.save).toHaveBeenCalledWith([{ id: '2', version: 5, extensions: { ext_2: ['核对'] } }]);
    expect(api.warning).toHaveBeenCalledWith('保存结果尚未确认，请刷新核对备注');
    expect(all(root).find(el => el.type === 'alert')?.props.message).toContain('保存结果尚未确认');
    expect(api.saved).toHaveBeenCalledOnce();
    expect(textareas()).toHaveLength(0);
  });
  it('编辑按原版本和修改权，切换批次时丢弃旧弹窗', async () => {
    api.granted.add('stock:month:noteUpdate');
    const { root, fields, value } = await mount(3);
    await click(root, '填写备注');
    expect(fields().map((f) => f.disabled)).toEqual([true, false]);
    value.value = { version: 4, extensions: {} };
    await settle();
    expect(fields()).toHaveLength(0);
    expect(api.save).not.toHaveBeenCalled();
  });
  it('已封账批次独立备注只读', async () => {
    api.granted.add('stock:month:noteUpdate');
    const { root, fields } = await mount(1, true);
    await click(root, '查看备注');
    expect(fields().every((f) => f.disabled)).toBe(true);
    expect(content(root)).not.toContain('保存备注');
  });
});
