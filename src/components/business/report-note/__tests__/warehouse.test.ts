import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
import { useReportNote, type NoteTarget, type NoteValue } from '../notes';
import ReportNote from '../index.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), saved: vi.fn(), warning: vi.fn(), success: vi.fn(), granted: new Set<string>(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: (code: string) => api.granted.has(code), canViewField: () => false }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { success: api.success, warning: api.warning }, Modal: { confirm: vi.fn() } }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: container('designer') }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: container('field') }));
vi.mock('/@/components/business/design/extension-header.vue', () => ({ default: container('filter') }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null }));

let cleanup: (() => void) | undefined;
async function mount(version = 0, readonly = false, batch?: NoteTarget[]) {
  const notes = useReportNote('stockMonthNote');
  const value = ref<NoteValue>({ version, extensions: version ? { ext_1: ['原批次'] } : {} });
  const app = renderer.createApp(defineComponent({
    setup() {
      provideHeaderFilters();
      return () => h(ReportNote, { notes, row: { note: value.value }, save: api.save, onSaved: api.saved, readonly,
        batch, saveBatch: api.save });
    },
  }));
  for (const name of ['button', 'form', 'form-item', 'row', 'col']) app.component('a-' + name, container(name));
  app.component('a-modal', defineComponent({ setup: (_, ctx) => () => h('modal', [ctx.slots.default?.(), ctx.slots.footer?.()]) }));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const fields = () => all(root).filter((entry) => entry.type === 'field').map((entry) => entry.props);
  return { root, notes, fields, value };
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
  it('批量修改逐批保留本人可写草稿和版本，未修改行不提交', async () => {
    api.granted.add('stock:month:noteAdd');
    api.granted.add('stock:month:noteUpdate');
    const { root, fields } = await mount(0, false, [
      { id: '9007199254740993', label: '批次甲', note: { version: 0, extensions: {} } },
      { id: '2', label: '批次乙', note: { version: 3, extensions: { ext_1: ['已录'] } } },
      { id: '3', label: '批次丙', note: { version: 0, extensions: {} } },
    ]);
    await click(root, '批量填写备注');
    fields()[0]['onUpdate:value'](['批次甲的新备注']);
    await click(root, '下一条');
    expect(content(root)).toContain('批次乙');
    expect(fields()[0].disabled).toBe(true);
    fields()[1]['onUpdate:value'](['批次乙的变更']);
    await click(root, '上一条');
    expect(fields()[0].value).toEqual(['批次甲的新备注']);
    await click(root, '保存备注');
    expect(api.save).toHaveBeenCalledWith([
      { id: '9007199254740993', version: 0, extensions: { ext_1: ['批次甲的新备注'] } },
      { id: '2', version: 3, extensions: { ext_2: ['批次乙的变更'] } },
    ]);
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
