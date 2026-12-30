import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import type { MaterialItemVO, MaterialSpec } from '/@/api/business/material/item/item-model';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import type { DetailRow } from '/@/components/business/design/row-columns';
import MaterialVariants from '../components/material-variants.vue';
import MaterialDetails from '../material-details.vue';

const services = vi.hoisted(() => ({
  warehouses: vi.fn(), locations: vi.fn(), warning: vi.fn(), error: vi.fn(), fabric: vi.fn(), accessory: vi.fn(),
}));
const allowed = reactive({ session: true, hidden: new Set<string>(), locked: new Set<string>() });
vi.mock('vue', async load => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: services.error } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => allowed.session, isStaleSessionError: () => false,
}));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { calculate: services.fabric }, materialAccessoryApi: { calculate: services.accessory },
}));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: { queryTree: services.warehouses } }));
vi.mock('/@/api/business/basic/location/location-api', () => ({ locationApi: { queryPage: services.locations } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({
  hasPermission: () => true,
  canViewField: (resource: string, field: string) => !allowed.hidden.has(resource + '.' + field),
  canEditField: (resource: string, field: string) => !allowed.locked.has(resource + '.' + field),
}) }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({
  getDictData: (code: string) => ({
    product_unit: [{ id: '01', dataLabel: '公斤' }, { id: '02', dataLabel: '米' }, { id: '03', dataLabel: '码' }],
    material_year: [{ id: '04', dataLabel: '2026' }, { id: '05', dataLabel: '2024', disabledFlag: true }],
    product_season: [{ id: '06', dataLabel: '初春' }, { id: '07', dataLabel: '初冬' }],
  })[code] ?? [],
}) }));
vi.mock('ant-design-vue', () => ({
  message: { warning: services.warning }, theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ ArrowUpOutlined: container('up'), ArrowDownOutlined: container('down'), RightOutlined: container('right') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('dict') }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: container('dict-label') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: container('dynamic') }));
vi.mock('/@/components/business/design/reference-fields', async () => {
  const { computed } = await import('vue');
  return {
    useReferenceFields: (config: { source: string; enabled: () => boolean; id: (row: object) => string }) => ({
      columns: computed(() => config.enabled() ? [{
        dataIndex: 'ref_' + config.source, title: '当前档案', width: 150,
        companyDisplay: (row: object) => config.id(row) || '—',
        headerValue: (row: object) => config.id(row) || '—',
      }] : []),
    }),
  };
});

const table = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      const columns = attrs.columns as { dataIndex: string }[];
      const rows = attrs.dataSource as object[];
      const rowKey = attrs['row-key'] as (row: object) => string;
      const custom = attrs['custom-row'] as (row: object) => object;
      return h('table', attrs, [
        ...columns.flatMap(column => slots.headerCell?.({ column }) ?? []),
        ...rows.map(record => h('row', { ...custom(record), key: rowKey(record), line: rowKey(record) },
          columns.map(column => h('cell', { field: column.dataIndex }, slots.bodyCell?.({ record, column })) ))),
        ...(!rows.length ? slots.emptyText?.() ?? [] : []),
      ]);
    };
  },
});
const idA = '9007199254740993555';
const idB = '9007199254740993556';
beforeEach(() => {
  vi.resetAllMocks();
  allowed.hidden.clear();
  allowed.locked.clear();
  allowed.session = true;
  services.warehouses.mockResolvedValue({ data: [
    { root: true, id: '0', name: '总仓' }, { id: '11', name: '甲仓' }, { id: '12', name: '乙仓' },
  ] });
  services.locations.mockResolvedValue({ data: { list: [{ id: idB, name: '新库位' }], total: 1 } });
  services.fabric.mockResolvedValue({ data: '1.5000000' });
  services.accessory.mockResolvedValue({ data: '2.5000000' });
});
let unmount: () => void;
afterEach(() => unmount?.());

type GridRows = Required<Pick<MaterialItemVO, 'units' | 'seasons' | 'elements' | 'attributes' | 'risks' | 'locations'>> & {
  specs: (MaterialSpec & DetailRow)[];
};

