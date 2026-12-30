/*
 * 物料超数控制页面与核心校验契约单元测试
 *
 * @author lzl
 * @since 2026-12-24
 */
import { defineComponent, h } from 'vue';
import { CompanyTools, TableOperator } from '/@/test-utils/reference-layout';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import {
  MATERIAL_OVERAGE_BILL_TYPE_ENUM,
  MATERIAL_OVERAGE_CONTROL_TYPE_ENUM,
  MATERIAL_OVERAGE_MATE_TYPE_ENUM,
} from '/@/constants/business/material/overage-control/overage-control-const';
import {
  OVERAGE_NONE_ID,
  buildOverageBatchSavePayload,
  canSwitchControlType,
  getAllowedDataTypeOptions,
  toOverageDraftRow,
  validateOverageDraftRows,
  type MaterialOverageControlVO,
} from '/@/api/business/material/overage-control/overage-control-model';

const { permState, controlApiMock, modalConfirmMock, messageMock } = vi.hoisted(() => ({
  permState: {
    permissions: new Set<string>([
      'material:control:query',
      'material:control:create',
      'material:control:update',
      'material:control:delete',
      'material:control:audit',
      'material:control:unaudit',
      'material:control:import',
      'material:control:export',
      'material:control:logQuery',
      'partner:supplier:query',
      'material:item:query',
      'material:accessory:query',
      'material:category:query',
    ]),
    hiddenFields: new Set<string>(),
    readonlyFields: new Set<string>(),
  },
  controlApiMock: {
    categories: vi.fn(),
    querySupplierPage: vi.fn(),
    queryPage: vi.fn(),
    saveBatch: vi.fn(),
    remove: vi.fn(),
    audit: vi.fn(),
    unaudit: vi.fn(),
    exportExcel: vi.fn(),
    queryLogs: vi.fn(),
    downloadImportTemplate: vi.fn(),
    importExcel: vi.fn(),
    importRows: vi.fn(),
  },
  modalConfirmMock: vi.fn(),
  messageMock: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('/@/lib/axios', () => ({
  getRequest: async (path: string, params: { ids: string }) => ({
    data: path.endsWith('/extensions')
      ? { fields: [], appearance: { formHidden: [], hidden: [] } }
      : { rows: params.ids.split(',').map((id) => ({ id, version: id === '401' ? 2 : id === '402' ? 3 : 1, editable: true })) },
  }),
}));
vi.mock('../../../../../store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    administratorFlag: false,
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) =>
      !permState.hiddenFields.has(`${resource}.${field}`) && !permState.readonlyFields.has(`${resource}.${field}`),
  }),
}));

vi.mock('ant-design-vue', () => ({
  message: messageMock,
  Modal: { confirm: (...args: unknown[]) => modalConfirmMock(...args) },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));

vi.mock('@ant-design/icons-vue', () => ({
  CheckCircleOutlined: 'icon-check',
  DeleteOutlined: 'icon-delete',
  ExportOutlined: 'icon-export',
  HistoryOutlined: 'icon-history',
  ImportOutlined: 'icon-import',
  PlusOutlined: 'icon-plus',
  PlusSquareOutlined: 'icon-plus-square',
  ReloadOutlined: 'icon-reload',
  RollbackOutlined: 'icon-rollback',
  SaveOutlined: 'icon-save',
  SearchOutlined: 'icon-search',
}));

vi.mock('../../../../../api/business/material/overage-control/overage-control-api', () => ({
  materialOverageControlApi: controlApiMock,
  materialOverageControlImportApi: {
    downloadTemplate: vi.fn(),
    importExcel: vi.fn(),
    importRows: vi.fn(),
  },
}));

vi.mock('../../../../../components/framework/record-panel/changes', () => ({
  confirmChanges: vi.fn().mockResolvedValue('discard'),
}));
vi.mock('/@/components/framework/record-panel/scroll', () => ({ captureScroll: () => async () => {} }));

vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: CompanyTools }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/business/design/matrix-settings.vue', () => ({ default: container('matrix-settings') }));

