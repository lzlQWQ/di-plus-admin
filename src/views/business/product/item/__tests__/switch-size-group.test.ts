import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { buildItemInput, draftOf, type Item } from '/@/api/business/product/item/item-model';
import type { ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
import SwitchSizeGroup from '../components/switch-size-group.vue';

const query = vi.hoisted(() => vi.fn());
const options = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
const access = reactive({ active: true, hidden: new Set<string>(), denied: new Set<string>(), query: true });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/size-group/size-group-api', () => ({ productSizeApi: { queryList: query } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => access.active, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: report } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: () => access.query,
    canViewField: (resource: string, field: string) => !access.hidden.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !access.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/system/common-select/loaders', () => ({
  COMMON_SELECT_LOADER_MAP: { productSizeGroup: options },
  excludeOptions: (values: unknown[]) => values,
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const original = {
  id: '123', version: 2, sizeGroupId: '100',
  sizes: [
    { id: '5', version: 7, sizeId: '101', code: '01', name: '自定款码', sizeSpec: '自定号型', sortOrder: 1,
      customerCode: 'C01', rowExtensions: { grade: ['甲'] } },
    { code: '02', name: '手工款码', sortOrder: 2 },
    { sizeId: '103', code: '03', name: '另一个款码', sortOrder: 3 },
  ],
  materials: [{ materialId: '2000', sourceVersion: 5, styleSize: '01', quantity: '0.100' }],
};
const size = (code: string, id: string): ProductSizeVO => ({ code, id, name: '目标' + code, version: 8, groupId: '200', disabledFlag: false });
const first = size('01', '90071992547409010');
const second = size('03', '90071992547409012');
const data = [second, size('02', '202'), first, size('04', '204')];

let close: () => void;
beforeEach(() => {
  access.active = access.query = true;
  access.hidden.clear();
  access.denied.clear();
  query.mockReset().mockResolvedValue({ data });
  options.mockReset().mockResolvedValue([{ value: '100', label: '旧组' }, { value: '200', label: '新组' }]);
  report.mockClear();
});
afterEach(() => close?.());

function mount(item: Item = original, disabled = false) {
  const draft = reactive(draftOf(structuredClone(item)));
  const root = node('root');
  const app = renderer.createApp(SwitchSizeGroup, { modelValue: draft, disabled });
  app.component('a-select', container('group'));
  for (const name of ['button', 'spin', 'modal', 'alert', 'tag', 'checkbox', 'space', 'popover']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) || []),
        ...(attrs.dataSource as object[]).map((record) => h('tr', {}, columns.flatMap((column) => slots.bodyCell?.({ column, record }) || []))),
      ]);
    },
  }));
  app.mount(root);
  close = () => app.unmount();
  const find = (name: string) => all(root).find((n) => n.type === name)?.props;
  const choose = async (id: string | undefined = '200', clear = false) => {
    await settle();
    const value = clear ? undefined : id;
    // CommonSelect 自己将底层 change 转成选值更新和带标签的 option-change。
    find('group')!.onChange(value);
    await settle();
  };
  const confirm = () => click(root, '确认换组');
  const button = () => all(root).find((n) => n.type === 'button' && content(n).includes('确认换组'))!.props;
  return { draft, root, choose, find, confirm, button };
}