async function mount(tab: string, accessory = false) {
  const root = node('root');
  const profile = accessory ? 'materialAccessory' : 'materialItem';
  const state = reactive({ tab, busy: false, readonly: false, dirty: false });
  const data = reactive<GridRows>({
    specs: [
      { id: idA, name: '大', code: '001', specLength: '5', specWidth: '3', specPrice: '2.2', defaultSpec: true, rowExtensions: { ext_mark: ['甲'] } },
      { id: idB, name: '小', code: '002', specLength: '4', specWidth: '2', specPrice: '2.11', defaultSpec: false, rowExtensions: { ext_mark: ['乙'] } },
    ],
    units: [
      { unitId: '02', purchaseQty: '2.2', unitQty: '1', defaultUnit: true, clothWeight: '0.000001' },
      { unitId: '03', purchaseQty: '2.11', unitQty: '1', defaultUnit: false },
    ],
    seasons: [{ yearId: '04', seasonId: '06' }, { yearId: '05', seasonId: '07' }],
    elements: [
      { levelName: '面层', name: '棉', ratio: '66.67' }, { levelName: '面层', name: '麻', ratio: '33.33' },
    ],
    attributes: [{ name: '功能', valueText: '防水' }, { name: '涂层', valueText: '有' }],
    risks: [{ riskType: '掉色', content: '染色' }, { riskType: '尺寸', content: '缩水' }],
    locations: [
      { id: idA, locationId: '44', specName: '大', colorCode: '白', warehouseName: '甲仓', locationName: '旧库位', enabled: false },
      { id: idB, locationId: '55', specName: '小', colorCode: '白', warehouseName: '乙仓', locationName: '零号', enabled: true },
    ],
  });
  const variants = ref<InstanceType<typeof MaterialVariants>>();
  const details = ref<InstanceType<typeof MaterialDetails>>();
  const canSee = (key: string) => !allowed.hidden.has(profile + '.' + key);
  const app = renderer.createApp(defineComponent({
    setup: () => () => {
      const editor = {
        tab: state.tab, busy: state.busy, view: canSee,
        writable: (key: string) => !state.readonly && canSee(key) && !allowed.locked.has(profile + '.' + key),
        onSwitch: (target: string) => { state.tab = target; },
      };
      return h('main', [
        h(MaterialVariants, {
          ...editor, ref: variants, showSection: () => false, id: idA, version: 9, purchase: '01', dirty: state.dirty,
          specs: data.specs, units: data.units, seasons: data.seasons,
          'onUpdate:specs': (value: typeof data.specs) => { data.specs = value; },
          'onUpdate:seasons': (value: typeof data.seasons) => { data.seasons = value; },
          'onUpdate:units': (value: typeof data.units) => { data.units = value; },
        }),
        h(MaterialDetails, {
          ...editor, ref: details, resource: profile, specs: data.specs, colors: [{ code: '白', name: '白' }, { code: '黑', name: '黑' }],
          elements: data.elements, risks: data.risks, attributes: data.attributes, locations: data.locations,
          'onUpdate:elements': (value?: typeof data.elements) => { data.elements = value ?? []; },
          'onUpdate:attributes': (value?: typeof data.attributes) => { data.attributes = value ?? []; },
          'onUpdate:risks': (value?: typeof data.risks) => { data.risks = value ?? []; },
          'onUpdate:locations': (value?: typeof data.locations) => { data.locations = value ?? []; },
        }),
      ]);
    },
  }));
  app.provide('accessoryArchive', accessory);
  app.provide(designKey, { rowFields: ref([{
    field: { code: 'ext_mark', name: '标记', anchor: 'rows.specs', active: true, kind: 'TEXT' },
    edit: false, create: true,
  }]) } as unknown as ReturnType<typeof provideDesign>);
  for (const name of ['card', 'button', 'empty', 'input', 'textarea', 'tag', 'checkbox', 'select']) app.component('a-' + name, container(name));
  app.component('a-table', table);
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const rows = () => all(root).filter(n => n.type === 'row');
  const cell = (i: number, field: string) => rows()[i].children.find(t => t.props.field === field)!;
  const control = (i: number, field: string, type: string) => all(cell(i, field)).find(t => t.type === type)!.props;
  const header = (field: string) => all(root).find(n => n.type === 'header' && n.props.field === field)!.props;
  const button = (where: TestNode, label: string) => all(where).find(n => n.type === 'button' && n.props['aria-label'] === label)!.props;
  const filter = async (field: string, term: string) => { header(field).onFilter(term); await settle(); };
  const sort = async (field: string) => { header(field).onSort(); await settle(); };
  const update = async (i: number, field: string, type: string, value: unknown) => {
    control(i, field, type)['onUpdate:' + (type === 'checkbox' ? 'checked' : 'value')](value);
    await settle();
  };
  return { root, state, data, rows, cell, control, button, filter, sort, update, variants, details };
}

