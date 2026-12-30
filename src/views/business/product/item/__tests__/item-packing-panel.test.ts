import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { h, ref, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ItemPacking from '../components/item-packing.vue';
import type { Item } from '/@/api/business/product/item/item-model';
import type { BoxRow, BoxSheet } from '/@/api/business/product/item/item-packing-model';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  save: vi.fn(),
  approve: vi.fn(),
  revoke: vi.fn(),
  confirm: vi.fn(),
  send: vi.fn(),
  warning: vi.fn(),
  current: vi.fn(),
  edit: vi.fn(),
  view: vi.fn(),
  templates: vi.fn(),
}));
vi.mock('/@/api/business/product/item/item-packing-api', () => ({
  itemPackingApi: { read: mocks.read, save: mocks.save, templates: mocks.templates, approve: mocks.approve, revoke: mocks.revoke },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: mocks.view, canEditField: mocks.edit }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: mocks.current,
  isStaleSessionError: () => false,
  readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/components/framework/record-panel/changes', () => ({ confirmChanges: mocks.confirm }));
vi.mock('ant-design-vue', () => ({
  Modal: {
    confirm: async ({ onOk, afterClose }: { onOk: () => Promise<void>; afterClose: () => void }) => {
      await onOk();
      afterClose();
    },
  },
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { info: vi.fn(), success: vi.fn(), warning: mocks.warning },
}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'row-settings' }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: 'row-cell' }));
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: 'reference-values' }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: 'item-picker' }));
vi.mock('/@/views/business/product/item/components/packing-size-browser.vue', async () => {
  const { defineComponent, h } = await import('vue');
  const { useDefaultColumnVisibility } = await import('/@/test-utils/reference-layout');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        useDefaultColumnVisibility(attrs, () => ['code', 'name', 'state'].map(dataIndex => ({ dataIndex })));
        return () => h('size-browser', attrs);
      },
    }),
  };
});
vi.mock('/@/components/business/design/page-design', async (importOriginal) => {
  const base = await importOriginal<typeof import('/@/components/business/design/page-design')>();
  return { ...base, useDesign: () => ({ busy: { value: false }, designing: { value: false }, callable: () => true, runHook: mocks.send }) };
});
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h, watch } = await import('vue');
  const { useDefaultColumnVisibility } = await import('/@/test-utils/reference-layout');
  return {
    default: defineComponent({
      props: ['dataSource', 'columns', 'rowSelection'],
      emits: ['rowsChange'],
      inheritAttrs: false,
      setup(props, { attrs, emit, slots, expose }) {
        useDefaultColumnVisibility(attrs, () => props.columns);
        expose({ reset: () => {} });
        watch(
          () => props.dataSource,
          (rows) => emit('rowsChange', rows),
          { immediate: true }
        );
        return () =>
          h(
            'grid',
            {
              onCheck: props.rowSelection?.onChange,
              checked: props.rowSelection?.selectedRowKeys,
              onFirstOnly: () => emit('rowsChange', props.dataSource.slice(0, 1)),
            },
            props.dataSource.map((row: BoxRow) =>
              h(
                'row',
                props.columns.map((column: object) => slots.bodyCell?.({ record: row, column }))
              )
            )
          );
      },
    }),
  };
});

