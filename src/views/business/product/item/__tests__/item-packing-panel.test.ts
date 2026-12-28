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
  templates: vi.fn(),
}));
vi.mock('/@/api/business/product/item/item-packing-api', () => ({
  itemPackingApi: { read: mocks.read, save: mocks.save, templates: mocks.templates, approve: mocks.approve, revoke: mocks.revoke },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => true,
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
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: 'item-picker' }));
vi.mock('/@/components/business/design/page-design', async (importOriginal) => {
  const base = await importOriginal<typeof import('/@/components/business/design/page-design')>();
  return { ...base, useDesign: () => ({ busy: { value: false }, designing: { value: false }, callable: () => true, runHook: mocks.send }) };
});
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h, watch } = await import('vue');
  return {
    default: defineComponent({
      props: ['dataSource', 'columns', 'rowSelection'],
      emits: ['rowsChange'],
      inheritAttrs: false,
      setup(props, { emit, slots, expose }) {
        expose({ reset: () => {} });
        watch(
          () => props.dataSource,
          (rows) => emit('rowsChange', rows),
          { immediate: true }
        );
        return () =>
          h(
            'grid',
            { onCheck: props.rowSelection?.onChange },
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
    { code: 'S', name: '小', sortOrder: 1 },
    { code: 'M', name: '中', sortOrder: 2 },
    { code: 'XL', name: '已停用', sortOrder: 3, disabledFlag: true },
  ],
};
const first: BoxRow = { id: '1', schemeName: '国内', name: '小箱', boxLength: '50', boxHeight: '40', boxWidth: '20', pieces: 24 };
const original: BoxSheet = { version: 3, approvedFlag: false, rows: [first] };
async function mount() {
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
  const app = renderer.createApp({ render: () => h(ItemPacking, { ref: panel, item, blocked: blocked.value }) });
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
  return { root, find, panel, input, blocked, app };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockResolvedValue({ data: original });
  mocks.save.mockResolvedValue({ data: { ...original, version: 4 } });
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
  it('全码展开为本款两个尺码，保留原行主键，单次提交', async () => {
    const { root, app, find } = await mount();
    find('grid')[0].props.onCheck(['1']);
    await settle();
    await click(root, '展开款码');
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
  it('整组审核锁定，撤审使用最新版本，主表未保存时禁改', async () => {
    const { root, app, find, blocked } = await mount();
    mocks.approve.mockResolvedValueOnce({ data: { ...original, approvedFlag: true, version: 4 } });
    await click(root, '审核');
    expect(mocks.approve).toHaveBeenCalledWith('123', 3, {});
    expect(content(root)).not.toContain('保存箱规');
    expect(find('a-input')).toHaveLength(0);
    mocks.revoke.mockResolvedValueOnce({ data: { ...original, version: 5 } });
    await click(root, '撤审');
    expect(mocks.revoke).toHaveBeenCalledWith('123', 4, {});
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