vi.mock('../../../../../components/framework/enum-tag/index.vue', () => ({
  default: defineComponent({
    name: 'EnumTagStub',
    props: ['enumName', 'value'],
    setup: (props) => () => h('enum-tag', { value: props.value }),
  }),
}));

vi.mock('../../../../../components/support/excel-import/ExcelImport.vue', () => ({
  default: defineComponent({
    name: 'ExcelImportStub',
    setup: (_, { expose }) => {
      expose({ open: vi.fn() });
      return () => h('excel-import');
    },
  }),
}));

vi.mock('../../../../../components/support/data-change-log/index.vue', () => ({
  default: defineComponent({ name: 'DataChangeLogStub', setup: () => () => h('data-change-log') }),
}));

vi.mock('../../../../../components/framework/record-panel/index.vue', () => ({
  default: defineComponent({ name: 'RecordPanelStub', props: ['open'], setup: (p, { slots }) => () => (p.open ? h('record-panel', {}, slots.default?.()) : null) }),
}));

vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryPage: vi.fn() },
  materialAccessoryApi: { queryPage: vi.fn() },
}));

vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: { queryList: controlApiMock.categories } }));
const references = vi.hoisted(() => ({ enabled: false }));
vi.mock('/@/components/business/design/reference-fields', async () => {
  const { computed } = await import('vue');
  return {
    useReferenceFields: <Row,>(options: {
      source: string | (() => string);
      slot: string;
      rows: () => readonly Row[];
      id: (row: Row) => string | undefined;
      enabled: () => boolean;
    }) => ({
      columns: computed(() => {
        if (!references.enabled || !options.enabled()) return [];
        const source = typeof options.source === 'string' ? options.source : options.source();
        const ids = new Set(options.rows().map(options.id));
        const key = 'ref_' + options.slot;
        return [{ key, dataIndex: key, title: '当前档案', reference: true, companyDisplay(row: Row) {
          const id = options.id(row);
          return id && ids.has(id) ? source + '@' + id : '—';
        } }];
      }),
    }),
  };
});

vi.mock('../../../../../components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTableStub',
    props: ['columns', 'dataSource', 'rowSelection'],
    setup(props, { slots }) {
      return () =>
        h(
          'record-table',
          { columns: (props.columns || []).map((c: any) => c.dataIndex), selection: props.rowSelection, rows: props.dataSource },
          (props.dataSource || []).map((record: any, idx: number) =>
            h(
              'table-row',
              { key: record.rowKey || record.id || idx },
              (props.columns || []).map((column: any) =>
                h(
                  'table-cell',
                  { 'data-col': column.dataIndex, query: column.headerQuery },
                  column.companyDisplay ? column.companyDisplay(record) :
                    slots.bodyCell ? slots.bodyCell({ column, record, index: idx }) : String(record[column.dataIndex] ?? '')
                )
              )
            )
          )
        );
    },
  }),
}));

