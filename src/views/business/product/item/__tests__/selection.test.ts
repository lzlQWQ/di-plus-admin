import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import StyleMaterials from '../components/style-materials.vue';

import type { StyleMaterial } from '/@/api/business/product/item/item-model';

const access = reactive({ accessory: true, review: true, alternate: true, hidden: new Set<string>() });
vi.mock('../components/style-material-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('fields') }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (p: string) => p === 'material:accessory:query' ? access.accessory : true,
    canViewField: (resource: string, field: string) => !access.hidden.has(resource + '.' + field) &&
      (resource !== 'productMaterialConfirmation' || (field === 'alternateColor' ? access.alternate : access.review)),
    canEditField: (_: string, field: string) => field !== 'alternateColor' || access.alternate,
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { success: vi.fn() } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: container('archive') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

let unmount: () => void;
afterEach(() => {
  unmount?.();
  access.hidden.clear();
  Object.assign(access, { accessory: true, review: true, alternate: true });
});

function mount({ readonly = false, confirmationBlocked = false, size = 2 } = {}) {
  const root = node('root');
  const model = reactive(
    Array.from({ length: size }, (_, i) => ({
      id: '900719925474099' + i,
      materialId: '900719925474099' + i,
      sourceVersion: 1,
      quantity: i === 0 ? '2.2' : '2.11',
      usageName: '部位' + (i + 1),
      primaryFlag: i === 0,
      confirmation: { confirmed: false, approved: false },
      snapshot: { name: i === 1 ? '扣子' : '棉布' + i, code: 'M' + i, accessory: i === 1, colors: ['白','绿','灰'], processUnit: '米' },
      rowExtensions: { ext_create: ['A'], ext_read: ['B'] },
    }))
  ) as (StyleMaterial & { rowExtensions: Record<string, string[]> })[];
  const queue = vi.fn();
  const confirm = vi.fn();
  const app = renderer.createApp(StyleMaterials, { modelValue: model, readonly, confirmationBlocked, colors: [], sizes: [], onConfirmMaterial: confirm });
  app.provide(designKey, {
    queue,
    rowFields: ref(
      ['ext_create', 'ext_read'].map((code) => ({
        field: { code, name: code, anchor: 'rows.materials', active: true, kind: 'TEXT' },
        create: code === 'ext_create',
      }))
    ),
  } as unknown as ReturnType<typeof provideDesign>);
  for (const name of ['space','button','modal','select','input-number','alert','empty','segmented','tag','checkbox','descriptions','descriptions-item','input','pagination','popconfirm'])
    app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const cols = attrs.columns as { dataIndex: string }[];
      return h('table', attrs, [
        ...cols.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as StyleMaterial[]).map((record) => h('tr', {}, cols.flatMap((column) => slots.bodyCell?.({ column, record }) ?? []))),
      ]);
    },
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const find = (type: string) => all(root).find((n) => n.type === type)!.props;
  const header = (key: string) => all(root).find((n) => n.type === 'header' && n.props.field === key)!.props;
  const button = (key: string) => all(root).find((n) => n.type === 'button' && content(n).trim() === key)?.props;
  const grid = () => find('table');
  const check = async (...keys: string[]) => { grid()['row-selection'].onChange(keys); await settle(); };
  const show = async (kind: string) => { find('segmented')['onUpdate:value'](kind); await settle(); };
  return { root, model, find, grid, confirm, header, check, show, button, queue };
}

