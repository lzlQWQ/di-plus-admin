import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import type { Draft } from '/@/api/business/product/item/item-model';
import Variants from '../components/item-variants.vue';

const api = vi.hoisted(() => ({ query: vi.fn(), warn: vi.fn(), focus: vi.fn(), error: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/color/color-api', () => ({ productColorApi: { queryList: api.query } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/components/framework/record-list/row-focus', () => ({ focusTableRow: api.focus }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('field') }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: container('photo') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('colors') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('status') }));
vi.mock('../components/size-group-browser.vue', () => ({ default: container('sizes') }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: api.warn } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (permission: string) => !denied.has(permission),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has('edit:' + resource + '.' + key),
  }),
}));

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  denied.clear();
  api.query.mockReset();
});

function mount(compact = true) {
  const root = node('root');
  const queue = vi.fn();
  const model = reactive({
    sizeGroupId: '10',
    colors: [{ id: '1', code: '01', name: '蓝' }, { id: '2', code: '02', name: '绿' }],
    sizes: [{ id: '3', code: 'M', name: '中码' }],
  }) as Draft;
  const app = renderer.createApp(Variants, { modelValue: model, readonly: false, compact });
  app.provide(designKey, {
    queue, callable: () => false, designing: ref(false), rowFields: ref([]),
  } as unknown as ReturnType<typeof provideDesign>);
  for (const name of ['button', 'card', 'col', 'row', 'input', 'form-item', 'empty', 'input-number']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => h('table', attrs,
      (attrs.columns as { dataIndex: string }[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const byType = (type: string) => all(root).filter((n) => n.type === type);
  const button = (key: string) => byType('button').find((n) => content(n).trim() === key || n.props['data-design-button'] === key)?.props;
  const table = (index: number) => byType('table')[index].props;
  const preview = (index: number) => byType('preview')[index].props.list;
  async function check(index: number, ...ids: string[]) {
    table(index).rowSelection.onChange(ids);
    await settle();
  }
  const pick = async (...keys: string[]) => { byType('colors')[0].props['onUpdate:value'](keys); await settle(); };
  return { root, model, byType, table, check, button, queue, preview, pick };
}

describe('款色、款码的选区与带入', () => {
  it.each([true, false])('基础和展开表按真实来源键展示，详情重新取授权列，手工同码不补值（紧凑 %s）', async (compact) => {
    const { model, table, preview, byType } = mount(compact);
    const sizeId = '9223372036854775806';
    const colorId = '9223372036854775807';
    model.sizes[0].sizeId = sizeId;
    model.sizes.push({ code: model.sizes[0].code, name: model.sizes[0].name, sortOrder: 2 });
    model.colors[0].colorId = colorId;
    const before = JSON.stringify(model);
    await settle();
    const column = (index: number, field: string) => table(index).columns.find((entry: { dataIndex: string }) => entry.dataIndex === field);
    expect(column(0, 'ref.color.list').companyDisplay(model.colors[0])).toBe('颜色 #' + colorId);
    expect(column(0, 'ref.color.list').companyDisplay(model.colors[1])).toBe('—');
    expect(column(1, 'ref.size.list').companyDisplay(model.sizes[0])).toBe('尺码 #' + sizeId);
    expect(column(1, 'ref.size.list').companyDisplay(model.sizes[1])).toBe('—');
    preview(1).open(model.sizes[0]);
    await settle();
    const detail = () => byType('preview')[1].props.columns;
    expect(detail()).toContainEqual(expect.objectContaining({ dataIndex: 'ref.size.detail', source: 'productSize' }));
    expect(detail()).not.toContainEqual(expect.objectContaining({ dataIndex: 'ref.size.list' }));
    denied.add('product:sizeGroup:query');
    await settle();
    expect(column(1, 'ref.size.list')).toBeUndefined();
    expect(detail()).not.toContainEqual(expect.objectContaining({ dataIndex: 'ref.size.detail' }));
    expect(column(0, 'ref.color.list')).toBeDefined();
    expect(JSON.stringify(model)).toBe(before);
  });
  it('唯一勾选优先于高亮，多选不打开详情或译名', async () => {
    const { root, model, check, button, preview } = mount();
    preview(0).locate('1');
    await check(0, '2');
    await click(root, '查看款色');
    expect(preview(0).current).toBe(model.colors[1]);
    preview(0).closePreview();
    await check(0, '1', '2');
    expect(button('查看款色')?.disabled).toBe(true);
    expect(button('译名与配色')?.disabled).toBe(true);
  });
  it('移除最后一行后没有旧选区，再添加定位新行', async () => {
    const { root, model, table, check, button, preview } = mount();
    await check(1, '3');
    button('款码·移除所选')!.onClick();
    await settle();
    expect(model.sizes).toHaveLength(0);
    expect(button('款码·移除所选')?.disabled).toBe(true);
    await click(root, '添加款码');
    const id = table(1)['row-key'](model.sizes[0]);
    expect(api.focus).toHaveBeenCalledWith(expect.anything(), id, undefined, true);
    expect(preview(1).targets).toEqual([]);
    expect(button('查看款码')?.disabled).toBe(true);
  });
  it('筛选后添加会复位查排、保留旧行、定位首个新增项', async () => {
    const { root, byType, model, table, check } = mount();
    byType('header').find((n) => n.props.field === 'code')!.props.onFilter('02');
    await settle();
    expect(table(0).dataSource).toEqual([model.colors[1]]);
    await check(0, '2');
    await click(root, '添加款色');
    expect(table(0).dataSource).toEqual(model.colors);
    expect(table(0).rowSelection.selectedRowKeys).toEqual([]);
    expect(api.focus).toHaveBeenCalledWith(expect.anything(), table(0)['row-key'](model.colors[2]), undefined, true);
  });
  it.each(['cancel', 'removed', 'disabled', 'moved'] as const)('关闭尺码浏览框后有条件归还焦点 %s', async (scenario) => {
    const { byType, button, model } = mount();
    const body = {};
    const trigger = { focus: vi.fn(), disabled: false, isConnected: true, ownerDocument: { body, activeElement: body } };
    button('带入组内尺码')!.onClick({ currentTarget: trigger });
    await settle();
    if (scenario === 'removed') trigger.isConnected = false;
    if (scenario === 'disabled') trigger.disabled = true;
    if (scenario === 'moved') trigger.ownerDocument.activeElement = {};
    byType('sizes')[0].props.onCancel();
    await settle();
    expect(byType('sizes')).toHaveLength(0);
    expect(model.sizes).toHaveLength(1);
    expect(trigger.focus).toHaveBeenCalledTimes(scenario === 'cancel' ? 1 : 0);
    if (scenario === 'cancel') expect(trigger.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
  it('浏览时不写款码，撤销组查询权后原回调无效，重新选择只追加一次', async () => {
    const { root, model, byType, queue } = mount();
    const row = { code: 'L', name: '大码', sortOrder: 2 };
    await click(root, '带入组内尺码');
    const old = byType('sizes')[0].props;
    expect(model.sizes).toHaveLength(1);
    denied.add('product:sizeGroup:query');
    old.onAdd([row]);
    expect(model.sizes).toHaveLength(1);
    old.onCancel();
    denied.clear();
    await settle();
    await click(root, '带入组内尺码');
    const add = byType('sizes')[0].props.onAdd;
    add([row]);
    add([row]);
    await settle();
    expect(model.sizes.map((s) => s.code)).toEqual(['M', 'L']);
    expect(queue).toHaveBeenCalledExactlyOnceWith('详情·带入组内尺码');
    expect(api.focus).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/^draft-/), undefined, false);
  });
  it.each(['撤权', '改选', '关闭'])('查询颜色期间%s，不回填过期的选择', async (reason) => {
    const { model, pick, button, queue } = mount();
    const result = Promise.withResolvers<{ data: { id: string; code: string; name: string }[] }>();
    api.query.mockReturnValueOnce(result.promise);
    await pick('a');
    const task = button('带入颜色')!.onClick();
    if (reason === '撤权') denied.add('productColor.name');
    if (reason === '改选') await pick('b');
    if (reason === '关闭') { unmount?.(); unmount = undefined; }
    result.resolve({ data: [{ id: 'a', code: '03', name: '红' }] });
    await task;
    await settle();
    expect(model.colors).toHaveLength(2);
    expect(queue).not.toHaveBeenCalled();
    expect(api.error).not.toHaveBeenCalled();
  });
  it.each([
    { scenario: '清空后重选', interim: [] },
    { scenario: '改选后选回', interim: ['b'] },
  ])('带入颜色时$scenario，即便同一轮更新也只接收重新确认的结果', async ({ interim }) => {
    const { model, pick, button, queue, byType } = mount();
    const result = Promise.withResolvers<{ data: { id: string; code: string; name: string }[] }>();
    api.query.mockReturnValueOnce(result.promise);
    await pick('a');
    const task = button('带入颜色')!.onClick();
    const change = byType('colors')[0].props['onUpdate:value'];
    change(interim);
    change(['a']);
    await settle();
    await button('带入颜色')!.onClick();
    expect(api.query).toHaveBeenCalledTimes(1);
    result.resolve({ data: [{ id: 'a', code: '03', name: '旧名称' }] });
    await task;
    await settle();
    expect(model.colors).toHaveLength(2);
    expect(queue).not.toHaveBeenCalled();
    expect(byType('colors')[0].props.value).toEqual(['a']);
    api.query.mockResolvedValueOnce({ data: [{ id: 'a', code: '03', name: '新名称' }] });
    await button('带入颜色')!.onClick();
    await settle();
    expect(api.query).toHaveBeenCalledTimes(2);
    expect(model.colors).toHaveLength(3);
    expect(model.colors[2]).toMatchObject({ colorId: 'a', code: '03', name: '新名称' });
    expect(byType('colors')[0].props.value).toEqual([]);
    expect(queue).toHaveBeenCalledExactlyOnceWith('详情·带入颜色');
  });
  it('按勾选顺序追加，未获授权的源字段不能带入，重复批次不会部分写入', async () => {
    const { root, model, pick, queue } = mount();
    denied.add('productColor.customerColorName');
    api.query.mockResolvedValue({ data: [
      { id: 'a', code: '03', name: '红', customerColorName: '隐藏' },
      { id: 'b', code: '04', name: '黑' },
      { id: 'c', code: '05', name: '白' },
    ] });
    await pick('b', 'a');
    await click(root, '带入颜色');
    expect(model.colors.map((r) => r.code)).toEqual(['01', '02', '04', '03']);
    expect(model.colors[3].customerColorName).toBeUndefined();
    await pick('c', 'a');
    await click(root, '带入颜色');
    expect(api.warn).toHaveBeenCalledWith('存在相同色号，未覆盖已有款色');
    expect(model.colors).toHaveLength(4);
    expect(queue).toHaveBeenCalledExactlyOnceWith('详情·带入颜色');
  });
});