import OverageControlList from '../list.vue';
import MaterialPicker from '../components/material-picker-modal.vue';
import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.component('a-modal', defineComponent({
    props: ['open'],
    setup: (props, { slots }) => () => props.open ? h('modal', {}, [...slots.default!(), ...slots.footer!()]) : null,
  }));
  for (const name of ['a-card', 'a-form', 'a-row', 'a-form-item', 'a-space', 'a-tag', 'a-empty', 'a-result', 'a-alert', 'a-pagination', 'a-spin', 'a-input-search']) {
    app.component(name, container(name));
  }
  app.component('a-tree', defineComponent({
    props: ['treeData'],
    setup: (props, { slots }) => () =>
      h('tree', {}, props.treeData.flatMap((dataRef: object) => slots.title?.({ dataRef }) ?? [])),
  }));
  app.component(
    'a-button',
    defineComponent({
      inheritAttrs: false,
      props: ['disabled', 'loading'],
      setup(props, { attrs, slots }) {
        return () => h('button', { ...attrs, disabled: props.disabled }, slots.default?.());
      },
    })
  );
  app.component(
    'a-radio-group',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled'],
      emits: ['change'],
      setup(props, { emit, slots }) {
        return () =>
          h(
            'radio-group',
            { value: props.value, onPick: (val: unknown) => emit('change', { target: { value: val } }) },
            slots.default?.()
          );
      },
    })
  );
  app.component(
    'a-radio-button',
    defineComponent({
      inheritAttrs: false,
      props: ['value'],
      setup(props, { slots }) {
        return () => h('radio-button', { value: props.value }, slots.default?.());
      },
    })
  );
  app.component(
    'a-input',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () => h('input', { value: props.value, disabled: props.disabled, onInput: (v: string) => emit('update:value', v) });
      },
    })
  );
  app.component(
    'a-input-number',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled', 'stringMode'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () =>
          h('input-number', {
            value: props.value,
            disabled: props.disabled,
            stringMode: props.stringMode,
            onUpdate: (v: string | number | null) => emit('update:value', v),
          });
      },
    })
  );
  app.component(
    'a-select',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled'],
      emits: ['update:value', 'change'],
      setup(props, { emit, slots }) {
        return () =>
          h(
            'select-box',
            {
              value: props.value,
              disabled: props.disabled,
              onSelect: (v: unknown) => {
                emit('update:value', v);
                emit('change', v);
              },
            },
            slots.default?.()
          );
      },
    })
  );
  app.component(
    'a-select-option',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled'],
      setup(props, { slots }) {
        return () => h('select-option', { value: props.value, disabled: props.disabled }, slots.default?.());
      },
    })
  );
}

