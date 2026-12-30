import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { TableOperator } from '/@/test-utils/reference-layout';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import StyleMaterials from '../components/style-materials.vue';

import type { ItemColor, ItemSize, StyleMaterial } from '/@/api/business/product/item/item-model';

const access = reactive({ accessory: true, review: true, alternate: true, hidden: new Set<string>() });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('../components/style-material-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('fields') }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (p: string) => p === 'material:accessory:query' ? access.accessory : !access.hidden.has(p),
    canViewField: (resource: string, field: string) => !access.hidden.has(resource + '.' + field) &&
      (resource !== 'productMaterialConfirmation' || (field === 'alternateColor' ? access.alternate : access.review)),
    canEditField: (_: string, field: string) => field !== 'alternateColor' || access.alternate,
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { success: vi.fn() } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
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

function mount({ readonly = false, confirmationBlocked = false, size = 2, active = true } = {}) {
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
  const colors = reactive<ItemColor[]>([]);
  const sizes = reactive<ItemSize[]>([]);
  const app = renderer.createApp(StyleMaterials, { modelValue: model, readonly, confirmationBlocked, colors, sizes, active, onConfirmMaterial: confirm });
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
      const expanded = attrs['expanded-row-keys'] as string[] | undefined;
      return h('table', attrs, [
        ...cols.map((column) => h('th', { key: column.dataIndex }, slots.headerCell?.({ column }))),
        ...(attrs.dataSource as StyleMaterial[]).map((record) =>
          h('tr', {}, cols.map((column) => h('td', { key: column.dataIndex }, slots.bodyCell?.({ column, record }))))),
        ...(attrs.dataSource as StyleMaterial[]).flatMap((record) =>
          record.id && expanded?.includes(record.id) ? slots.expandedRowRender?.({ record }) ?? [] : []),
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
  return { root, model, find, grid, confirm, header, check, show, button, queue, colors, sizes };
}

describe('款号面辅料整表', () => {
  it('按物料档案键分列显示，展开按详情权限读取，缺来源类别和撤权均不串值', async () => {
    const { root, model, grid } = mount({ readonly: true, size: 3 });
    model[0].materialId = '9223372036854775791';
    model[1].materialId = '9223372036854775792';
    model[2].snapshot!.accessory = undefined;
    model[2].materialId = model[0].materialId;
    await settle();
    const original = JSON.stringify(model);
    const fields = () => grid().columns.filter((column: { reference?: boolean }) => column.reference);
    const [fabric, accessory] = fields();
    expect(fabric).toMatchObject({ source: 'materialItem', dataIndex: 'ref.materialItem.list' });
    expect(accessory).toMatchObject({ source: 'materialAccessory', dataIndex: 'ref.materialAccessory.list' });
    expect(model.map((row) => fabric.headerValue(row))).toEqual(['当前面料 #9223372036854775791', '', '']);
    expect(model.map((row) => fabric.companyDisplay(row))).toEqual(['当前面料 #9223372036854775791', '—', '—']);
    expect(model.map((row) => accessory.companyDisplay(row))).toEqual(['—', '当前辅料 #9223372036854775792', '—']);
    grid().onExpandedRowsChange([model[1].id]);
    await settle();
    const expanded = all(root).find((item) => item.type === 'descriptions')!;
    expect(content(expanded)).toContain('当前辅料 #9223372036854775792');
    expect(content(expanded)).not.toContain('当前面料');
    access.hidden.add('materialItem.name');
    await settle();
    expect(fields()).toHaveLength(1);
    expect(fabric.companyDisplay(model[0])).toBe('—');
    access.accessory = false;
    await settle();
    expect(fields()).toHaveLength(0);
    expect(content(root)).not.toContain('当前辅料 #');
    expect(JSON.stringify(model)).toBe(original);
  });

  it('个人隐藏试算物料名时仅收起试算引用，主清单与合计保留，恢复后重新显示', async () => {
    const { root, grid, model } = mount();
    await click(root, '用料清单试算');
    const preview = () => all(root).filter((item) => item.type === 'table')[1].props;
    const fields = () => preview().columns.filter((column: { reference?: boolean }) => column.reference);
    const settings = all(root).find((item) => item.type === 'operator' && item.props.onColumnsState)!.props.onColumnsState;
    const totals = () => preview().dataSource.map((row: { gross: string }) => row.gross);
    expect(fields()).toHaveLength(2);
    expect(totals()).toEqual(['2.2', '2.11']);
    settings([{ columnKey: 'name', showFlag: false, sort: 1 }]);
    await settle();
    expect(fields()).toHaveLength(0);
    expect(totals()).toEqual(['2.2', '2.11']);
    const main = grid().columns.filter((column: { reference?: boolean }) => column.reference);
    expect(main).toHaveLength(2);
    expect(main[0].headerValue(model[0])).toBe('当前面料 #' + model[0].materialId);
    settings([]);
    await settle();
    expect(fields()).toHaveLength(2);
    expect(fields()[1].headerValue(preview().dataSource[1])).toBe('当前辅料 #' + model[1].materialId);
  });

  it('试算按完整分组键关联，清单筛选不影响汇总，来源冲突不显示额外字段', async () => {
    const { root, model, show } = mount({ size: 3 });
    model[1].snapshot!.name = model[0].snapshot!.name;
    model[2].materialId = model[0].materialId;
    model[2].colorNumber = model[0].colorNumber = '白';
    model[2].specName = model[0].specName = '大';
    await show('辅料');
    await click(root, '用料清单试算');
    const preview = () => all(root).filter((item) => item.type === 'table')[1].props;
    const fields = () => preview().columns.filter((column: { reference?: boolean }) => column.reference);
    expect(preview().dataSource).toHaveLength(2);
    expect(preview().dataSource[0].gross).toBe('4.31');
    expect(fields()[0].headerValue(preview().dataSource[0])).toBe('当前面料 #' + model[0].materialId);
    expect(fields()[1].companyDisplay(preview().dataSource[1])).toBe('当前辅料 #' + model[1].materialId);
    model[2].snapshot!.accessory = true;
    await settle();
    expect(fields()[0].companyDisplay(preview().dataSource[0])).toBe('—');
    expect(fields()[1].companyDisplay(preview().dataSource[0])).toBe('—');
    expect(fields()[0].headerValue(preview().dataSource[0])).toBe('');
    expect(fields()[1].headerValue(preview().dataSource[0])).toBe('');
  });

  it('款色与款码候选只按来源键显示，手工同码不推断，选择后仍只写文字编码', async () => {
    const { root, colors, sizes, model } = mount();
    colors.push({ id: '81', colorId: '91', code: 'C', name: '白 · 雪', sortOrder: 1 });
    sizes.push({ id: '82', sizeId: '92', code: 'S', name: '小', sortOrder: 1 }, { id: '92', code: '92', name: '手填', sortOrder: 2 });
    await settle();
    const cell = (label: string) => all(root).find((item) => item.props['aria-label'] === '第 1 行' + label)?.props;
    expect(cell('适用款色')!.options[0]).toMatchObject({ label: 'C · 白 · 雪', value: 'C', reference: '颜色·测试 颜色 #91' });
    expect(cell('适用款码')!.options[0]).toMatchObject({ label: 'S · 小', value: 'S', reference: '尺码·测试 尺码 #92' });
    expect(cell('适用款码')!.options[1].reference).toBe('');
    cell('适用款色')!.onChange('C');
    cell('适用款码')!.onChange('S');
    await settle();
    expect(model[0]).toMatchObject({ styleColor: 'C', styleSize: 'S' });
    expect(JSON.stringify(model)).not.toContain('#');
    await click(root, '用料清单试算');
    const preview = (label: string) => all(root).find((item) => item.props.placeholder === label)!.props;
    expect(preview('选择款色').options[0]).toMatchObject({ label: '白 · 雪 · C', value: 'C', reference: '颜色·测试 颜色 #91' });
    preview('选择款色')['onUpdate:value']('C');
    preview('选择款码')['onUpdate:value']('S');
    await settle();
    expect(all(root).filter((item) => item.type === 'table')).toHaveLength(2);
    access.hidden.add('product:color:query');
    access.hidden.add('productItem.sizes');
    await settle();
    expect(cell('适用款色')!.options[0].reference).toBe('');
    expect(cell('适用款码')).toBeUndefined();
    expect(model[0]).toMatchObject({ styleColor: 'C', styleSize: 'S' });
  });

  it('未激活页签不显示档案字段', () => {
    const { grid } = mount({ active: false });
    expect(grid().columns.some((column: { reference?: boolean }) => column.reference)).toBe(false);
  });

  it('搜索暂时无结果时保留来源表头过滤，取消搜索仍按原条件展示', async () => {
    const { grid, header, root, model } = mount();
    await settle();
    const field = 'ref.materialItem.list';
    expect(header(field)).toMatchObject({ resizeOnly: false, filterOnly: true });
    header(field).onFilter('当前面料');
    await settle();
    expect(grid().dataSource).toEqual([model[0]]);
    const search = all(root).find((item) => item.props['aria-label'] === '搜索用料')!.props;
    search['onUpdate:value']('无此物料');
    await settle();
    expect(grid().dataSource).toHaveLength(0);
    expect(header(field).filter).toBe('当前面料');
    search['onUpdate:value']('');
    await settle();
    expect(grid().dataSource).toEqual([model[0]]);
    const previousFilter = header(field).onFilter;
    access.hidden.add('materialItem.name');
    await settle();
    expect(grid().dataSource).toEqual(model);
    previousFilter('当前面料');
    await settle();
    expect(grid().dataSource).toEqual(model);
  });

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