describe.each([false, true])('面辅料整表，辅料入口 %s', accessory => {
  it('货位明细只读关联实际库位及对应仓库，缺少外键不借用行号，撤权后移除', async () => {
    const { data, cell, rows } = await mount('货位', accessory);
    expect(content(cell(0, 'ref_basicLocation'))).toBe('44');
    expect(content(cell(0, 'ref_basicWarehouse'))).toBe('—');
    Object.assign(data.locations![0], { locationId: '77', warehouseId: '11' });
    await settle();
    expect(content(cell(0, 'ref_basicLocation'))).toBe('77');
    expect(content(cell(0, 'ref_basicWarehouse'))).toBe('11');
    expect(JSON.stringify(data.locations)).not.toContain('ref_');
    allowed.hidden.add((accessory ? 'materialAccessory' : 'materialItem') + '.locationId');
    await settle();
    expect(rows()[0].children.some((n) => n.props.field?.startsWith('ref_'))).toBe(false);
  });
  it('规格整表识别字符串主键，按实际价格排序后，写入、默认、移除命中原行', async () => {
    const { data, root, rows, control, button, sort, update, filter } = await mount('规格明细', accessory);
    expect(rows().map(row => row.props.line)).toEqual([idA, idB]);
    await sort('specPrice');
    expect(rows().map(row => row.props.line)).toEqual([idB, idA]);
    expect(button(root, '上移第 2 行').disabled).toBe(true);
    await update(0, 'code', 'input', '改码');
    await update(0, 'defaultSpec', 'checkbox', true);
    expect(data.specs.map(row => [row.id, row.code, row.defaultSpec])).toEqual([[idA, '001', false], [idB, '改码', true]]);
    expect(control(0, 'ext_mark', 'dynamic')).toMatchObject({ disabled: true, value: ['乙'] });
    await filter('name', '小');
    expect(rows()).toHaveLength(1);
    await click(rows()[0], '移除');
    expect(data.specs.map(row => row.id)).toEqual([idA]);
  });
  it('无编号新行连续编辑及换序保持身份，显示全部授权尺寸列，收起时摘要不泄漏无权字段', async () => {
    allowed.hidden.add((accessory ? 'materialAccessory' : 'materialItem') + '.specWidth');
    allowed.locked.add((accessory ? 'materialAccessory' : 'materialItem') + '.specPrice');
    const { data, root, rows, cell, control, button, update, filter } = await mount('规格明细', accessory);
    expect(content(cell(0, 'dimensions'))).toContain('长 5');
    expect(content(cell(0, 'dimensions'))).not.toContain('宽');
    expect(control(0, 'specPrice', 'number').disabled).toBe(true);
    await update(0, 'specPrice', 'number', '9.9999');
    expect(data.specs[0].specPrice).toBe('2.2');
    await click(root, '展开尺寸列');
    expect(cell(0, 'specWidth')).toBeUndefined();
    await update(0, 'specLength', 'input', '8');
    await click(root, '收起尺寸列');
    expect(content(cell(0, 'dimensions'))).toContain('长 8');
    await filter('name', '不存在');
    expect(rows()).toHaveLength(0);
    await click(root, '添加规格');
    const key = rows()[2].props.line;
    expect(key).toMatch(/^draft-/);
    await update(2, 'name', 'input', '新疆棉');
    expect(rows()[2].props.line).toBe(key);
    await update(2, 'code', 'input', '003');
    await update(2, 'ext_mark', 'dynamic', ['丙']);
    button(root, '上移第 3 行').onClick();
    await settle();
    expect(rows()[1].props.line).toBe(key);
    expect(data.specs[1]).toEqual({ name: '新疆棉', code: '003', rowExtensions: { ext_mark: ['丙'] } });
    expect(data.specs[2].rowExtensions).toEqual({ ext_mark: ['乙'] });
  });
  it('校验全量重复编码并撤销遮挡错误的筛选，查看态无新增移除或写入能力', async () => {
    const { data, root, state, rows, control, filter, update, variants } = await mount('规格明细', accessory);
    data.specs[1].code = '001';
    await filter('name', '大');
    expect(rows()).toHaveLength(1);
    state.tab = '年份季节';
    await settle();
    expect(await variants.value?.validate()).toBe(false);
    expect(state.tab).toBe('规格明细');
    expect(rows()).toHaveLength(2);
    expect(control(1, 'code', 'input').status).toBe('error');
    expect(content(root)).toContain('第 2 行，规格编码与第 1 条重复');
    state.readonly = true;
    await settle();
    expect(control(1, 'code', 'input').disabled).toBe(true);
    expect(content(root)).not.toContain('添加规格');
    expect(content(root)).not.toContain('移除');
    await update(1, 'code', 'input', '越权');
    expect(data.specs[1].code).toBe('001');
    expect(await variants.value?.validate()).toBe(true);
  });
  it('年份季节按字典名筛选并保留停用旧值，辅助单位排除采购及工艺单位，整单可继续试算', async () => {
    const { data, root, rows, state, control, update, filter, sort } = await mount('年份季节', accessory);
    await filter('yearId', '2024');
    expect(rows()).toHaveLength(1);
    expect(control(0, 'yearId', 'dict').options).toContainEqual(expect.objectContaining({ id: '05', disabledFlag: true }));
    await update(0, 'seasonId', 'dict', '06');
    expect(data.seasons[1]).toEqual({ yearId: '05', seasonId: '06' });
    state.tab = '辅助单位';
    await settle();
    expect(control(0, 'unitId', 'dict').options).toContainEqual(expect.objectContaining({ id: '01', disabledFlag: true }));
    await click(root, '试算');
    expect(accessory ? services.accessory : services.fabric).toHaveBeenCalledWith(expect.objectContaining({
      id: idA, version: 9, fromUnitId: '01', toUnitId: '02', quantity: '1',
    }));
    await sort('purchaseQty');
    await update(0, 'unitQty', 'number', '0.00000001');
    expect(data.units[1].unitQty).toBe('0.00000001');
    await update(0, 'defaultUnit', 'checkbox', true);
    expect(data.units.map(row => row.defaultUnit)).toEqual([false, true]);
    await click(root, '添加辅助单位');
    expect(data.units[2]).toEqual({ purchaseQty: '1', unitQty: '1' });
  });
  it('筛选后的成分合计及校验仍包括隐藏的原行，失效行可直接修正', async () => {
    const { data, root, rows, update, filter, details } = await mount('成分明细', accessory);
    await filter('name', '麻');
    expect(rows()).toHaveLength(1);
    expect(content(root)).toContain('面层 · 100%');
    await update(0, 'ratio', 'number', '33.32');
    expect(data.elements[1].ratio).toBe('33.32');
    expect(content(root)).toContain('面层 · 99.99%');
    expect(details.value?.validate()).toBe(false);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(services.warning).toHaveBeenCalledWith('成分明细第 1 行，每层成分占比合计须为 100%');
    await update(0, 'ratio', 'number', '66.68');
    expect(details.value?.validate()).toBe(true);
    await click(root, '添加成分');
    expect(data.elements[2]).toEqual({ levelName: '面层' });
  });
  it('属性值和风险内容在页签往返保持草稿，未获授权时整组不渲染', async () => {
    const { data, state, rows, cell, update, details } = await mount('扩展属性', accessory);
    await update(1, 'valueText', 'textarea', '防水薄膜');
    state.tab = '风险评估';
    await settle();
    await update(0, 'content', 'textarea', '');
    expect(data.risks[0].content).toBe('');
    state.tab = '扩展属性';
    await settle();
    expect(data.attributes[1].valueText).toBe('防水薄膜');
    expect(details.value?.validate()).toBe(false);
    await settle();
    expect(state.tab).toBe('风险评估');
    expect(cell(0, 'riskType')).toBeTruthy();
    allowed.hidden.add((accessory ? 'materialAccessory' : 'materialItem') + '.risks');
    await settle();
    expect(rows()).toHaveLength(0);
    expect(details.value?.validate()).toBe(true);
  });
  it('货位多选项在原行内改选，查排与取消不串行，库位异步结果按原始字符串键写入', async () => {
    const { data, rows, cell, control, filter } = await mount('货位', accessory);
    expect(content(cell(0, 'locationName'))).toContain('停用');
    await filter('specName', '小');
    await click(rows()[0], '改选');
    expect(services.warehouses).toHaveBeenCalledWith({ purpose: 'material' });
    expect(control(0, 'warehouseName', 'select').options.map((o: { value: string }) => o.value)).toEqual(['11', '12']);
    await control(0, 'warehouseName', 'select').onChange('11');
    await settle();
    expect(services.locations).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: '11', enabled: true }));
    control(0, 'locationName', 'select').onChange(idB);
    await settle();
    expect(data.locations[0]).toMatchObject({ locationName: '旧库位', enabled: false });
    expect(data.locations[1]).toMatchObject({ id: idB, locationId: idB, locationName: '新库位', warehouseName: '甲仓', enabled: true });
    expect(rows()[0].props.line).toBe(idB);
  });
  it('库位候选迟到、隐藏当前行或切换会话都不能回填到其他行', async () => {
    const { data, rows, cell, control, filter } = await mount('货位', accessory);
    let done!: (page: object) => void;
    services.locations.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }));
    await click(rows()[0], '改选');
    const pending = control(0, 'warehouseName', 'select').onChange('11');
    await filter('specName', '小');
    await click(rows()[0], '改选');
    await control(0, 'warehouseName', 'select').onChange('12');
    done({ data: { list: [{ id: '1', name: '过期库位' }], total: 1 } });
    await pending;
    await settle();
    const place = control(0, 'locationName', 'select');
    expect(place.options).toEqual([{ value: idB, label: '新库位' }]);
    allowed.session = false;
    place.onChange(idB);
    await settle();
    expect(data.locations[1].locationName).toBe('零号');
    allowed.locked.add((accessory ? 'materialAccessory' : 'materialItem') + '.locationId');
    await settle();
    expect(content(cell(0, 'locationName'))).not.toContain('改选');
  });
  it('离开原行后旧库位下拉的回调不能写进新行，即使两行可以选择同一库位', async () => {
    const { data, rows, control } = await mount('货位', accessory);
    await click(rows()[0], '改选');
    await control(0, 'warehouseName', 'select').onChange('11');
    await settle();
    const oldSelect = control(0, 'locationName', 'select').onChange;
    await click(rows()[1], '改选');
    await control(1, 'warehouseName', 'select').onChange('11');
    await settle();
    oldSelect(idB);
    await settle();
    expect(data.locations.map(r => r.locationName)).toEqual(['旧库位', '零号']);
    control(1, 'locationName', 'select').onChange(idB);
    await settle();
    expect(data.locations.map(r => r.locationName)).toEqual(['旧库位', '新库位']);
  });
  it('筛选列键入时保持编辑焦点，离开后再过滤，失效操作不影响筛选外行', async () => {
    const { root, data, rows, update, filter, button } = await mount('规格明细', accessory);
    await filter('name', '大');
    const remove = button(root, '移除第 1 行').onClick;
    rows()[0].props.onFocusin();
    await update(0, 'name', 'input', '改');
    expect(rows()).toHaveLength(1);
    await update(0, 'name', 'input', '改小');
    rows()[0].props.onFocusout({ currentTarget: { contains: () => false } });
    await settle();
    expect(rows()).toHaveLength(0);
    remove();
    await settle();
    expect(data.specs.map(r => r.name)).toEqual(['改小', '小']);
  });
  it('年份季节、单位基数和属性重复均回到首次问题行，不变更历史单位的精度', async () => {
    const { data, state, variants, details, rows } = await mount('风险评估', accessory);
    data.seasons[1] = { ...data.seasons[0] };
    expect(await variants.value?.validate()).toBe(false);
    expect(state.tab).toBe('年份季节');
    expect(services.warning).toHaveBeenCalledWith('年份季节第 2 行，与第 1 行的年份季节重复');
    data.seasons[1].seasonId = '07';
    data.units[1].unitQty = '0.00000000';
    await settle();
    expect(await variants.value?.validate()).toBe(false);
    expect(state.tab).toBe('辅助单位');
    expect(services.warning).toHaveBeenCalledWith('辅助单位第 2 行，辅助基数须为正数');
    data.units[1].unitQty = '1E-8';
    await settle();
    expect(await variants.value?.validate()).toBe(true);
    expect(data.units[1].unitQty).toBe('1E-8');
    data.attributes[0].name = ' 涂层 ';
    expect(details.value?.validate()).toBe(false);
    await settle();
    expect(state.tab).toBe('扩展属性');
    expect(rows()).toHaveLength(2);
    expect(services.warning).toHaveBeenCalledWith('扩展属性第 2 行，属性名称与第 1 行重复');
  });
  it('撤回辅助单位查看权后清除试算候选，旧按钮无法继续试算', async () => {
    const { root } = await mount('辅助单位', accessory);
    const trial = all(root).find(node => node.props['data-design-button'] === '试算')!.props.onClick;
    allowed.hidden.add((accessory ? 'materialAccessory' : 'materialItem') + '.units');
    await settle();
    expect(all(root).some(node => node.props['data-design-button'] === '试算')).toBe(false);
    await trial();
    expect(services.fabric).not.toHaveBeenCalled();
    expect(services.accessory).not.toHaveBeenCalled();
  });
});