describe('款号尺码组切换', () => {
  it('无权查看尺码组标签时不挂载选项，也不以主键代替名称', async () => {
    access.hidden.add('productSizeGroup.code');
    access.hidden.add('productSizeGroup.name');
    const { find, root } = mount();
    await settle();
    expect(options).not.toHaveBeenCalled();
    expect(find('group')).toBeUndefined();
    expect(content(root)).not.toContain('100');
  });
  it('旧组不在可用选项时只显示占位，不泄露主键', async () => {
    options.mockResolvedValueOnce([{ value: '200', label: '新组' }]);
    const { find } = mount();
    await settle();
    expect(find('group')!.options).toContainEqual({ value: '100', label: '—', disabled: true });
  });
  it('仅有手工款码时，选择或清除组均不读取或自动带入组内尺码', async () => {
    const { draft, choose, find } = mount({ ...original, sizes: [original.sizes[1]] });
    await choose();
    expect(draft.sizeGroupId).toBe('200');
    await choose(undefined, true);
    expect(draft.sizeGroupId).toBeUndefined();
    expect(draft.sizes).toEqual([original.sizes[1]]);
    expect(find('modal')).toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });
  it('取消保留原组和原行，再次选择同一组仍可核对', async () => {
    const { root, draft, choose, find } = mount();
    await choose();
    expect(draft.sizeGroupId).toBe('100');
    expect(content(root)).toContain('新尺码组 新组');
    const field = find('table')!.columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.size.list');
    expect(field.companyDisplay(find('table')!.dataSource[0])).toBe('尺码 #' + first.id);
    expect(draft.sizes[0].sizeId).toBe('101');
    expect(find('table')!.dataSource.map((r: { index: number }) => r.index)).toEqual([1, 3]);
    expect(content(root)).toContain('目标01');
    expect(content(root)).not.toContain('目标02');
    await click(root, '取消');
    expect(find('group')!.value).toBe('100');
    expect(draft.sizes).toEqual(original.sizes);
    expect(buildItemInput(draft, original, () => true, true)).not.toHaveProperty('sizes');
    await choose();
    expect(find('modal')).toBeDefined();
  });
  it('确认只更新来源，保留同一对象、主键及版本、手填、扩展和用料，保存契约只送变更组', async () => {
    const { choose, draft, confirm } = mount();
    const row = draft.sizes[0];
    await choose();
    await confirm();
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledWith({ groupId: '200', disabledFlag: false });
    expect(draft.sizeGroupId).toBe('200');
    expect(draft.sizes[0]).toBe(row);
    expect(draft.sizes).toEqual([{ ...original.sizes[0], sizeId: first.id }, original.sizes[1], { ...original.sizes[2], sizeId: second.id }]);
    expect(draft.materials[0].styleSize).toBe('01');
    const payload = buildItemInput(draft, original, () => true, true);
    expect(payload).toMatchObject({ id: original.id, version: 2, sizeGroupId: '200', sizes: [
      { id: '5', version: 7, sizeId: first.id, code: '01', name: '自定款码', sizeSpec: '自定号型' }, { code: '02' }, { sizeId: second.id },
    ] });
    expect(payload).not.toHaveProperty('materials');
  });
  it('筛掉的行不可连带确认，恢复全部并排序后仍按原行匹配', async () => {
    const { root, choose, button, draft, find, confirm } = mount();
    await choose();
    const header = () => all(root).find((n) => n.type === 'header' && content(n) === '款码编码')!.props;
    header().onFilter('03');
    await settle();
    expect(find('table')!.dataSource).toHaveLength(1);
    expect(button().disabled).toBe(true);
    await button().onClick();
    expect(query).toHaveBeenCalledTimes(1);
    await click(root, '显示全部后确认');
    header().onSort();
    await settle();
    header().onSort();
    await settle();
    expect(find('table')!.dataSource[0].index).toBe(3);
    await confirm();
    expect(draft.sizes.map((r) => r.sizeId)).toEqual([first.id, undefined, second.id]);
  });
  it('停用、跨组和前导零不同均不匹配，需明确同意才可解除未匹配行来源', async () => {
    query.mockResolvedValue({ data: [{ ...first, disabledFlag: true }, { ...first, groupId: '300' }, size('1', '205'), second] });
    const { draft, choose, button, find, confirm } = mount();
    await choose();
    expect(button().disabled).toBe(true);
    await button().onClick();
    expect(draft.sizes).toEqual(original.sizes);
    find('checkbox')!['onUpdate:checked'](true);
    await settle();
    await confirm();
    expect(draft.sizes[0]).toEqual({ ...original.sizes[0], sizeId: undefined });
    expect(draft.sizes[2].sizeId).toBe(second.id);
  });
  it('清除组须独立确认，保留每行已填写资料且不发起无范围查询', async () => {
    const { root, choose, draft } = mount();
    await choose(undefined, true);
    expect(draft.sizeGroupId).toBe('100');
    await click(root, '清除组并转为手工款码');
    expect(draft.sizeGroupId).toBeUndefined();
    expect(draft.sizes).toEqual(original.sizes.map((r) => ({ ...r, sizeId: undefined })));
    expect(query).not.toHaveBeenCalled();
  });
  it.each(['locked', 'skus', 'productItem.sizes', 'productItem.sizeGroupId', 'productSize.code', 'query'])('只读、规格或权限阻断 %s', async (block) => {
    const item: Item = structuredClone(original);
    if (block === 'skus') item.skus = [{ id: '789', itemColorId: '9', itemSizeId: '5', version: 2 }];
    if (block === 'query') access.query = false;
    if (block.startsWith('productItem')) access.denied.add(block);
    if (block === 'productSize.code') access.hidden.add(block);
    const { draft, choose, find } = mount(item, block === 'locked');
    expect(find('group')!.disabled).toBe(true);
    await choose();
    expect(query).not.toHaveBeenCalled();
    expect(draft.sizeGroupId).toBe('100');
  });
  it('新组尺码名称无查看权时不会回显或参与匹配', async () => {
    access.hidden.add('productSize.name');
    const { choose, root, find, confirm, draft } = mount();
    await choose();
    expect(content(root)).not.toContain('目标01');
    expect(find('table')!.dataSource[0].sourceName).toBeUndefined();
    await confirm();
    expect(draft.sizes[0].sizeId).toBe(first.id);
  });
  it.each([{ version: 99 }, { id: '1000' }, { disabledFlag: true }, { code: '8' }, { name: '已改名' }])('复读来源变化 %j 时不部分切换', async (change) => {
    const { draft, choose, confirm, find, root } = mount();
    await choose();
    query.mockResolvedValueOnce({ data: [second, { ...first, ...change }] });
    await confirm();
    expect(find('alert')!.message).toContain('已变化');
    expect(draft.sizes).toEqual(original.sizes);
    expect(draft.sizeGroupId).toBe('100');
    await click(root, '重新核对');
    await confirm();
    expect(draft.sizes[0].sizeId).toBe(first.id);
  });
  it.each(['cancel', 'session', 'revoke', 'draft', 'record', 'sku'])('核对在途双击后%s，响应失效', async (event) => {
    const { draft, choose, button, root } = mount();
    await choose();
    let finish!: (result: { data: ProductSizeVO[] }) => void;
    query.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { onClick } = button();
    const pending = onClick();
    await onClick();
    await settle();
    expect(button().loading).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);
    if (event === 'cancel') await click(root, '取消');
    if (event === 'session') access.active = false;
    if (event === 'revoke') access.denied.add('productItem.sizes');
    if (event === 'draft') draft.sizes[0].code = '不同编码';
    if (event === 'record') draft.id = '23';
    if (event === 'sku') draft.skus = [{ id: '1', version: 1, itemSizeId: '5', itemColorId: '2' }];
    await settle();
    finish({ data });
    await pending;
    expect(draft.sizeGroupId).toBe('100');
    expect(draft.sizes.map((row) => row.sizeId)).toEqual(['101', undefined, '103']);
    expect(report).not.toHaveBeenCalled();
  });
  it('读取异常和重复编码均不当作整组未匹配处理', async () => {
    query.mockRejectedValueOnce(new Error('测试失败')).mockResolvedValueOnce({ data: [first, first] });
    const { root, draft, choose, find } = mount();
    await choose();
    expect(find('alert')!.message).toContain('未能读取');
    expect(report).toHaveBeenCalledOnce();
    await click(root, '重新核对');
    expect(find('alert')!.message).toContain('重复');
    expect(find('checkbox')).toBeUndefined();
    expect(draft.sizeGroupId).toBe('100');
  });
});