describe('物料超数控制单据类别过滤、控制方式互斥与区间校验', () => {
  it('12 种单据类别：供应商模式禁用出库/领料 6 项，面辅料品类严格匹配，全物料兜底不限品类', () => {
    const supplierAll = getAllowedDataTypeOptions(MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value, null);
    expect(supplierAll.filter((o) => !o.disabled).map((o) => o.value)).toEqual([1, 2, 3, 4, 11, 12]);
    expect(supplierAll.filter((o) => o.disabled).map((o) => o.value)).toEqual([5, 6, 7, 8, 9, 10]);

    const supplierFabric = getAllowedDataTypeOptions(MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value, 0);
    expect(supplierFabric.filter((o) => !o.disabled).map((o) => o.value)).toEqual([1, 3, 11]);

    const materialAccessory = getAllowedDataTypeOptions(MATERIAL_OVERAGE_BILL_TYPE_ENUM.MATERIAL.value, 1);
    expect(materialAccessory.filter((o) => !o.disabled).map((o) => o.value)).toEqual([2, 4, 6, 8, 10, 12]);
  });

  it('控制方式切换满足 D01 特殊清空权限规则（含 0 有效非空值拦截）', () => {
    // 原 overRate = '0'（属有效非空值），切至物料数量需清空 overRate，缺少 overRate 改权应拒绝
    const r1 = canSwitchControlType(
      { controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value, overRate: '0', overQty: null },
      MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value,
      (f) => f !== 'overRate'
    );
    expect(r1.allowed).toBe(false);
    expect(r1.reason).toContain('超数率');

    // 原 overQty = '5.2500'，切至比例需清空 overQty，缺少 overQty 改权应拒绝
    const r2 = canSwitchControlType(
      { controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value, overRate: null, overQty: '5.2500' },
      MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value,
      (f) => f !== 'overQty'
    );
    expect(r2.allowed).toBe(false);
    expect(r2.reason).toContain('超数值');

    // 原 overQty 为空时，即使缺少 overQty 改权也允许切至比例
    const r3 = canSwitchControlType(
      { controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value, overRate: null, overQty: null },
      MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value,
      (f) => f !== 'overQty'
    );
    expect(r3.allowed).toBe(true);
  });

  it('左开右闭区间 (minQty, maxQty] 与 overLimit > 0 校验（真实字符串样本）', () => {
    const baseRow = toOverageDraftRow(
      {
        id: '101',
        version: 1,
        billType: 2,
        providerId: '0',
        mateType: 1,
        materialId: '0',
        categoryId: '0',
        dataType: 1,
        superNumberType: 1,
        minQty: '0.0000',
        maxQty: '100.0000',
        controlType: 2,
        overRate: '3.5000',
        overLimit: null,
        checkState: 0,
      },
      2,
      1,
      '0'
    );
    const adjacentRow = { ...baseRow, rowKey: '102', id: '102', minQty: '100.0000', maxQty: '200.0000' };
    // 首尾相接允许
    expect(validateOverageDraftRows([baseRow, adjacentRow])).toBeNull();

    // 重叠区间拦截
    const overlapRow = { ...baseRow, rowKey: '103', id: '103', minQty: '99.9999', maxQty: '200.0000' };
    expect(validateOverageDraftRows([baseRow, overlapRow])).toContain('重叠');

    // overLimit = '0' 拦截（仅允许留空或 > 0）
    const zeroLimitRow = { ...baseRow, overLimit: '0' };
    expect(validateOverageDraftRows([zeroLimitRow])).toContain('超数上限');
  });

  it('批量保存仅增改、跳过已审核行、保护受限物料行（materialReadonly=true）且保留字符串 0 值', () => {
    const restrictedVo: MaterialOverageControlVO = {
      id: '201',
      version: 4,
      billType: 1,
      providerId: '9001',
      mateType: 1,
      materialId: '5555',
      materialReadonly: true,
      categoryId: '0',
      dataType: 1,
      superNumberType: 1,
      minQty: '10.0000',
      maxQty: '50.0000',
      controlType: 2,
      overRate: '5.0000',
      overQty: null,
      overLimit: '12.5000',
      remark: '旧备注',
      checkState: 0,
    };
    const approvedVo: MaterialOverageControlVO = {
      ...restrictedVo,
      id: '202',
      version: 2,
      materialReadonly: false,
      checkState: 1,
    };

    const draft1 = toOverageDraftRow(restrictedVo, 1, 1, '9001');
    draft1.materialId = '9999'; // 尝试篡改受限物料 ID 应被忽略
    draft1.overRate = '0'; // 有效字符串 0
    draft1.overLimit = null; // 显式清空上限

    const draft2 = toOverageDraftRow(approvedVo, 1, 1, '9001');
    draft2.remark = '尝试改已审核行应被跳过';

    const result = buildOverageBatchSavePayload({
      billType: 1,
      mateType: 1,
      providerId: '9001',
      draftRows: [draft1, draft2],
      originalRows: [restrictedVo, approvedVo],
      canEdit: () => true,
    });

    expect(result.hasChanges).toBe(true);
    expect(result.payload.rows).toEqual([
      { id: '201', version: 4, overRate: '0', overLimit: null },
    ]);
    expect(JSON.stringify(result.payload)).not.toContain('9999');
    expect(JSON.stringify(result.payload)).not.toContain('202');
  });

  it('仅动态字段变化时保留原行版本、新增行与审核行独立处理', () => {
    const defaults = { version: 2, billType: 1, providerId: '9001', mateType: 1 };
    const originalRows = [{ ...defaults, id: '1', checkState: 0 }, { ...defaults, id: '2', checkState: 1 }];
    const draftRows = originalRows.map((row) => toOverageDraftRow(row, 1, 1, '9001'));
    const result = buildOverageBatchSavePayload({
      ...defaults,
      draftRows: [...draftRows, { ...draftRows[0], id: undefined, version: undefined, rowKey: 'new' }],
      originalRows,
      canEdit: () => false,
      extensionsOf: (row) => ({ ext_1: row.id ? [] : ['0.00000011'] }),
    });
    expect(result.hasChanges).toBe(true);
    expect(result.changedFields).toEqual(['动态字段']);
    expect(result.payload.rows).toEqual([
      { id: '1', version: 2, extensions: { ext_1: [] } },
      { extensions: { ext_1: ['0.00000011'] } },
    ]);
  });
});

