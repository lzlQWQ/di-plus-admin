import { h, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ItemTech from '../components/item-tech.vue';
import type { Item } from '/@/api/business/product/item/item-model';
import type { TechGroup, TechRow, TechSheet } from '/@/api/business/product/item/item-tech-model';

const mocks = vi.hoisted(() => ({
  view: vi.fn(),
  edit: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
  approve: vi.fn(),
  revoke: vi.fn(),
  confirm: vi.fn(),
  send: vi.fn(),
  warning: vi.fn(),
  countries: vi.fn(),
}));
vi.mock('/@/api/business/product/item/item-tech-api', () => ({
  itemTechApi: { read: mocks.read, save: mocks.save, approve: mocks.approve, revoke: mocks.revoke },
}));
vi.mock('/@/api/business/basic/country/country-api', () => ({ basicCountryApi: { queryOptions: mocks.countries } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: mocks.view, canEditField: mocks.edit }),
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
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: 'reference-values' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'tech-file' }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'tech-photo' }));
vi.mock('/@/components/business/print/print-preview.vue', () => ({ default: 'print-preview' }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: 'item-picker' }));
vi.mock('/@/components/business/design/page-design', async (importOriginal) => {
  const base = await importOriginal<typeof import('/@/components/business/design/page-design')>();
  return { ...base, useDesign: () => ({ busy: { value: false }, designing: { value: false }, callable: () => true, runHook: mocks.send }) };
});
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h, watch } = await import('vue');
  const { useDefaultColumnVisibility } = await import('/@/test-utils/reference-layout');
  return {
    default: defineComponent({
      props: ['dataSource', 'columns', 'rowSelection', 'loading', 'rowKey', 'customRow'],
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
              onCheck: props.rowSelection.onChange,
              checked: props.rowSelection.selectedRowKeys,
              loading: props.loading,
              keys: props.dataSource.map(props.rowKey),
              current: props.dataSource.find((row: TechRow) => props.customRow?.(row)['aria-current'])?.id,
            },
            props.dataSource.map((row: TechRow) =>
              h(
                'row',
                props.columns.map((column: { companyDisplay?: (row: TechRow) => string }) =>
                  column.companyDisplay ? h('reference', column.companyDisplay(row)) : slots.bodyCell?.({ record: row, column })
                )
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
  materials: [{ id: '7', materialId: '8', sourceVersion: 1, snapshot: { name: '棉布' } }],
  colors: [
    { code: 'B', name: '蓝', sortOrder: 1 },
    { code: 'R', name: '红', sortOrder: 2 },
  ],
};
const stylesheet: Record<TechGroup, TechSheet> = {
  consumption: { version: 3, rows: [{ id: '1', materialLineId: '7', styleColor: 'B', quantity: '1.50000000' }] },
  pack: { version: 5, approvedFlag: false, rows: [] },
  wash: { version: 8, rows: [] },
  standard: { version: 0, rows: [] },
  customs: { version: 0, rows: [] },
  paper: { version: 1, approvedFlag: true, rows: [{ id: '200', code: 'ZY01', name: '前片' }] },
  pattern: { version: 1, rows: [{ id: '201', code: 'TY01', name: '前片图样', paperId: '200' }] },
  fee: { version: 9, approvedFlag: false, rows: [{ id: '4', name: '运费', price: '12.3400' }] },
};

function panelFor(root: ReturnType<typeof node>, label: string) {
  return all(root).find((el) => el.type === 'a-button' && content(el).trim() === label)!.props;
}
function selectSources(root: ReturnType<typeof node>, ids: string[]) {
  const dialog = all(root).find((el) => el.type === 'a-modal')!;
  all(dialog)
    .find((el) => el.type === 'grid')!
    .props.onCheck(ids);
}
async function mount(source: Item = item) {
  const root = node('root'),
    panel = ref<InstanceType<typeof ItemTech>>(),
    blocked = ref(false);
  const restore = vi.fn(async () => {});
  const app = renderer.createApp({ render: () => h(ItemTech, { ref: panel, item: source, blocked: blocked.value, captureScroll: () => restore }) });
  for (const name of [
    'a-button',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-date-picker',
    'a-select',
    'a-space',
    'a-alert',
    'a-spin',
    'a-auto-complete',
    'a-checkbox',
    'a-tag',
    'a-modal',
    'a-pagination',
  ])
    app.component(name, container(name));
  app.mount(root);
  await settle();
  const find = (type: string) => all(root).filter((el) => el.type === type);
  async function tab(group: TechGroup) {
    await find('a-tabs')[0].props.onChange(group);
    await settle();
  }
  async function input(label: string, value: string) {
    const el = find('a-input').find((child) => child.props['aria-label'] === label)!;
    expect(el.props.disabled).toBe(false);
    el.props['onUpdate:value'](value);
    await settle();
  }
  return { root, find, panel, tab, input, blocked, app, restore };
}

beforeEach(() => {
  mocks.view.mockReturnValue(true);
  mocks.edit.mockReturnValue(true);
  mocks.read.mockImplementation(async (_id: string, key: TechGroup) => ({ data: stylesheet[key] }));
  let serial = 900;
  mocks.save.mockImplementation(async (_id: string, key: TechGroup, input: TechSheet) => ({
    data: {
      version: input.version + 1,
      approvedFlag: false,
      rows: input.rows.map((row) => ({
        ...stylesheet[key].rows.find((prior) => prior.id === row.id),
        ...row, id: row.id ?? String(++serial),
      })),
    },
  }));
});
describe('款号技术资料交互', () => {
  it('用料行只按可见关联投影面料和辅料，换料立即切换，互不借用同名物料或款号用料行号', async () => {
    const { app, panel, root, find } = await mount({
      ...item,
      materials: [
        ...item.materials!,
        { id: '77', materialId: '88', sourceVersion: 1, snapshot: { accessory: true, name: '棉布' } },
      ],
    });
    expect(content(root)).toContain('面料 #8');
    expect(content(root)).not.toContain('辅料 #88');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    const material = find('a-select')[0];
    material.props.onDropdownVisibleChange(true);
    await settle();
    expect(material.props.options).toMatchObject([
      { value: '7', referenceText: '面料·测试 面料 #8' }, { value: '77', referenceText: '辅料·测试 辅料 #88' },
    ]);
    material.props['onUpdate:value']('77');
    await settle();
    expect(content(root)).toContain('辅料 #88');
    expect(content(root)).not.toContain('面料 #8');
    await click(root, '保存配色分码');
    expect(mocks.save).toHaveBeenCalledWith('123', 'consumption', { version: 3, rows: [{ id: '1', materialLineId: '77' }] }, {});
    app.unmount();
  });
  it('无权查看关联用料时不展示来源字段', async () => {
    mocks.view.mockImplementation((resource, field) => resource !== 'productItemTechConsumption' || field !== 'materialLineId');
    const { app, find } = await mount();
    expect(find('reference')).toHaveLength(0);
    app.unmount();
  });
  it('按组成拆分标准包装，只补缺失子款，不继承主款价格或覆盖已配发件数', async () => {
    const { app, tab, find, root } = await mount({
      ...item,
      parts: [
        { id: '2001', childItemId: '501', childCode: 'A', childName: '上衣', quantity: 1, sortOrder: 1, primaryFlag: true },
        { id: '2002', childItemId: '502', childCode: 'B', childName: '袜子', quantity: 2, sortOrder: 2, primaryFlag: false },
      ],
    });
    const pack = { schemeName: '春季', name: '套装', styleColor: 'B' };
    mocks.read.mockResolvedValueOnce({
      data: {
        version: 4,
        rows: [
          { ...pack, id: '41', issueQty: '13', price: '120' },
          { ...pack, id: '42', packPartId: '2001', issueQty: '8' },
        ],
      },
    });
    await tab('standard');
    expect(content(root)).toContain('包装子款 #501');
    expect(content(root)).not.toContain('包装子款 #2001');
    expect(find('print-preview')[0].props).toMatchObject({ module: 'productItem', ids: [item.id], disabled: false, subset: expect.any(Function) });
    find('grid')[0].props.onCheck(['41']);
    await settle();
    await click(root, '按套装拆分');
    expect(content(root)).toContain('已拆分');
    expect(content(find('a-modal')[0])).toContain('包装子款 #502');
    expect(panelFor(root, '拆分所选（0）').disabled).toBe(true);
    selectSources(root, ['2002']);
    await settle();
    await click(root, '拆分所选（1）');
    expect(find('row')).toHaveLength(3);
    expect(find('print-preview')[0].props.disabled).toBe(true);
    await click(root, '保存标准包装');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      'standard',
      { version: 4, rows: [{ id: '41' }, { id: '42' }, { ...pack, packPartId: '2002', issueQty: '26' }] },
      {}
    );
    app.unmount();
  });
  it('统一分类仅用于新纸样，旧分类和已填图片不被覆盖', async () => {
    const { app, tab, find, root, input } = await mount();
    mocks.read.mockResolvedValueOnce({
      data: { version: 2, approvedFlag: false, rows: [{ id: '5', schemeName: '原分类', name: '左袖', code: '001', picture: '40' }] },
    });
    await tab('paper');
    await input('新纸样统一分类', '冬季');
    const [files, images] = find('tech-file');
    files.props.onUploaded({ id: '20', fileName: '001.pdf' });
    images.props.onUploaded({ id: '21', fileName: '001.jpg' });
    files.props.onUploaded({ id: '22', fileName: '002.pdf' });
    await settle();
    await click(root, '保存纸样');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      'paper',
      {
        version: 2,
        rows: [
          { id: '5', paperFile: '20' },
          { code: '002', name: '002', schemeName: '冬季', paperFile: '22' },
        ],
      },
      {}
    );
    app.unmount();
  });
  it('按所选图样的编号匹配本款已审纸样，只修改未关联行', async () => {
    const { app, tab, find, root } = await mount();
    mocks.read.mockResolvedValueOnce({
      data: {
        version: 3,
        rows: [
          { id: '301', code: 'ZY01', name: '前片' },
          { id: '302', code: 'TY02', name: '后片', paperId: '200' },
        ],
      },
    });
    await tab('pattern');
    find('grid')[0].props.onCheck(['301', '302']);
    await settle();
    await click(root, '匹配同号纸样');
    await click(root, '保存图样');
    expect(mocks.save).toHaveBeenCalledWith('123', 'pattern', { version: 3, rows: [{ id: '301', paperId: '200' }, { id: '302' }] }, {});
    app.unmount();
  });
  it('纸样多文件按编号合并原件和图片，重复文件不会覆盖', async () => {
    const { app, tab, find, root, input } = await mount();
    mocks.read.mockResolvedValueOnce({ data: { version: 2, approvedFlag: false, rows: [] } });
    await tab('paper');
    const [files, images] = find('tech-file');
    files.props.onUploaded({ id: '11', fileName: 'ZY01.pdf' });
    await settle();
    images.props.onUploaded({ id: '12', fileName: 'ZY01.jpg' });
    files.props.onUploaded({ id: '13', fileName: 'ZY01.dxf' });
    await settle();
    expect(find('row')).toHaveLength(1);
    await input('纸样分类 *', '春季');
    await click(root, '保存纸样');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      'paper',
      {
        version: 2,
        rows: [{ code: 'ZY01', name: 'ZY01', schemeName: '春季', paperFile: '11', picture: '12' }],
      },
      {}
    );
    app.unmount();
  });
  it('图样只带入本款已审纸样的编号和名称', async () => {
    const { app, tab, find } = await mount();
    await tab('pattern');
    const select = find('a-select').find((field) => field.props['aria-label'] === '关联纸样');
    expect(select?.props.options).toEqual([{ value: '200', label: 'ZY01 · 前片' }]);
    expect(select?.props.value).toBe('200');
    app.unmount();
  });
  it('移除已保存的行先确认，只在本组保存后提交空明细', async () => {
    const { app, tab, root, find } = await mount();
    await tab('fee');
    find('grid')[0].props.onCheck(['4']);
    await settle();
    await click(root, '移除所选');
    expect(mocks.save).not.toHaveBeenCalled();
    expect(find('row')).toHaveLength(0);
    await click(root, '保存其他费用');
    expect(mocks.save).toHaveBeenCalledWith('123', 'fee', { version: 9, rows: [] }, {});
    app.unmount();
  });
  it('未授权审核状态时不推断未审，也不允许编辑或送审', async () => {
    const { app, tab, root, find } = await mount();
    mocks.read.mockResolvedValueOnce({ data: { ...stylesheet.fee, approvedFlag: null } });
    await tab('fee');
    expect(find('a-tag')).toHaveLength(0);
    expect(find('a-input')).toHaveLength(0);
    expect(content(root)).not.toContain('保存其他费用');
    expect(find('a-button').some((el) => content(el).trim() === '审核')).toBe(false);
    app.unmount();
  });
  it('跨款带入仅追加到草稿，不提交来源主键和预览链接', async () => {
    const { app, tab, root, find } = await mount();
    await tab('pack');
    await click(root, '从其他款号带入');
    mocks.read.mockResolvedValueOnce({
      data: {
        version: 10,
        approvedFlag: true,
        rows: [
          { id: '99', name: '测试纸箱', picture: '11', pictureFile: { fileUrl: 'preview' } },
          { id: '100', name: '防尘袋' },
        ],
      },
    });
    find('item-picker')[0].props.onPick('22', 'KH02', '风衣');
    await settle();
    expect(find('reference-values')[0].props).toMatchObject({ source: 'productItem', id: '22', enabled: true });
    expect(panelFor(root, '带入所选（0）').disabled).toBe(true);
    selectSources(root, ['99']);
    await settle();
    await click(root, '带入所选（1）');
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.read).toHaveBeenLastCalledWith('22', 'pack', {});
    await click(root, '保存包装');
    expect(mocks.save).toHaveBeenCalledWith('123', 'pack', { version: 5, rows: [{ name: '测试纸箱', picture: '11' }] }, {});
    app.unmount();
  });
  it('当前已有 199 行时，可从两条来源中选一条补至 200 行', async () => {
    const { app, tab, root, find } = await mount();
    const rows = Array.from({ length: 199 }, (_, i) => ({ id: String(i + 1), name: '包装' + i }));
    mocks.read.mockResolvedValueOnce({ data: { version: 4, approvedFlag: false, rows } });
    await tab('pack');
    await click(root, '从其他款号带入');
    mocks.read.mockResolvedValueOnce({
      data: {
        rows: [
          { id: '200', name: '纸箱' },
          { id: '201', name: '防尘袋' },
        ],
      },
    });
    find('item-picker')[0].props.onPick('22', 'KH02', '风衣');
    await settle();
    selectSources(root, ['200', '201']);
    await settle();
    expect(panelFor(root, '带入所选（2）').disabled).toBe(true);
    expect(content(root)).toContain('请减少 1 项新增明细');
    selectSources(root, ['201']);
    await settle();
    await click(root, '带入所选（1）');
    expect(find('row')).toHaveLength(200);
    await click(root, '保存包装');
    expect(mocks.save).toHaveBeenCalledWith('123', 'pack', { version: 4, rows: [...rows.map(({ id }) => ({ id })), { name: '防尘袋' }] }, {});
    app.unmount();
  });
  it('跨款切换时废弃上一请求，误选本款清空旧来源和勾选，取消后草稿不变', async () => {
    const { app, tab, root, find, panel } = await mount();
    await tab('pack');
    await click(root, '从其他款号带入');
    const pick = find('item-picker')[0].props.onPick;
    let finish!: (value: unknown) => void;
    mocks.read.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    pick('22', 'KH02', '风衣');
    await settle();
    expect(find('grid')[0].props.loading).toBe(true);
    mocks.read.mockResolvedValueOnce({ data: { rows: [{ id: '91', name: '新款纸箱' }] } });
    pick('23', 'KH03', '短袖');
    await settle();
    finish({ data: { rows: [{ id: '90', name: '过期纸箱' }] } });
    await settle();
    expect(content(root)).toContain('新款纸箱');
    expect(content(root)).not.toContain('过期纸箱');
    selectSources(root, ['91']);
    await settle();
    expect(panelFor(root, '带入所选（1）').disabled).toBe(false);
    pick('123', '本款', '新款');
    await settle();
    expect(find('item-picker')[0].props.value).toBeUndefined();
    expect(content(root)).not.toContain('新款纸箱');
    expect(panelFor(root, '带入所选（0）').disabled).toBe(true);
    await click(root, '取消');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
    app.unmount();
  });
  it('主档锁定后关闭来源选择框并丢弃未返回的明细', async () => {
    const { app, tab, root, find, panel, blocked } = await mount();
    await tab('pack');
    await click(root, '从其他款号带入');
    let finish!: (value: unknown) => void;
    mocks.read.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    find('item-picker')[0].props.onPick('22', 'KH02', '风衣');
    await settle();
    blocked.value = true;
    await settle();
    expect(find('a-modal')).toHaveLength(0);
    finish({ data: { rows: [{ id: '90', name: '过期纸箱' }] } });
    blocked.value = false;
    await settle();
    await click(root, '从其他款号带入');
    expect(content(root)).not.toContain('过期纸箱');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('标准包装跳过原款子包装和本款已有主包装，只保存所选新组合', async () => {
    const { app, tab, root, find } = await mount();
    const base = { schemeName: '春季', name: '套装', styleColor: 'B' };
    mocks.read.mockResolvedValueOnce({ data: { version: 4, rows: [{ id: '21', ...base }] } });
    await tab('standard');
    await click(root, '从其他款号带入');
    mocks.read.mockResolvedValueOnce({
      data: {
        rows: [
          { id: '1', ...base },
          { id: '2', ...base, packPartId: '5' },
          { id: '3', ...base, styleColor: 'R' },
        ],
      },
    });
    find('item-picker')[0].props.onPick('22', 'KH02', '风衣');
    await settle();
    expect(content(root)).toContain('本款已有相同组合');
    expect(content(root)).toContain('来源子包装须重新拆分');
    selectSources(root, ['1', '2', '3']);
    await settle();
    await click(root, '带入所选（1）');
    await click(root, '保存标准包装');
    expect(mocks.save).toHaveBeenCalledWith('123', 'standard', { version: 4, rows: [{ id: '21' }, { ...base, styleColor: 'R' }] }, {});
    app.unmount();
  });
  it('包装子款字段不可见时禁止把子包装当成主包装跨款带入', async () => {
    mocks.view.mockImplementation((_: string, field: string) => field !== 'packPartId');
    const { app, tab, root } = await mount();
    await tab('standard');
    expect(content(root)).not.toContain('从其他款号带入');
    app.unmount();
  });
  it('洗唛同号多图示遵循来源顺序，只预览和提交有权新增的字段', async () => {
    mocks.edit.mockImplementation((_: string, field: string) => field !== 'remark');
    const { app, tab, root, find } = await mount();
    await tab('wash');
    await click(root, '从其他款号带入');
    const base = { code: '001', name: '织唛' };
    mocks.read.mockResolvedValueOnce({
      data: {
        rows: [
          { id: '9', ...base, washSymbol: '冷水洗', remark: '无权带入的备注' },
          { id: '5', ...base, washSymbol: '不可烘干' },
        ],
      },
    });
    find('item-picker')[0].props.onPick('22', 'KH02', '风衣');
    await settle();
    expect(content(root)).not.toContain('无权带入的备注');
    selectSources(root, ['5', '9']);
    await settle();
    await click(root, '带入所选（2）');
    await click(root, '保存洗唛');
    expect(mocks.save).toHaveBeenCalledWith(
      '123',
      'wash',
      {
        version: 8,
        rows: [
          { ...base, washSymbol: '冷水洗' },
          { ...base, washSymbol: '不可烘干' },
        ],
      },
      {}
    );
    app.unmount();
  });
  it('独立费用审核锁定并按最新版本撤审', async () => {
    const { app, tab, root, find } = await mount();
    await tab('fee');
    mocks.approve.mockResolvedValueOnce({ data: { ...stylesheet.fee, version: 10, approvedFlag: true } });
    await click(root, '审核');
    expect(mocks.approve).toHaveBeenCalledWith('123', 'fee', 9, {});
    expect(find('a-input')).toHaveLength(0);
    expect(content(root)).not.toContain('保存其他费用');
    mocks.revoke.mockResolvedValueOnce({ data: { ...stylesheet.fee, version: 11, approvedFlag: false } });
    await click(root, '撤审');
    expect(mocks.revoke).toHaveBeenCalledWith('123', 'fee', 10, {});
    expect(find('a-input')).toHaveLength(3);
    app.unmount();
  });
  it('洗唛从授权地区查询选择名称快照，手填历史文字不产生地区 ID', async () => {
    const { app, tab, root, find, input } = await mount();
    await tab('wash');
    await click(root, '添加');
    await input('洗唛名称 *', '织标');
    mocks.countries.mockResolvedValueOnce({
      data: [
        { value: '2', label: '中国' },
        { value: '3', label: '中国' },
        { value: '4', label: '4' },
        { value: '5', label: '法国' },
      ],
    });
    const field = find('a-auto-complete')[0];
    const countryInput = all(field).find((item) => item.type === 'a-input')!;
    expect(field.props.placeholder).toBeUndefined();
    expect(countryInput.props.placeholder).toBe('选择或填写地区');
    expect(countryInput.props['allow-clear']).toBeDefined();
    await field.props.onFocus();
    field.props.onDropdownVisibleChange(true);
    await settle();
    expect(field.props.options).toEqual([{ value: '中国' }, { value: '法国', referenceText: '国家地区·测试 国家地区 #5' }]);
    field.props['onUpdate:value']('华北');
    await settle();
    await click(root, '保存洗唛');
    expect(mocks.save).toHaveBeenCalledWith('123', 'wash', { version: 8, rows: [{ name: '织标', country: '华北' }] }, {});
    app.unmount();
  });
  it('调序保留原明细身份，发送时仅传选中的已保存明细', async () => {
    const { app, tab, root, find, panel } = await mount();
    mocks.read.mockResolvedValueOnce({
      data: {
        version: 11,
        approvedFlag: false,
        rows: [
          { id: '11', name: '纸箱' },
          { id: '22', name: '袋' },
        ],
      },
    });
    await tab('pack');
    find('grid')[0].props.onCheck(['11', '22']);
    await settle();
    await click(root, '发送所选');
    expect(mocks.send).toHaveBeenCalledWith('明细·techPack', ['123'], { section: 'techPack', ids: ['11', '22'] });
    find('grid')[0].props.onCheck(['22']);
    await settle();
    await click(root, '上移');
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    await click(root, '保存包装');
    expect(mocks.save).toHaveBeenCalledWith('123', 'pack', { version: 11, rows: [{ id: '22' }, { id: '11' }] }, {});
    app.unmount();
  });
  it('按授权页签独立加载，切页可留下草稿或放弃，刷新不产生尾零改动', async () => {
    const { app, tab, panel, input, find } = await mount();
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    await tab('fee');
    expect(find('a-input').some((el) => el.props.value === '12.34')).toBe(true);
    await input('金额 *', '20');
    mocks.confirm.mockResolvedValueOnce('stay');
    await tab('pack');
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    mocks.confirm.mockResolvedValueOnce('discard');
    await tab('pack');
    expect(mocks.read).toHaveBeenLastCalledWith('123', 'pack', {});
    expect(mocks.save).not.toHaveBeenCalled();
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('保留旧行只传主键，按款色批量补齐，禁止使用未保存明细投递', async () => {
    const { app, root, find, panel } = await mount({
      ...item, colors: item.colors!.map((row) => row.code === 'R' ? { ...row, id: '21', colorId: '302' } : { ...row, id: '20' }),
    });
    expect(content(root)).not.toContain('颜色 #');
    await click(root, '添加');
    const fields = find('a-select');
    fields[5].props['onUpdate:value']('7');
    await settle();
    await click(root, '展开款色');
    expect(content(find('a-modal')[0])).toContain('颜色 #302');
    expect(content(find('a-modal')[0])).not.toContain('颜色 #20');
    expect(panelFor(root, '带入所选（0）').disabled).toBe(true);
    selectSources(root, ['R']);
    await settle();
    await click(root, '带入所选（1）');
    expect(find('row')).toHaveLength(2);
    await click(root, '发送所选');
    expect(mocks.send).not.toHaveBeenCalled();
    await click(root, '保存配色分码');
    expect(mocks.save).toHaveBeenCalledWith('123', 'consumption', { version: 3, rows: [{ id: '1' }, { materialLineId: '7', styleColor: 'R' }] }, {});
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('保存后按主键保留费用勾选，回填服务端数值和版本，主档刷新也不清空独立草稿', async () => {
    const source = reactive({ ...item });
    const { app, root, tab, panel, input, find, restore } = await mount(source);
    await tab('fee');
    find('grid')[0].props.onCheck(['4']);
    await input('金额 *', '25');
    source.version++;
    await settle();
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    mocks.save.mockResolvedValueOnce({
      data: { version: 14, approvedFlag: false, rows: [{ id: '4', name: '运费', price: '25.6000' }] },
    });
    await click(root, '保存其他费用');
    expect(restore).toHaveBeenCalledOnce();
    expect(find('grid')[0].props.checked).toEqual(['4']);
    expect(find('a-input').some((field) => field.props.value === '25.6')).toBe(true);
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(panelFor(root, '保存其他费用').disabled).toBe(true);
    await input('金额 *', '30');
    await click(root, '保存其他费用');
    expect(mocks.save).toHaveBeenLastCalledWith('123', 'fee', { version: 14, rows: [{ id: '4', price: '30' }] }, {});
    expect(find('grid')[0].props.checked).toEqual(['4']);
    app.unmount();
  });
  it('新包装回包调序时按唯一内容恢复勾选和当前行，同值重复行不猜测行号', async () => {
    const { app, root, tab, find, input } = await mount();
    await tab('pack');
    await click(root, '添加');
    await input('包装名称 *', '纸箱');
    for (const name of ['内袋', '纸箱']) {
      await click(root, '添加');
      const fields = find('a-input').filter((el) => el.props['aria-label'] === '包装名称 *');
      fields[fields.length - 1].props['onUpdate:value'](name);
      await settle();
    }
    const grid = find('grid')[0].props;
    grid.onCheck([grid.keys[0], grid.keys[1]]);
    await settle();
    mocks.save.mockResolvedValueOnce({
      data: { version: 8, approvedFlag: false, rows: [
        { id: '101', name: '内袋' }, { id: '102', name: '纸箱' }, { id: '103', name: '纸箱' },
      ] },
    });
    await click(root, '保存包装');
    expect(find('grid')[0].props.checked).toEqual(['101']);
    expect(find('grid')[0].props.current).toBeUndefined();
    await click(root, '发送所选');
    expect(mocks.send).toHaveBeenCalledWith('明细·techPack', ['123'], { section: 'techPack', ids: ['101'] });
    app.unmount();
  });
  it('保存已生效但未返回主键时保留当前页并阻止重复请求，重新读到完整分组后才可继续', async () => {
    const { app, root, tab, find, input, panel } = await mount();
    await tab('pack');
    await click(root, '添加');
    await input('包装名称 *', '吊牌');
    mocks.save.mockResolvedValueOnce({ data: { version: 6, approvedFlag: false, rows: [{ name: '吊牌' }] } });
    await click(root, '保存包装');
    expect(find('a-alert')[0].props.message).toContain('包装已保存');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    expect(panelFor(root, '保存包装').disabled).toBe(true);
    await panelFor(root, '保存包装').onClick();
    expect(mocks.save).toHaveBeenCalledOnce();
    await click(root, '刷新');
    expect(find('a-alert')[0].props.message).toContain('已保存');
    expect(panelFor(root, '保存包装').disabled).toBe(true);
    mocks.read.mockResolvedValueOnce({ data: { version: 7, approvedFlag: false, rows: [{ id: '511', name: '吊牌' }] } });
    await click(root, '刷新');
    await input('包装名称 *', '新吊牌');
    await click(root, '保存包装');
    expect(mocks.save).toHaveBeenLastCalledWith('123', 'pack', { version: 7, rows: [{ id: '511', name: '新吊牌' }] }, {});
    app.unmount();
  });
  it('保存冲突后保留草稿并阻止重复提交，刷新放弃后恢复', async () => {
    const { app, root, tab, panel, input, find } = await mount();
    await tab('fee');
    await input('金额 *', '21');
    mocks.save.mockRejectedValueOnce({ code: 30004 });
    await click(root, '保存其他费用');
    expect(mocks.save).toHaveBeenCalledWith('123', 'fee', { version: 9, rows: [{ id: '4', price: '21' }] }, {});
    expect(panel.value?.hasUnsavedChanges()).toBe(true);
    expect(find('a-button').find((el) => content(el).trim() === '保存其他费用')?.props.disabled).toBe(true);
    mocks.confirm.mockResolvedValueOnce('discard');
    await click(root, '刷新');
    expect(panel.value?.hasUnsavedChanges()).toBe(false);
    app.unmount();
  });
  it('包装只提图片主键，上传期间和未保存主表阻止提交', async () => {
    const { app, root, tab, panel, input, find, blocked } = await mount();
    await tab('pack');
    blocked.value = true;
    await settle();
    expect(find('a-button').find((el) => content(el).trim() === '添加')?.props.disabled).toBe(true);
    blocked.value = false;
    await settle();
    await click(root, '添加');
    await input('包装名称 *', '吊牌');
    const photo = find('tech-photo')[0];
    photo.props.onPending(true);
    await settle();
    expect(await panel.value?.requestClose()).toBe(false);
    photo.props.onChange({ id: '123456', fileUrl: 'preview' });
    photo.props.onPending(false);
    await settle();
    mocks.confirm.mockResolvedValueOnce('save');
    await tab('wash');
    expect(mocks.save).toHaveBeenCalledWith('123', 'pack', { version: 5, rows: [{ name: '吊牌', picture: '123456' }] }, {});
    expect(mocks.read).toHaveBeenLastCalledWith('123', 'wash', {});
    app.unmount();
  });
});