const item: Item = {
  id: '123',
  version: 1,
  sizes: [
    { code: 'S', name: '小', sortOrder: 1, disabledFlag: false },
    { code: 'M', name: '中', sortOrder: 2, disabledFlag: false },
    { code: 'XL', name: '已停用', sortOrder: 3, disabledFlag: true },
  ],
};
const first: BoxRow = { id: '1', schemeName: '国内', name: '小箱', boxLength: '50', boxHeight: '40', boxWidth: '20', pieces: 24 };
const original: BoxSheet = { version: 3, approvedFlag: false, rows: [first] };
async function mount(source: Item = item) {
  const component = ItemPacking as unknown as Record<string, unknown>;
  if (!component.render) {
    const filename = fileURLToPath(new URL('../components/item-packing.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'item-packing' });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: 'item-packing',
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(Vue);
  }
  const root = node('root'),
    panel = ref<InstanceType<typeof ItemPacking>>(),
    blocked = ref(false);
  const app = renderer.createApp({ render: () => h(ItemPacking, { ref: panel, item: source, blocked: blocked.value }) });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-button',
    'a-radio-group',
    'a-radio-button',
    'a-input',
    'a-select',
    'a-space',
    'a-alert',
    'a-spin',
    'a-auto-complete',
    'a-checkbox',
    'a-tag',
  ])
    app.component(name, container(name));
  app.mount(root);
  await settle();
  const find = (type: string) => all(root).filter((el) => el.type === type);
  async function input(label: string, value: string) {
    const el = find('a-input').find((child) => child.props['aria-label'] === label)!;
    expect(el.props.disabled).toBe(false);
    el.props['onUpdate:value'](value);
    await settle();
  }
  async function browse() {
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '展开款码');
    return find('size-browser')[0]?.props;
  }
  return { root, find, panel, input, blocked, app, browse };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.current.mockReturnValue(true);
  mocks.edit.mockReturnValue(true);
  mocks.view.mockReturnValue(true);
  mocks.read.mockResolvedValue({ data: original });
  let serial = 800;
  mocks.save.mockImplementation(async (_id: string, input: BoxSheet) => ({
    data: {
      version: input.version + 1,
      approvedFlag: false,
      rows: input.rows.map((row) => ({ ...(row.id === first.id ? first : {}), ...row, id: row.id ?? String(++serial) })),
    },
  }));
});
describe('包装箱规实际页面交互', () => {
  it('跨款带入按目标款版本保存，不回写来源主键，未保存阻止发送', async () => {
    const { root, app, find, panel } = await mount();
    await click(root, '从其他款号带入');
    const source = { ...first, id: '99', schemeName: '海外', styleSize: 'S' };
    mocks.templates.mockResolvedValueOnce({ data: { version: 3, approvedFlag: false, rows: [source] } });
    await find('item-picker')[0].props.onPick('456', 'KH2', '其他款');
    await settle();
    expect(mocks.templates).toHaveBeenCalledWith('123', '456', {});
    expect(find('reference-values')[0].props).toMatchObject({ source: 'productItem', id: '456', enabled: true });
    await click(root, '追加1行');
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    expect(find('row')).toHaveLength(2);
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '发送所选');
    expect(mocks.send).not.toHaveBeenCalled();
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      {
        version: 3,
        rows: [{ id: '1' }, { schemeName: '海外', name: '小箱', boxLength: '50', boxHeight: '40', boxWidth: '20', pieces: 24, styleSize: 'S' }],
      },
      {}
    );
    app.unmount();
  });
  it('全码只在确认后按本款顺序展开，保留原行主键，单次提交', async () => {
    const { root, app, find, panel, browse } = await mount({
      ...item, sizes: item.sizes!.map((s) => s.code === 'M' ? { ...s, id: '20', sizeId: '651' } : { ...s, id: '21' }),
    });
    const picker = await browse();
    const [field] = picker['reference-columns'] ?? picker.referenceColumns;
    expect(field.dataIndex).toBe('ref.size.list');
    expect(picker.choices.map(field.companyDisplay)).toEqual(['—', '尺码 #651']);
    expect(find('row')).toHaveLength(1);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(picker.choices.map((row: { code: string }) => row.code)).toEqual(['S', 'M']);
    picker.onConfirm(['M', 'S']);
    picker.onConfirm(['M', 'S']);
    await settle();
    expect(find('row')).toHaveLength(2);
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      {
        version: 3,
        rows: [
          { id: '1', styleSize: 'S' },
          { schemeName: '国内', name: '小箱', boxLength: '50', boxHeight: '40', boxWidth: '20', pieces: 24, styleSize: 'M' },
        ],
      },
      {}
    );
    app.unmount();
  });
  it('取消后未改动草稿，重新仅选中码时不自动补齐小码', async () => {
    const { root, app, find, panel, browse } = await mount();
    (await browse()).onCancel();
    await settle();
    expect(find('size-browser')).toHaveLength(0);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    (await browse()).onConfirm(['M']);
    await settle();
    expect(find('row')).toHaveLength(1);
    expect(mocks.save).not.toHaveBeenCalled();
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenCalledWith('123', { version: 3, rows: [{ id: '1', styleSize: 'M' }] }, {});
    app.unmount();
  });
  it('已有指定码不能重复展开，其他模板同码不冲突，未授权修改来源款码仍可按创建权新增', async () => {
    mocks.edit.mockImplementation((resource, key) => resource !== 'productItemTechBox' || key !== 'styleSize');
    mocks.read.mockResolvedValueOnce({
      data: {
        ...original,
        rows: [
          { ...first, styleSize: 'S' },
          { ...first, id: '2', schemeName: '海外', styleSize: 'M' },
        ],
      },
    });
    const { root, app, browse } = await mount();
    const picker = await browse();
    expect(picker.choices).toMatchObject([
      { code: 'S', state: '来源行' },
      { code: 'M', state: '可选' },
    ]);
    picker.onConfirm(['M']);
    await settle();
    await click(root, '保存箱规');
    expect(mocks.save.mock.calls[0][1].rows).toEqual([{ id: '1' }, { id: '2' }, { ...first, id: undefined, styleSize: 'M' }]);
    app.unmount();
  });
  it('同模板同箱型已指定的款码不可选，伪造重复、停用或不可核对状态的款码均不部分展开', async () => {
    mocks.read.mockResolvedValueOnce({ data: { ...original, rows: [first, { ...first, id: '2', styleSize: 'M' }] } });
    const { app, panel, browse, find } = await mount({ ...item, sizes: [...item.sizes!, { code: 'L', name: '大', sortOrder: 4 }] });
    find('grid')[0].props.onFirstOnly();
    await settle();
    for (const code of ['S', 'M', 'XL', 'L']) {
      const picker = await browse();
      expect(picker.choices).toMatchObject([
        { code: 'S', state: '可选' },
        { code: 'M', state: '已有箱规' },
      ]);
      picker.onConfirm(['S', code]);
      await settle();
      expect(panel.value?.hasUnsavedChanges()).toBe(false);
    }
    expect(mocks.warning).toHaveBeenCalledTimes(4);
    app.unmount();
  });
  it('主表筛选未显示的全码行也阻止重复展开，来源中有重复编码时阻止误选', async () => {
    mocks.read.mockResolvedValueOnce({
      data: {
        ...original,
        rows: [
          { ...first, styleSize: 'S' },
          { ...first, id: '2' },
        ],
      },
    });
    const hidden = await mount();
    hidden.find('grid')[0].props.onFirstOnly();
    await settle();
    expect(await hidden.browse()).toBeUndefined();
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('已有全码行'));
    expect(hidden.panel.value?.hasUnsavedChanges()).toBe(false);
    hidden.app.unmount();
    const duplicates = await mount({ ...item, sizes: [...item.sizes!, { ...item.sizes![0], sortOrder: 4 }] });
    expect(await duplicates.browse()).toBeUndefined();
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('重复的款码编码'));
    expect(duplicates.panel.value?.hasUnsavedChanges()).toBe(false);
    duplicates.app.unmount();
  });
  it('只有创建权限时不改写已有全码行，款码停用状态无权查看时也不可展开', async () => {
    for (const [permission, resource, field] of [
      [mocks.edit, 'productItemTechBox', 'styleSize'],
      [mocks.view, 'productItemSize', 'disabledFlag'],
    ] as const) {
      permission.mockImplementation((name, key) => name !== resource || key !== field);
      const { app, find, panel } = await mount();
      find('grid')[0].props.onCheck(['1']);
      await settle();
      const button = find('a-button').find((el) => content(el).trim() === '展开款码')!;
      expect(button.props.disabled).toBe(true);
      button.props.onClick();
      await settle();
      expect(find('size-browser')).toHaveLength(0);
      expect(panel.value?.hasUnsavedChanges()).toBe(false);
      app.unmount();
      permission.mockReturnValue(true);
    }
  });
  it('浏览期间修改权撤回或所选码停用，原行保持全码且不追加', async () => {
    const allowed = ref(true);
    mocks.edit.mockImplementation((name, key) => name !== 'productItemTechBox' || key !== 'styleSize' || allowed.value);
    const source = Vue.reactive({ ...item, sizes: item.sizes!.map((size) => ({ ...size })) });
    const { app, find, panel, browse } = await mount(source);
    const firstPicker = await browse();
    allowed.value = false;
    await settle();
    expect(find('size-browser')).toHaveLength(0);
    firstPicker.onConfirm(['S', 'M']);
    allowed.value = true;
    await settle();
    const secondPicker = await browse();
    source.sizes[1].disabledFlag = true;
    await settle();
    secondPicker.onConfirm(['S', 'M']);
    await settle();
    expect(find('row')).toHaveLength(1);
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('已变化'));
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('会话失效、主表锁定或来源件数在浏览期间变化时不展开', async () => {
    const { app, find, panel, blocked, browse, input } = await mount();
    const expired = await browse();
    mocks.current.mockReturnValue(false);
    expired.onConfirm(['S', 'M']);
    await settle();
    mocks.current.mockReturnValue(true);
    const locked = await browse();
    blocked.value = true;
    await settle();
    locked.onConfirm(['S', 'M']);
    blocked.value = false;
    await settle();
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    const changed = await browse();
    await input('每箱件数 *', '32');
    changed.onConfirm(['S', 'M']);
    await settle();
    expect(find('row')).toHaveLength(1);
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('已变化'));
    app.unmount();
  });
  it('已满 200 行时超限不会先改原行，仅选一码仍可复用全码行', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ ...first, id: String(i + 1), name: '小箱' + i }));
    mocks.read.mockResolvedValueOnce({ data: { ...original, rows } });
    const { app, panel, browse } = await mount();
    const full = await browse();
    expect(full.remaining).toBe(0);
    full.onConfirm(['S', 'M']);
    await settle();
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('200'));
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    (await browse()).onConfirm(['M']);
    await settle();
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    app.unmount();
  });
  it('历史停用码只能保留，不能作为展开款码的来源', async () => {
    mocks.read.mockResolvedValueOnce({ data: { ...original, rows: [{ ...first, styleSize: 'XL' }] } });
    const { root, app, find, panel } = await mount();
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '展开款码');
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('XL'));
    expect(find('row')).toHaveLength(1);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
    app.unmount();
  });
  it('箱规保存及主档回读保留勾选与分码视图，二次保存使用分组最新版本', async () => {
    const source = Vue.reactive({ ...item });
    const { app, root, find, input, panel } = await mount(source);
    find('grid')[0].props.onCheck(['1']);
    await input('每箱件数 *', '30');
    mocks.save.mockResolvedValueOnce({ data: { version: 8, approvedFlag: false, rows: [{ ...first, pieces: 30 }] } });
    await click(root, '保存箱规');
    expect(find('grid')[0].props.checked).toEqual(['1']);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    mocks.read.mockResolvedValueOnce({ data: { version: 10, approvedFlag: false, rows: [{ ...first, pieces: 32 }] } });
    source.version++;
    await settle();
    expect(find('grid')[0].props.checked).toEqual(['1']);
    await input('每箱件数 *', '36');
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenLastCalledWith('123', { version: 10, rows: [{ id: '1', pieces: 36 }] }, {});
    find('a-radio-group')[0].props['onUpdate:value']('sizes');
    await settle();
    mocks.read.mockResolvedValueOnce({ data: { version: 11, approvedFlag: false, rows: [{ ...first, pieces: 36 }] } });
    source.version++;
    await settle();
    expect(content(root)).toContain('请在箱规明细中编辑');
    app.unmount();
  });
  it('换款时旧箱规保存回包不得覆盖新款、勾选或版本', async () => {
    const source = Vue.reactive({ ...item });
    const { app, root, find, input } = await mount(source);
    let resolve!: (reply: { data: BoxSheet }) => void;
    mocks.save.mockReturnValueOnce(new Promise((finish) => { resolve = finish; }));
    find('grid')[0].props.onCheck(['1']);
    await input('每箱件数 *', '30');
    const pending = click(root, '保存箱规');
    await settle();
    mocks.read.mockResolvedValueOnce({ data: { version: 16, approvedFlag: false, rows: [{ ...first, id: '62', name: '新款箱型' }] } });
    source.id = '999';
    await settle();
    resolve({ data: { version: 4, approvedFlag: false, rows: [{ ...first, pieces: 30 }] } });
    await pending;
    expect(find('grid')[0].props.checked).toEqual([]);
    await input('每箱件数 *', '44');
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenLastCalledWith('999', { version: 16, rows: [{ id: '62', pieces: 44 }] }, {});
    app.unmount();
  });
  it('整组审核锁定，撤审使用最新版本，主表未保存时禁改', async () => {
    const { root, app, find, blocked } = await mount();
    find('grid')[0].props.onCheck(['1']);
    await settle();
    mocks.approve.mockResolvedValueOnce({ data: { ...original, approvedFlag: true, version: 4 } });
    await click(root, '审核');
    expect(mocks.approve).toHaveBeenCalledWith('123', 3, {});
    expect(content(root)).not.toContain('保存箱规');
    expect(find('a-input')).toHaveLength(0);
    mocks.revoke.mockResolvedValueOnce({ data: { ...original, version: 5 } });
    await click(root, '撤审');
    expect(mocks.revoke).toHaveBeenCalledWith('123', 4, {});
    expect(find('grid')[0].props.checked).toEqual(['1']);
    blocked.value = true;
    await settle();
    expect(find('a-alert')[0].props.message).toContain('请先保存款号资料');
    expect(
      find('a-input')
        .filter((el) => el.props['aria-label'])
        .every((el) => el.props.disabled)
    ).toBe(true);
    app.unmount();
  });
  it('本页有修改时关闭可取消、放弃；无效输入不发请求', async () => {
    const { app, root, input, panel } = await mount();
    await input('每箱件数 *', '0');
    await click(root, '保存箱规');
    expect(mocks.warning).toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.confirm.mockResolvedValueOnce('stay');
    expect(await panel.value?.requestClose()).toBe(false);
    mocks.confirm.mockResolvedValueOnce('discard');
    expect(await panel.value?.requestClose()).toBe(true);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('跨款带入时检查目标款版本和款码，任一不符都不追加', async () => {
    const { app, root, find, panel } = await mount();
    await click(root, '从其他款号带入');
    mocks.templates.mockResolvedValueOnce({ data: { version: 3, approvedFlag: false, rows: [{ ...first, schemeName: '欧洲', styleSize: 'XL' }] } });
    await find('item-picker')[0].props.onPick('456', 'KH2', '风衣');
    await settle();
    expect(content(root)).toContain('本款没有以下可用款码');
    expect(find('a-button').find((el) => content(el) === '追加1行')?.props.disabled).toBe(true);
    mocks.templates.mockResolvedValueOnce({ data: { version: 4, approvedFlag: false, rows: [{ ...first, schemeName: '欧洲', styleSize: 'S' }] } });
    await find('item-picker')[0].props.onPick('457', 'KH3', '上衣');
    await settle();
    expect(mocks.warning).toHaveBeenCalledWith('本款箱规已变化，请刷新后重新带入');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(find('row')).toHaveLength(1);
    app.unmount();
  });
  it('分码视图与明细切换保留草稿、复制模板不覆盖原行，保存后再发送已选记录', async () => {
    const { app, root, find, input, panel } = await mount();
    await input('每箱件数 *', '35');
    await find('a-radio-group')[0].props['onUpdate:value']('sizes');
    await settle();
    expect(content(root)).toContain('请在箱规明细中编辑');
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    await find('a-radio-group')[0].props['onUpdate:value']('detail');
    await settle();
    await click(root, '复制模板');
    await click(root, '追加1行');
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      {
        version: 3,
        rows: [
          { id: '1', pieces: 35 },
          { schemeName: '国内（副本）', name: '小箱', boxLength: '50', boxHeight: '40', boxWidth: '20', pieces: 35 },
        ],
      },
      {}
    );
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '发送所选');
    expect(mocks.send).toHaveBeenCalledWith('明细·techBox', ['123'], { section: 'techBox', ids: ['1'] });
    app.unmount();
  });
  it('移除所选需手动保存并保留原版本号', async () => {
    const { app, find, root } = await mount();
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '移除所选');
    expect(find('row')).toHaveLength(0);
    expect(mocks.save).not.toHaveBeenCalled();
    await click(root, '保存箱规');
    expect(mocks.save).toHaveBeenCalledWith('123', { version: 3, rows: [] }, {});
    app.unmount();
  });
});