describe('物料超数控制页面维度切换、受限物料行保护与按钮边界', () => {
  const sampleRules: MaterialOverageControlVO[] = [
    {
      id: '301',
      version: 1,
      billType: 1,
      providerId: '9001',
      mateType: 1,
      materialId: '5001',
      materialCode: 'SECRET-M01',
      materialName: '机密面料',
      materialReadonly: true,
      categoryId: OVERAGE_NONE_ID,
      dataType: 1,
      superNumberType: 1,
      minQty: '0.0000',
      maxQty: '100.0000',
      controlType: 2,
      overRate: '2.5000',
      overQty: null,
      overLimit: null,
      checkState: 0,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    references.enabled = false;
    permState.hiddenFields.clear();
    permState.readonlyFields.clear();
    controlApiMock.querySupplierPage.mockResolvedValue({
      data: { list: [{ id: '9001', code: 'SUP01', name: '华纺供应商', status: 1 }], total: 1 },
    });
    controlApiMock.queryPage.mockResolvedValue({
      data: { list: structuredClone(sampleRules), total: 1 },
    });
    controlApiMock.saveBatch.mockResolvedValue({ data: undefined });
    controlApiMock.remove.mockResolvedValue({ data: undefined });
  });

  function mountPage() {
    const root = node('root');
    const app = renderer.createApp({ render: () => h(OverageControlList) });
    registerAntStubs(app);
    app.mount(root);
    return { root, unmount: () => app.unmount() };
  }

  it('按真实外键和明确品类显示当前档案，受限、兜底和未区分行不关联，也不写入控制矩阵', async () => {
    references.enabled = true;
    const base = { ...sampleRules[0], materialReadonly: false };
    const list = [
      { ...base, id: '311', materialId: '900719925474099123', accessoryFlag: 0 },
      { ...base, id: '312', materialId: '316', accessoryFlag: 1 },
      { ...base, id: '313', materialId: '317', accessoryFlag: 1, materialReadonly: true },
      { ...base, id: '314', materialId: '318', accessoryFlag: null },
      { ...base, id: '315', materialId: OVERAGE_NONE_ID, accessoryFlag: 0 },
    ];
    controlApiMock.queryPage.mockResolvedValueOnce({ data: { list, total: list.length } });
    const { root, unmount } = mountPage();
    try {
      await vi.dynamicImportSettled();
      await settle();
      const projection = (slot: string) => all(root).filter((n) => n.props['data-col'] === 'ref_' + slot).map(content);
      expect(projection('controlSupplier')).toEqual(['partnerSupplier@9001']);
      expect(projection('controlFabric')).toEqual(['materialItem@900719925474099123', '—', '—', '—', '—']);
      expect(projection('controlAccessory')).toEqual(['—', 'materialAccessory@316', '—', '—', '—']);
      expect(projection('controlCategory')).toEqual([]);
      expect(all(root).filter((n) => n.props['data-col']?.startsWith('ref_')).every((n) => n.props.query === 'resize')).toBe(true);
      const matrix = all(root).find((n) => n.type === 'record-table' && n.props.selection)!;
      expect(JSON.stringify(matrix.props.rows)).not.toContain('ref_');
      expect(controlApiMock.saveBatch).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });

  it('目标供应商字段隐藏、面料无来源查看权时不显示相应引用列，辅料授权独立', async () => {
    references.enabled = true;
    for (const key of ['materialControl.providerId', 'materialItem.code', 'materialItem.name']) permState.hiddenFields.add(key);
    const { root, unmount } = mountPage();
    try {
      await vi.dynamicImportSettled();
      await settle();
      const tables = all(root).filter((n) => n.type === 'record-table');
      expect(tables[0].props.columns).not.toContain('ref_controlSupplier');
      expect(tables[1].props.columns).not.toContain('ref_controlFabric');
      expect(tables[1].props.columns).toContain('ref_controlAccessory');
    } finally {
      unmount();
    }
  });

  it('包装与超数控制复用选料时分别校验所在页面、明细和物料授权', async () => {
    references.enabled = true;
    vi.mocked(materialItemApi.queryPage).mockResolvedValue({ data: { list: [{ id: '6001', code: 'M' }], total: 1 } } as any);
    vi.mocked(materialAccessoryApi.queryPage).mockResolvedValue({ data: { list: [{ id: '6002', code: 'F' }], total: 1 } } as any);
    async function check(packaging: boolean, visible: boolean) {
      const root = node('root');
      const app = renderer.createApp(MaterialPicker, packaging ? { referenceContext: 'salesPackaging' } : {});
      registerAntStubs(app);
      const picker = app.mount(root) as InstanceType<typeof MaterialPicker>;
      try {
        picker.openModal();
        await settle();
        expect(content(root).includes('materialItem@6001')).toBe(visible);
        expect(content(root).includes('materialAccessory@6002')).toBe(permState.hiddenFields.has('materialItem.disabledFlag'));
      } finally {
        app.unmount();
      }
    }
    try {
      await check(true, false);
      permState.permissions.delete('material:control:query');
      permState.permissions.add('sales:packaging:query');
      await check(true, true);
      await check(false, false);
      for (const key of ['salesPackaging.lines', 'salesPackaging.materialId', 'materialItem.disabledFlag']) {
        permState.hiddenFields.add(key);
        await check(true, false);
        permState.hiddenFields.delete(key);
      }
    } finally {
      permState.permissions.add('material:control:query');
      permState.permissions.delete('sales:packaging:query');
    }
  });

  it('物料候选按面辅料切换，分类树使用节点主键，添加后规则仍从实际分类键读取', async () => {
    references.enabled = true;
    vi.mocked(materialItemApi.queryPage).mockResolvedValue({ data: { list: [{ id: '6001', code: 'M' }], total: 1 } } as any);
    vi.mocked(materialAccessoryApi.queryPage).mockResolvedValue({ data: { list: [{ id: '6002', code: 'F' }], total: 1 } } as any);
    controlApiMock.categories.mockResolvedValue({ data: [{ id: '6010', name: '混纺', kindId: '6030', disabledFlag: false }] });
    const { root, unmount } = mountPage();
    try {
      await vi.dynamicImportSettled();
      await settle();
      await click(root, '新增');
      await settle();
      const modal = () => all(root).find((n) => n.type === 'modal')!;
      expect(content(modal())).toContain('materialItem@6001');
      all(modal()).find((n) => n.type === 'radio-group')!.props.onPick('accessory');
      await settle();
      expect(content(modal())).toContain('materialAccessory@6002');
      expect(content(modal())).not.toContain('6001');
      await click(modal(), '取消');
      controlApiMock.queryPage.mockResolvedValueOnce({ data: { list: [], total: 0 } });
      all(root).filter((n) => n.type === 'radio-group')[1].props.onPick(MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value);
      await settle();
      await click(root, '新增');
      await settle();
      expect(content(modal())).toContain('materialCategory@6010');
      all(modal()).find((n) => n.type === 'tree')!.props.onCheck(['6010']);
      await settle();
      await click(modal(), '确定添加（1）');
      const link = all(root).find((n) => n.props['data-col'] === 'ref_controlCategory')!;
      expect(content(link)).toBe('materialCategory@6010');
      expect(content(root)).not.toContain('materialCategory@6030');
    } finally {
      unmount();
    }
  });

  it('供应商表头跨页查询，切换供应商重载规则，重置保留每页条数', async () => {
    const { root, unmount } = mountPage();
    await settle();
    const supplier = all(root).find((n) => n.type === 'record-table')!;
    const header = { headerFilters: [{ field: 'name', value: '华' }], headerSort: { field: 'code', asc: false } };
    Object.assign(supplier.props.query, header, { pageNum: 2 });
    await supplier.props.onQueryChange();
    await settle();
    expect(controlApiMock.querySupplierPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...header, pageNum: 1 }));
    controlApiMock.querySupplierPage.mockResolvedValueOnce({ data: { list: [{ id: '9002', name: '华兴' }], total: 21 } });
    await all(root).find((n) => n.type === 'a-pagination')!.props.onChange(2, 20);
    await settle();
    expect(controlApiMock.querySupplierPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...header, pageNum: 2, pageSize: 20 }));
    expect(controlApiMock.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ providerId: '9002', pageNum: 1 }));
    await click(root, '重置');
    await settle();
    expect(controlApiMock.querySupplierPage).toHaveBeenLastCalledWith(expect.objectContaining({
      pageNum: 1, pageSize: 20, headerSort: undefined, headerFilters: undefined,
    }));
    unmount();
  });

  it('没有物料填写权时禁止打开选择器，但允许新增无物料的默认行', async () => {
    permState.readonlyFields.add('materialControl.materialId');
    const { root, unmount } = mountPage();
    try {
      await settle();
      expect(all(root).some((n) => n.type === 'button' && content(n).trim() === '新增')).toBe(false);
      expect(all(root).some((n) => n.type === 'button' && content(n).trim() === '新增行')).toBe(true);
      expect(materialItemApi.queryPage).not.toHaveBeenCalled();
    } finally {
      unmount();
      permState.readonlyFields.clear();
    }
  });

  it('面辅料选择切换时各自裁列并清理筛选，跨页保留勾选', async () => {
    permState.hiddenFields.add('materialAccessory.name');
    vi.mocked(materialItemApi.queryPage).mockResolvedValue({ data: { list: [{ id: '5002', code: 'M' }], total: 21 } } as any);
    vi.mocked(materialAccessoryApi.queryPage).mockResolvedValue({ data: { list: [{ id: '5003', code: 'F', name: '秘密' }], total: 1 } } as any);
    const { root, unmount } = mountPage();
    try {
      await settle();
      await click(root, '新增');
      await settle();
      const modal = all(root).find((n) => n.type === 'modal')!;
      const table = all(modal).find((n) => n.type === 'record-table')!;
      table.props.selection.onSelect(table.props.rows[0], true);
      const headerSort = { field: 'name', asc: false };
      Object.assign(table.props.query, { pageNum: 2, headerSort });
      table.props.onQueryChange();
      await settle();
      expect(materialItemApi.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ headerSort, pageNum: 1, disabledFlag: false }));
      all(modal).find((n) => n.type === 'a-pagination')!.props.onChange(2, 20);
      await settle();
      expect(materialItemApi.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ headerSort, pageNum: 2, pageSize: 20 }));
      all(modal).find((n) => n.type === 'radio-group')!.props.onPick('accessory');
      await settle();
      expect(materialAccessoryApi.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ headerSort: undefined, pageNum: 1, pageSize: 20 }));
      expect(table.props.columns).toEqual(['code']);
      expect(table.props.selection.selectedRowKeys).toEqual(['5002']);
      expect(content(modal)).not.toContain('秘密');
    } finally {
      unmount();
      permState.hiddenFields.clear();
    }
  });

  it('受限物料行（materialReadonly=true）隐藏码名展示保护标签；切至按物料分类维度时隐藏「新增行」并展开超数类型列', async () => {
    const { root, unmount } = mountPage();
    await settle();

    // 受限物料行不泄露 materialCode/materialName
    const text = content(root);
    expect(text).toContain('受限物料（无查看权限）');
    expect(text).not.toContain('SECRET-M01');
    expect(text).not.toContain('机密面料');

    // 按物料维度下展示「新增行」按钮
    expect(all(root).some((n) => n.type === 'button' && content(n).trim() === '新增行')).toBe(true);

    // 切换物料维度为「按物料分类」
    const radioGroups = all(root).filter((n) => n.type === 'radio-group');
    // 第 2 个 radio-group 是物料维度
    await radioGroups[1].props.onPick(MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value);
    await settle();
    expect(all(root).some((n) => n.type === 'button' && content(n).trim() === '新增行')).toBe(false);

    // 切换控制主体为「物料」-> 隐藏左侧供应商列表，全宽显示
    await radioGroups[0].props.onPick(MATERIAL_OVERAGE_BILL_TYPE_ENUM.MATERIAL.value);
    await settle();
    expect(controlApiMock.queryPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ billType: MATERIAL_OVERAGE_BILL_TYPE_ENUM.MATERIAL.value })
    );

    // 按物料维度点击「新增行」插入全物料兜底行
    await radioGroups[1].props.onPick(MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value);
    await settle();
    await click(root, '新增行');
    expect(content(root)).toContain('全物料兜底');
    unmount();
  });

  it('R04：仅具备 remark 查看/修改权、无 dataType/controlType/materialId/overRate/minQty/maxQty 查看权时，编辑既有待审核行 remark 可正常保存且仅提交 remark 差异', async () => {
    permState.hiddenFields = new Set([
      'materialControl.materialId',
      'materialControl.categoryId',
      'materialControl.dataType',
      'materialControl.controlType',
      'materialControl.overRate',
      'materialControl.overQty',
      'materialControl.minQty',
      'materialControl.maxQty',
    ]);
    permState.readonlyFields = new Set();
    controlApiMock.queryPage.mockResolvedValueOnce({
      data: {
        list: [
          { id: '401', version: 2, checkState: 0, remark: '原备注甲' },
          { id: '402', version: 3, checkState: 0, remark: '原备注乙' },
        ],
        total: 2,
      },
    });

    const { root, unmount } = mountPage();
    await settle();

    const remarkInputs = all(root)
      .filter((n) => n.type === 'table-cell' && n.props['data-col'] === 'remark')
      .map((cell) => cell.children.find((c) => c.type === 'input'))
      .filter((input): input is NonNullable<typeof input> => Boolean(input));
    expect(remarkInputs).toHaveLength(2);
    const table = () => all(root).find((n) => n.type === 'record-table' && n.props.selection)!.props;
    table().selection.onChange(['401', '402']);
    remarkInputs[0].props.onInput('仅改备注成功');
    await settle();
    controlApiMock.queryPage.mockResolvedValueOnce({
      data: { list: [{ id: '401', version: 2, checkState: 0, remark: '仅改备注成功' }], total: 1 },
    });
    await click(root, '保存');
    expect(messageMock.warning).not.toHaveBeenCalled();
    expect(controlApiMock.saveBatch).toHaveBeenCalledTimes(1);
    expect(controlApiMock.saveBatch).toHaveBeenCalledWith({
      billType: MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value,
      mateType: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value,
      providerId: '9001',
      rows: [{ id: '401', version: 2, remark: '仅改备注成功' }],
    });
    expect(table().selection.selectedRowKeys).toEqual(['401']);
    expect(table().rows[0]).toMatchObject({ id: '401', remark: '仅改备注成功' });
    expect(all(root).find((n) => n.type === 'button' && content(n).trim() === '保存')!.props.disabled).toBe(true);
    unmount();
  });
});