describe('款号面辅料整表', () => {
  it('全部用料同屏，原有行与复制行各自保留动态字段权限', async () => {
    const { root, model, grid } = mount();
    expect(grid().dataSource).toHaveLength(2);
    expect(content(root)).toContain('棉布0');
    expect(content(root)).toContain('扣子');
    expect(content(root)).not.toContain('下一行');
    expect(content(root)).not.toContain('上一行');
    await click(root, '复制');
    expect(model[1].rowExtensions).toEqual({ ext_create: ['A'] });
    expect(model[1].primaryFlag).toBe(false);
    expect(model[1].id).toBeUndefined();
    expect(model[1].confirmation).toBeUndefined();
    model[1].rowExtensions.ext_create[0] = '已修改';
    expect(model[0].rowExtensions.ext_create).toEqual(['A']);
    expect(new Set(model.map(grid()['row-key'])).size).toBe(3);
  });
  it('输入用量与损耗只改当前行，同步计算含损耗用量', async () => {
    const { model, grid, root } = mount();
    const inputs = all(root).filter((n) => n.type === 'decimal');
    expect(inputs).toHaveLength(4);
    inputs[2].props['onUpdate:value']('1.25');
    inputs[3].props['onUpdate:value']('5');
    await settle();
    expect(model.map((r) => r.quantity)).toEqual(['2.2', '1.25']);
    expect(grid().columns.find((c: { dataIndex: string }) => c.dataIndex === 'grossUsage').headerValue(model[1])).toBe('1.3125');
    expect(content(root)).toContain('1.3125');
  });
  it('表头排序后删除只作用于原始行，搜索、复制重新定位目标', async () => {
    const { model, grid, header, root } = mount();
    header('quantity').onSort();
    await settle();
    expect(grid().dataSource.map((row: StyleMaterial) => row.quantity)).toEqual(['2.11', '2.2']);
    await click(root, '移除');
    expect(model).toHaveLength(1);
    expect(model[0].quantity).toBe('2.2');
    await click(root, '复制');
    expect(model).toHaveLength(2);
    expect(grid().dataSource[0].id).toBeDefined();
  });
  it('类型、关键词和表头过滤不改变试算或原始顺序，筛掉的选择不复活', async () => {
    const { model, root, find, header, grid, show, check } = mount();
    await check(model[0].id!, model[1].id!);
    await show('辅料');
    expect(grid().dataSource).toHaveLength(1);
    expect(grid()['row-selection'].selectedRowKeys).toEqual([model[1].id]);
    await show('全部');
    header('material').onFilter('棉布');
    await settle();
    expect(grid()['row-selection'].selectedRowKeys).toEqual([]);
    expect(grid().dataSource).toEqual([model[0]]);
    await click(root, '清除筛选与排序');
    const search = all(root).find((n) => n.props['aria-label'] === '搜索用料')!;
    search.props['onUpdate:value']('部位2');
    await settle();
    expect(grid().dataSource).toEqual([model[1]]);
    await click(root, '用料清单试算');
    expect(find('operator')['table-id']).toBe(31405);
    header('gross').onSort();
    await settle();
    const preview = all(root).filter((n) => n.type === 'table')[1];
    expect(preview.props.dataSource.map((row: { gross: string }) => row.gross)).toEqual(['2.11', '2.2']);
    expect(model.map((row) => row.quantity)).toEqual(['2.2', '2.11']);
  });
  it('保存前禁止确认，未保存行仍可勾选移除', async () => {
    const { model, root, grid, check, button, find } = mount({ confirmationBlocked: true });
    await click(root, '复制');
    await check(grid()['row-key'](model[1]));
    expect(button('用料确认')?.disabled).toBe(true);
    find('popconfirm')['onUpdate:open'](true);
    find('popconfirm').onConfirm();
    await settle();
    expect(model.map((item) => item.id)).toEqual(['9007199254740990', '9007199254740991']);
  });
  it('仅向父表提交当前可见的授权行，锁定行不允许移除或更换主面料', async () => {
    const { model, root, check, button, confirm, show, find } = mount();
    model[0].confirmation = { confirmed: true, approved: false };
    await check(model[0].id!, model[1].id!);
    expect(button('批量移除')?.disabled).toBe(true);
    expect(find('checkbox').disabled).toBe(true);
    await show('面料');
    await click(root, '用料反确认');
    expect(confirm).toHaveBeenCalledWith([model[0].id], false, false);
    await click(root, '用料审核');
    expect(confirm).toHaveBeenCalledWith([model[0].id], true, true);
    model[0].confirmation.approved = true;
    await settle();
    expect(button('用料反确认')?.disabled).toBe(true);
    await click(root, '用料撤审');
    expect(confirm).toHaveBeenLastCalledWith([model[0].id], false, true);
  });
  it('主色与替代色不能相同或在主色清空后残留', async () => {
    const { root, model } = mount();
    model[0].colorNumber = '白';
    model[0].alternateColor = '绿';
    await settle();
    const control = all(root).find((n) => n.type === 'select' && n.props['aria-label'] === '第 1 行选用色号')!;
    control.props.onChange('绿');
    expect(model[0].alternateColor).toBeUndefined();
    expect(model[0].colorNumber).toBe('绿');
  });
  it('保留原行键与手工调序，筛选期间不可移动到隐藏行', async () => {
    const { model, grid, root, show } = mount({ size: 3 });
    const first = model[0];
    const down = () => all(root).find((n) => n.type === 'button' && n.props['aria-label'] === '下移第 1 行')!.props;
    await show('面料');
    expect(down().disabled).toBe(true);
    down().onClick();
    expect(model[0]).toBe(first);
    await show('全部');
    down().onClick();
    await settle();
    expect(model[1]).toBe(first);
    expect(grid()['row-key'](model[1])).toBe(first.id);
  });
  it('跨类别引用先核对整批，取消或错类不改变草稿，合法选择一次追加并触发一次设计联动', async () => {
    const { model, root, show, find, queue, grid } = mount();
    await show('辅料');
    await click(root, '引用面料');
    find('picker').onCancel();
    await settle();
    expect(model.length).toBe(2);
    await click(root, '引用面料');
    const fabric = { materialId: '77', sourceVersion: 3, snapshot: { accessory: false, name: '布' } };
    find('picker').onAdd([fabric, { ...fabric, snapshot: { accessory: true } }]);
    expect(model.length).toBe(2);
    find('picker').onAdd([fabric, { ...fabric, materialId: '78' }]);
    await settle();
    expect(model.slice(2).map((r) => r.materialId)).toEqual(['77','78']);
    expect(grid().dataSource.length).toBe(4);
    expect(queue).toHaveBeenCalledOnce();
    expect(queue).toHaveBeenCalledWith('详情·引用面料');
  });
  it('撤销来源字段查看权后，列表、查排与试算使用新权限并保留原草稿', async () => {
    const { root, model, grid, header } = mount();
    const fabric = model[0];
    fabric.specName = '暗纹';
    fabric.colorNumber = '白';
    await settle();
    const original = JSON.stringify(model);
    const title = () => grid().columns.find((c: { dataIndex: string }) => c.dataIndex === 'material').headerValue(fabric);
    expect(title()).toContain('M0');
    for (const key of ['code', 'specifications', 'colors', 'processUnitId']) access.hidden.add('materialItem.' + key);
    await settle();
    expect(title()).toBe('棉布0');
    expect(content(root)).not.toContain('M0');
    expect(all(root).some((n) => n.props['aria-label'] === '第 1 行选用色号')).toBe(false);
    header('material').onFilter('M0');
    await settle();
    expect(grid().dataSource).toHaveLength(0);
    await click(root, '清除筛选与排序');
    const search = all(root).find((n) => n.props['aria-label'] === '搜索用料')!.props;
    for (const term of ['暗纹', 'M0']) {
      search['onUpdate:value'](term);
      await settle();
      expect(grid().dataSource).toHaveLength(0);
    }
    search['onUpdate:value']('棉布0');
    await settle();
    expect(grid().dataSource).toEqual([fabric]);
    await click(root, '用料清单试算');
    expect(all(root).some((n) => n.type === 'alert' && n.props.message?.includes('规格或色号不可见'))).toBe(true);
    expect(JSON.stringify(model)).toBe(original);
  });
  it('批量移除确认期间切换分类使旧确认失效，再次确认只删除当前勾选行', async () => {
    const { model, check, show, find, queue } = mount();
    const fabric = model[0];
    await check(fabric.id!, model[1].id!);
    find('popconfirm')['onUpdate:open'](true);
    await settle();
    const previous = find('popconfirm').onConfirm;
    await show('辅料');
    expect(find('popconfirm').open).toBe(false);
    previous();
    await settle();
    expect(model).toHaveLength(2);
    expect(queue).not.toHaveBeenCalled();
    find('popconfirm')['onUpdate:open'](true);
    find('popconfirm').onConfirm();
    await settle();
    expect(model).toEqual([fabric]);
    expect(queue).toHaveBeenCalledOnce();
    expect(queue).toHaveBeenCalledWith('详情·移除');
  });
  it('更换隐藏主面料时可取消，确认前锁定原行会阻止更换', async () => {
    const { root, model, find } = mount({ size: 3 });
    const search = all(root).find((n) => n.props['aria-label'] === '搜索用料')!.props;
    search['onUpdate:value']('部位3');
    await settle();
    const choose = async () => {
      find('checkbox')['onUpdate:checked'](true);
      await settle();
      const dialog = all(root).find((n) => n.type === 'modal' && n.props.title === '更换主面料')!.props;
      expect(dialog.open).toBe(true);
      return dialog;
    };
    (await choose()).onCancel();
    await settle();
    expect(model.map((row) => row.primaryFlag)).toEqual([true, false, false]);
    const prompt = await choose();
    model[0].confirmation!.confirmed = true;
    prompt.onOk();
    await settle();
    expect(model.map((row) => row.primaryFlag)).toEqual([true, false, false]);
    model[0].confirmation!.confirmed = false;
    await settle();
    (await choose()).onOk();
    expect(model.map((row) => row.primaryFlag)).toEqual([false, false, true]);
  });
  it('只读、受限档案及已撤销的操作权限不能被旧按钮绕开', async () => {
    access.accessory = access.review = access.alternate = false;
    const { root, button, grid } = mount({ readonly: true });
    expect(content(root)).not.toContain('扣子');
    expect(content(root)).toContain('来源不可访问');
    expect(button('移除')).toBeUndefined();
    expect(button('引用面料')).toBeUndefined();
    expect(grid()['row-selection']).toBeUndefined();
    expect(grid().columns.map((c: { dataIndex: string }) => c.dataIndex)).not.toContain('alternateColor');
    expect(all(root).filter((n) => n.type === 'decimal').every((n) => n.props.disabled)).toBe(true);
  });
});
