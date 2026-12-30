/*
 * 排产档案-生产流程前端主档表单、列表页签、共用流程图、生成默认推算与缺必填补填交互单元测试
 *
 * @author lzl
 * @since 2026-12-28
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { ApsWorkflowRowVO, ApsWorkflowVO } from '/@/api/business/aps/workflow/workflow-model';
import WorkflowGraph from '../../components/workflow-graph.vue';
import ApsWorkflowForm from '../form.vue';
import ApsWorkflowList from '../list.vue';

const {
  workflowApiMock,
  rowPatchSpy,
  messageWarningMock,
  messageSuccessMock,
  messageErrorMock,
  messageInfoMock,
  modalConfirmMock,
  inlineMock,
  designSchemaRef,
  permState,
  formValidateMock,
} = vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, String(val)),
        removeItem: (key: string) => store.delete(key),
        clear: () => store.clear(),
      },
    });
  }
  return {
    workflowApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      queryOptions: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      queryRows: vi.fn(),
      saveRows: vi.fn(),
      deleteRows: vi.fn(),
      moveOrder: vi.fn(),
      queryCalculations: vi.fn(),
      saveCalculations: vi.fn(),
      restoreDefaults: vi.fn(),
      exportExcel: vi.fn(),
    },
    rowPatchSpy: vi.fn(),
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageErrorMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    inlineMock: {
      ready: true,
      dirty: false,
      writable: true,
      revision: 5,
      load: vi.fn().mockResolvedValue(undefined),
      validate: vi.fn().mockReturnValue(true),
      attach: vi.fn((payload: Record<string, unknown>) => ({ ...payload })),
      saveOnly: vi.fn().mockResolvedValue(undefined),
    },
    designSchemaRef: {
      revision: 5,
      fields: [] as unknown[],
    },
    permState: {
      administratorFlag: false,
      permissionsReady: true,
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
    },
    formValidateMock: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30802' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

vi.mock('/@/lib/axios', async () => {
  const api = await (await import('/@/test-utils/empty-page-fields')).emptyPageFields();
  return { ...api };
});

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('ant-design-vue');
  return {
    ...actual,
    message: {
      warning: messageWarningMock,
      success: messageSuccessMock,
      error: messageErrorMock,
      info: messageInfoMock,
    },
    Modal: { confirm: modalConfirmMock },
  };
});

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() {
      return permState.permissionsReady;
    },
    get administratorFlag() {
      return permState.administratorFlag;
    },
    hasPermission: (code: string) => permState.administratorFlag || permState.permissions.has(code),
    canViewField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      if (permState.administratorFlag) return true;
      return !permState.hiddenFields.has(`${resource}.${field}`);
    },
    canEditField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      if (permState.administratorFlag) return true;
      const key = `${resource}.${field}`;
      return !permState.hiddenFields.has(key) && !permState.readonlyFields.has(key);
    },
  }),
}));

vi.mock('/@/api/business/aps/workflow/workflow-api', () => ({ apsWorkflowApi: workflowApiMock }));

vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { schema: ref(designSchemaRef) },
    ready: ref(inlineMock.ready),
    problem: ref(''),
    dirty: ref(inlineMock.dirty),
    writable: ref(inlineMock.writable),
    load: inlineMock.load,
    validate: inlineMock.validate,
    attach: inlineMock.attach,
    saveOnly: inlineMock.saveOnly,
  }),
}));

const provideDesignMock = vi.fn((resource: string, _workspace?: boolean) => ({
  resource,
  schema: ref(designSchemaRef),
  rowFields: ref([]),
  rights: ref({ rows: false, required: false }),
}));

vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: (resource: string, workspace?: boolean) => provideDesignMock(resource, workspace),
  designKey: Symbol('design-test'),
  rowLabel: (_r: string, g: string) => g,
}));

vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => {
    const getFields = (group: string) =>
      (designSchemaRef.fields as Array<{ field: { code: string; name: string; anchor: string; required?: boolean }; create?: boolean; edit?: boolean }>).filter(
        (item) => item.field.anchor === `rows.${group}`
      );
    return {
      fields: getFields,
      columns: (group: string) =>
        getFields(group).map((item) => ({
          key: item.field.code,
          dataIndex: item.field.code,
          title: item.field.name,
          dynamic: item,
        })),
      patch: (
        group: string,
        current: { rowExtensions?: Record<string, string[]> },
        before: { rowExtensions?: Record<string, string[]> } | undefined,
        output: { rowExtensions?: Record<string, string[]> }
      ) => {
        const creating = !before;
        const values = current.rowExtensions ?? {};
        const initial = before?.rowExtensions ?? {};
        const changes: Record<string, string[]> = {};
        for (const f of getFields(group)) {
          if (!(creating ? f.create : f.edit)) continue;
          const code = f.field.code;
          if (!Object.hasOwn(values, code)) continue;
          const next = values[code] ?? [];
          if (JSON.stringify(next) !== JSON.stringify(initial[code] ?? [])) {
            changes[code] = next;
          }
        }
        delete output.rowExtensions;
        rowPatchSpy(group, changes);
        if (!Object.keys(changes).length) return false;
        output.rowExtensions = changes;
        return true;
      },
    };
  },
}));

vi.mock('/@/components/business/design/inline-fields.vue', () => ({
  default: defineComponent({ setup: () => () => h('inline-fields') }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({
  default: defineComponent({ setup: () => () => h('quick-filter') }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup(_props, { expose }) {
      expose({ detail: (_id: string, open: () => unknown) => open() });
      return () => h('company-tools');
    },
  }),
}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({
  default: defineComponent({ setup: () => () => h('row-settings') }),
}));
vi.mock('/@/components/business/design/row-cell.vue', () => ({
  default: defineComponent({
    props: ['rows', 'item', 'group', 'editable'],
    setup(props) {
      return () =>
        h('row-cell', {
          'data-group': props.group,
          'data-field-code': (props.item as { field?: { code?: string } } | undefined)?.field?.code,
          onWrite: (val: string[]) => {
            const code = (props.item as { field?: { code?: string } } | undefined)?.field?.code;
            const list = (props.rows as Array<{ rowExtensions?: Record<string, string[]> }>) ?? [];
            if (!code) return;
            for (const row of list) {
              row.rowExtensions = { ...(row.rowExtensions ?? {}), [code]: [...val] };
            }
          },
        });
    },
  }),
}));
vi.mock('/@/components/business/design/field-input.vue', () => ({
  default: defineComponent({ setup: () => () => h('field-input') }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({
  default: defineComponent({ props: ['fields'], setup: () => () => h('archive-summary') }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: defineComponent({ props: ['modelValue', 'tableId', 'refresh'], setup: () => () => h('table-operator') }),
}));
vi.mock('/@/components/support/dict-select/index.vue', () => ({
  default: defineComponent({
    props: ['dictCode', 'value', 'disabled'],
    emits: ['update:value'],
    setup: (props) => () => h('dict-select', props),
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    props: ['type', 'params', 'value', 'multiple', 'disabled'],
    emits: ['update:value'],
    setup: (props) => () => h('common-select', props),
  }),
}));
vi.mock('/@/components/system/department-tree-select/index.vue', () => ({
  default: defineComponent({
    props: ['value', 'multiple', 'disabled'],
    emits: ['update:value'],
    setup: (props) => () => h('department-tree-select', props),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({
  default: defineComponent({
    props: ['value', 'options', 'disabled'],
    emits: ['update:value', 'change'],
    setup: (props) => () => h('enum-select', props),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    name: 'RecordPanel',
    props: ['open', 'title', 'saveChanges', 'dirty', 'busy'],
    emits: ['close'],
    setup(props, { slots, emit, expose }) {
      expose({
        requestClose: async () => {
          emit('close');
          return true;
        },
        resetChanges: () => {},
      });
      return () =>
        props.open
          ? h('div', { 'data-panel': props.title }, [
              slots.default?.(),
              slots.footer?.({ close: () => emit('close') }),
            ])
          : null;
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTable',
    props: ['columns', 'dataSource', 'loading', 'query', 'customRow', 'recordView'],
    emits: ['queryChange'],
    setup(props, { attrs, slots, expose, emit }) {
      useDefaultColumnVisibility(attrs, () => props.columns);
      const owner = Symbol('record-table');
      const hasQuery = ref(false);
      const onHeaderScope = (visible?: object[]) => {
        hasQuery.value = !!visible;
        props.recordView?.(owner, visible);
        emit('queryChange');
      };
      expose({ hasQuery, reset: () => onHeaderScope() });
      return () =>
        h(
          'div',
          { 'data-record-table': true, 'data-row-count': String((props.dataSource ?? []).length), onHeaderScope },
          [slots.action?.(), ...(props.dataSource ?? []).map((record: Record<string, unknown>, idx: number) => {
            const rowHandlers =
              typeof props.customRow === 'function'
                ? (props.customRow(record, idx) as Record<string, unknown>)
                : {};
            return h(
              'div',
              { 'data-row-id': String(record.id ?? record._key ?? ''), ...rowHandlers },
              (props.columns ?? []).map((column: { dataIndex: string }) =>
                slots.bodyCell
                  ? slots.bodyCell({ column, record })
                  : h('span', String(record[String(column.dataIndex)] ?? ''))
              )
            );
          })]
        );
    },
  }),
}));

const ANT_STUBS: Record<string, ReturnType<typeof defineComponent>> = {
  'a-card': container('a-card'),
  'a-spin': container('a-spin'),
  'a-alert': defineComponent({
    props: ['message', 'description', 'type'],
    setup: (p) => () => h('a-alert', p, `${p.message ?? ''}${p.description ?? ''}`),
  }),
  'a-result': defineComponent({
    props: ['status', 'title', 'subTitle'],
    setup: (p) => () => h('a-result', { 'data-stub': 'AResult', ...p }, p.title),
  }),
  'a-empty': container('a-empty'),
  'a-row': container('a-row'),
  'a-col': container('a-col'),
  'a-space': container('a-space'),
  'a-divider': container('a-divider'),
  'a-tag': container('a-tag'),
  'a-pagination': defineComponent({
    props: ['current', 'pageSize', 'total'],
    emits: ['change'],
    setup(p, { emit }) {
      return () => h('a-pagination', { ...p, onPageChange: (page: number, size: number) => emit('change', page, size) });
    },
  }),
  'a-switch': defineComponent({ props: ['checked', 'disabled'], setup: (p) => () => h('a-switch', p) }),
  'a-input': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value'],
    setup: (p, { emit }) => () => h('a-input', { ...p, onType: (value: string) => emit('update:value', value) }),
  }),
  'a-input-number': defineComponent({ props: ['value', 'disabled'], setup: (p) => () => h('a-input-number', p) }),
  'a-select': container('a-select'),
  'a-select-option': container('a-select-option'),
  'a-tabs': defineComponent({
    props: ['activeKey'],
    emits: ['change', 'update:activeKey'],
    setup(p, { slots, emit }) {
      return () =>
        h(
          'a-tabs',
          {
            activeKey: p.activeKey,
            onTabChange: (key: string) => {
              emit('change', key);
              emit('update:activeKey', key);
            },
          },
          slots.default?.()
        );
    },
  }),
  'a-tab-pane': container('a-tab-pane'),
  'a-form': defineComponent({
    props: ['model', 'disabled'],
    setup(_props, { slots, expose }) {
      expose({ validate: formValidateMock, clearValidate: vi.fn() });
      return () => h('a-form', {}, slots.default?.());
    },
  }),
  'a-form-item': container('a-form-item'),
  'a-modal': defineComponent({
    props: ['open', 'title'],
    setup(p, { slots }) {
      return () => (p.open ? h('div', { 'data-modal': p.title }, [slots.default?.(), slots.footer?.()]) : null);
    },
  }),
  'a-button': defineComponent({
    inheritAttrs: false,
    props: ['disabled', 'loading', 'type'],
    emits: ['click'],
    setup(p, { slots, attrs, emit }) {
      return () =>
        h(
          'button',
          {
            ...attrs,
            disabled: p.disabled || p.loading,
            onClick: p.disabled || p.loading ? undefined : () => emit('click'),
          },
          slots.default?.()
        );
    },
  }),
};

const testDir = dirname(fileURLToPath(import.meta.url));

function ensureClientRender(component: Record<string, unknown>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: {
        mode: 'function',
        bindingMetadata: bindings,
        expressionPlugins: ['typescript'],
        hoistStatic: false,
      },
    });
    const jsCode = ts.transpileModule(compiled.code, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None },
    }).outputText;
    component.render = new Function('Vue', jsCode)(VueRuntime);
  }
  return component;
}

ensureClientRender(WorkflowGraph as unknown as Record<string, unknown>, '../../components/workflow-graph.vue');
ensureClientRender(ApsWorkflowForm as unknown as Record<string, unknown>, '../form.vue');
ensureClientRender(ApsWorkflowList as unknown as Record<string, unknown>, '../list.vue');

function mountApp(component: unknown, props: Record<string, unknown> = {}) {
  const root = node('root');
  const app = renderer.createApp(component as never, props);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const [name, stub] of Object.entries(ANT_STUBS)) {
    app.component(name, stub);
  }
  const vm = app.mount(root);
  return { app, root, vm };
}

function findButton(root: TestNode, label: string): TestNode | undefined {
  return all(root).find((n) => n.type === 'button' && content(n).includes(label));
}

const SAMPLE_ROWS: ApsWorkflowRowVO[] = [
  {
    id: '900719925474099601',
    workflowId: '900719925474099501',
    nodeId: '900719925474099301',
    nodeName: '裁剪',
    nodeType: 1,
    scheduleType: 1,
    sortOrder: 10,
    previousRowId: null,
    nextRowId: null,
    controlRowId: null,
    endFlag: 0,
    processGroupIds: ['1'],
    processGroupNames: ['裁床组'],
    departmentIds: ['10'],
    departmentNames: ['一车间'],
  },
  {
    id: '900719925474099602',
    workflowId: '900719925474099501',
    nodeId: '900719925474099302',
    nodeName: '车缝',
    nodeType: 1,
    scheduleType: 2,
    sortOrder: 20,
    previousRowId: '900719925474099601',
    previousNodeName: '裁剪',
    nextRowId: null,
    controlRowId: null,
    endFlag: 1,
  },
  {
    id: '900719925474099603',
    workflowId: '900719925474099501',
    nodeId: '900719925474099304',
    nodeName: '后道子流程',
    nodeType: 7,
    scheduleType: 2,
    sortOrder: 30,
    previousRowId: '900719925474099602',
    previousNodeName: '车缝',
    nextRowId: null,
    controlRowId: '900719925474099601',
    controlNodeName: '裁剪',
    endFlag: 0,
    children: [
      {
        id: '900719925474099701',
        workflowRowId: '900719925474099603',
        nodeId: '900719925474099305',
        nodeName: '整烫',
        scheduleType: 2,
        sortOrder: 1,
      },
    ],
  },
];

const SAMPLE_WORKFLOW: ApsWorkflowVO = {
  id: '900719925474099501',
  version: 3,
  name: '大货标准流程',
  orderType: 0,
  reverseDateType: 0,
  startDateCalc: 0,
  reportType: 1,
  forwardDateType: 3,
  delayDayType: 1,
  rows: SAMPLE_ROWS,
};

beforeEach(() => {
  vi.clearAllMocks();
  advanceSession();
  permState.administratorFlag = true;
  permState.permissionsReady = true;
  permState.permissions.clear();
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
  designSchemaRef.revision = 5;
  designSchemaRef.fields = [];
  inlineMock.ready = true;
  inlineMock.dirty = false;
  inlineMock.writable = true;
  inlineMock.load.mockResolvedValue(undefined);
  inlineMock.validate.mockReturnValue(true);
  inlineMock.attach.mockImplementation((payload: Record<string, unknown>) => ({ ...payload }));
  inlineMock.saveOnly.mockResolvedValue(undefined);
  formValidateMock.mockResolvedValue(undefined);

  workflowApiMock.queryPage.mockResolvedValue({
    data: { list: [SAMPLE_WORKFLOW], total: 1 },
  });
  workflowApiMock.queryDetail.mockResolvedValue({ data: SAMPLE_WORKFLOW });
  workflowApiMock.queryRows.mockResolvedValue({ data: SAMPLE_WORKFLOW });
  workflowApiMock.queryCalculations.mockResolvedValue({
    data: { ...SAMPLE_WORKFLOW, calculations: [] },
  });
  workflowApiMock.create.mockResolvedValue({ data: '900719925474099509' });
  workflowApiMock.update.mockResolvedValue({ data: undefined });
  workflowApiMock.saveRows.mockResolvedValue({ data: undefined });
  workflowApiMock.saveCalculations.mockResolvedValue({ data: undefined });
  workflowApiMock.restoreDefaults.mockResolvedValue({ data: undefined });
});

afterEach(() => {
  unbindTabSession();
});

describe('共用流程图组件 workflow-graph.vue', () => {
  it('按流程行 ID 渲染前后实线与前置控制虚线，流程页可增改删、周期页只开编辑', async () => {
    const onAdd = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onOpenSub = vi.fn();

    const { app, root } = mountApp(WorkflowGraph, {
      rows: SAMPLE_ROWS,
      canAdd: true,
      canEdit: true,
      canDelete: true,
      canSubProcess: true,
      mode: 'workflow',
      onAdd,
      onEdit,
      onDelete,
      onOpenSubProcess: onOpenSub,
    });
    await settle();

    // 3 个节点与 3 条有向边（裁剪->车缝、车缝->后道子流程 实线；裁剪->后道子流程 前置控制虚线）
    const nodes = all(root).filter((n) => typeof n.props.class === 'string' && n.props.class.includes('graph-node'));
    expect(nodes.length).toBe(3);
    const edges = all(root).filter((n) => n.type === 'path' && typeof n.props.class === 'string' && n.props.class.includes('edge-path'));
    expect(edges.length).toBe(3);
    expect(edges.filter((e) => String(e.props.class).includes('edge-path-control')).length).toBe(1);

    // 点击新建、编辑、子流程、删除均发出意图事件
    findButton(root, '新增节点')?.props.onClick?.();
    expect(onAdd).toHaveBeenCalledOnce();
    findButton(root, '编辑')?.props.onClick?.();
    expect(onEdit).toHaveBeenCalledWith(SAMPLE_ROWS[0]);
    findButton(root, '子流程')?.props.onClick?.();
    expect(onOpenSub).toHaveBeenCalledWith(SAMPLE_ROWS[2]);
    findButton(root, '删除')?.props.onClick?.();
    expect(onDelete).toHaveBeenCalledWith(SAMPLE_ROWS[0]);
    app.unmount();

    // 周期模式：只开编辑，不开增删，展示准备/生产/汇总/相差天数
    const periodRows = [
      { ...SAMPLE_ROWS[0], readyDays: 1, productionDays: 3, diffDays: 0 },
      { ...SAMPLE_ROWS[2], summaryDays: 6, diffDays: 6 },
    ];
    const pMount = mountApp(WorkflowGraph, {
      rows: periodRows,
      canAdd: false,
      canEdit: true,
      canDelete: false,
      mode: 'period',
    });
    await settle();
    expect(findButton(pMount.root, '新增节点')).toBeUndefined();
    expect(findButton(pMount.root, '删除')).toBeUndefined();
    expect(findButton(pMount.root, '编辑')).toBeDefined();
    expect(content(pMount.root)).toContain('汇总 6 天');
    expect(content(pMount.root)).toContain('差 +6 天');
    pMount.app.unmount();
  });
});

describe('生产流程主档表单 form.vue', () => {
  it('新建提交默认口径与 designRevision，缺必填字段修改权时集中拦阻', async () => {
    const onReload = vi.fn();
    const { app, root, vm } = mountApp(ApsWorkflowForm, { onReloadList: onReload });
    await (vm as unknown as { showModal: (id?: string) => Promise<void> }).showModal();
    await settle();

    // 默认创建时带出全部 9 项口径与 designRevision
    workflowApiMock.queryDetail.mockResolvedValueOnce({ data: { ...SAMPLE_WORKFLOW, id: '900719925474099509', version: 1 } });
    const saveBtn = findButton(root, '保存');
    expect(saveBtn).toBeDefined();
    await saveBtn?.props.onClick?.();
    await settle();
    expect(workflowApiMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        orderType: 0,
        reverseDateType: 0,
        startDateCalc: 0,
        reportType: 1,
        forwardDateType: 1,
        delayDayType: 1,
        designRevision: 5,
      })
    );
    expect(onReload).toHaveBeenCalledWith('900719925474099509');
    expect(workflowApiMock.queryDetail).toHaveBeenLastCalledWith('900719925474099509');
    expect(findButton(root, '保存')).toBeDefined();
    app.unmount();

    // 缺少必填字段 name 修改权时显示警告并禁用保存
    permState.administratorFlag = false;
    permState.permissions.add('aps:workflow:add');
    permState.readonlyFields.add('apsWorkflow.name');
    const blockedMount = mountApp(ApsWorkflowForm);
    await (blockedMount.vm as unknown as { showModal: () => Promise<void> }).showModal();
    await settle();
    expect(content(blockedMount.root)).toContain('缺少新建必填字段填写权限');
    expect(findButton(blockedMount.root, '保存')?.props.disabled).toBe(true);
    blockedMount.app.unmount();
  });
});

describe('生产流程主页面 list.vue', () => {
  it('勾选流程不抢节点区焦点，工具栏打开唯一勾选项，双击明确行，换选后不删除', async () => {
    const second = { ...SAMPLE_WORKFLOW, id: '900719925474099502', name: '样板流程', version: 12 };
    const third = { ...SAMPLE_WORKFLOW, id: '900719925474099503', name: '复单流程', version: 13 };
    const items = [SAMPLE_WORKFLOW, second, third];
    workflowApiMock.queryPage.mockResolvedValue({ data: { list: items, total: items.length } });
    const lookup = async (id: string) => ({ data: items.find((item) => item.id === id) });
    workflowApiMock.queryRows.mockImplementation(lookup);
    workflowApiMock.queryDetail.mockImplementation(lookup);
    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    await settle();
    const table = () => all(root).find((n) => n.props['data-record-table'])!.props;
    const select = async (...ids: string[]) => { table().rowSelection.onChange(ids); await settle(); };
    await select(second.id, third.id);
    expect(findButton(root, '详情')!.props.disabled).toBe(true);
    await select(second.id);
    expect(workflowApiMock.queryRows).toHaveBeenLastCalledWith(SAMPLE_WORKFLOW.id);
    findButton(root, '删除')!.props.onClick();
    const pending = modalConfirmMock.mock.calls.at(-1)![0];
    await select(third.id);
    await pending.onOk();
    expect(workflowApiMock.remove).not.toHaveBeenCalled();
    await select(second.id);
    findButton(root, '详情')!.props.onClick();
    await settle();
    expect(workflowApiMock.queryDetail).toHaveBeenLastCalledWith(second.id);
    expect(workflowApiMock.queryRows).toHaveBeenLastCalledWith(second.id);
    all(root).find((n) => n.props['data-row-id'] === third.id)!.props.onDblclick({ detail: 2 });
    await settle();
    expect(workflowApiMock.queryDetail).toHaveBeenLastCalledWith(third.id);
    app.unmount();
  });

  it('流程图只删除点击的节点，确认时切离流程图不提交', async () => {
    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    await settle();
    const show = async (tab: string) => {
      all(root).find((n) => n.type === 'a-tabs')!.props.onTabChange(tab);
      await settle();
    };
    const pane = (title: string) => all(root).find((n) => n.type === 'a-tab-pane' && n.props.tab === title)!;
    const table = all(pane('节点列表')).find((n) => n.props['data-record-table'])!;
    table.props.rowSelection.onChange([SAMPLE_ROWS[1].id]);
    await show('graph');
    findButton(pane('流程图'), '删除')!.props.onClick();
    await show('rows');
    await modalConfirmMock.mock.calls[0][0].onOk();
    expect(workflowApiMock.deleteRows).not.toHaveBeenCalled();
    await show('graph');
    findButton(pane('流程图'), '删除')!.props.onClick();
    await modalConfirmMock.mock.calls[1][0].onOk();
    expect(workflowApiMock.deleteRows).toHaveBeenCalledWith(expect.objectContaining({ rowIds: [SAMPLE_ROWS[0].id] }));
    app.unmount();
  });

  it('节点名称与表头叠加筛选只操作可见主节点，确认期间筛选变化或撤权会停止删除', async () => {
    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    await settle();
    const pane = all(root).find((n) => n.type === 'a-tab-pane' && n.props.tab === '节点列表')!;
    const table = () => all(pane).find((n) => n.props['data-record-table'])!.props;
    const filter = (value: string) => all(pane).find((n) => n.props.placeholder === '节点名称')!.props.onType(value);
    const select = (...ids: string[]) => table().rowSelection.onChange(ids);
    const remove = () => findButton(pane, '删除')!;
    const [cut, sew, sub] = SAMPLE_ROWS;
    all(pane).find((n) => n.props['data-row-id'] === cut.id)!.props.onClick({ detail: 1 });
    await settle();
    expect(remove().props.disabled).toBeFalsy();
    filter('车缝');
    await settle();
    expect(table()['data-row-count']).toBe('1');
    expect(remove().props.disabled).toBe(true);
    filter('');
    await settle();
    select(sub.children![0].id);
    await settle();
    expect(remove().props.disabled).toBe(true);
    select(cut.id, sew.id);
    await settle();
    remove().props.onClick();
    expect(modalConfirmMock.mock.calls[0][0].title).toContain('2 个流程节点');
    table().onHeaderScope([sew]);
    await settle();
    await modalConfirmMock.mock.calls[0][0].onOk();
    expect(workflowApiMock.deleteRows).not.toHaveBeenCalled();
    expect(remove().props.disabled).toBe(true);
    filter('车缝');
    await settle();
    select(cut.id, sew.id);
    await settle();
    expect(findButton(pane, '上移')?.props.disabled).toBe(true);
    remove().props.onClick();
    expect(modalConfirmMock.mock.calls[1][0].content).toContain('车缝');
    expect(modalConfirmMock.mock.calls[1][0].content).not.toContain('裁剪');
    permState.administratorFlag = false;
    await modalConfirmMock.mock.calls[1][0].onOk();
    expect(workflowApiMock.deleteRows).not.toHaveBeenCalled();
    permState.administratorFlag = true;
    remove().props.onClick();
    await modalConfirmMock.mock.calls[2][0].onOk();
    await modalConfirmMock.mock.calls[2][0].onOk();
    expect(workflowApiMock.deleteRows).toHaveBeenCalledOnce();
    expect(workflowApiMock.deleteRows).toHaveBeenCalledWith({
      workflowId: SAMPLE_WORKFLOW.id, version: SAMPLE_WORKFLOW.version, designRevision: 5, rowIds: [sew.id],
    });
    app.unmount();
  });

  it('加载左侧主档并自动加载右侧明细、推算与子流程，支持生成默认推算取消保护与缺必填动态列补填弹窗', async () => {
    designSchemaRef.revision = 9;
    designSchemaRef.fields = [
      {
        field: {
          code: 'ext_calc_note',
          name: '推算说明',
          kind: 'TEXT',
          anchor: 'rows.calculations',
          active: true,
          required: true,
        },
        create: true,
        edit: true,
        options: [],
      },
    ];

    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    await settle();

    expect(workflowApiMock.queryPage).toHaveBeenCalledOnce();
    expect(workflowApiMock.queryRows).toHaveBeenCalledWith('900719925474099501');
    expect(workflowApiMock.queryCalculations).toHaveBeenCalledWith('900719925474099501', {
      startType: undefined,
      startRowId: undefined,
    });

    // 1) 点击“生成默认推算”先触发二次确认；取消时不调用后端接口
    const restoreBtn = findButton(root, '生成默认推算');
    expect(restoreBtn).toBeDefined();
    restoreBtn?.props.onClick?.();
    expect(modalConfirmMock).toHaveBeenCalledOnce();
    expect(workflowApiMock.restoreDefaults).not.toHaveBeenCalled();

    // 2) 模拟确认后后端返回缺必填动态字段 payload -> 打开补填弹窗并携带 designRevision 重交
    workflowApiMock.restoreDefaults
      .mockRejectedValueOnce({
        data: {
          designRevision: 9,
          missingCalculations: [
            {
              startType: 3,
              startRowId: null,
              startNodeName: '倒排基准日期',
              targetRowId: '900719925474099601',
              targetNodeName: '裁剪',
              missingFieldCodes: ['ext_calc_note'],
            },
          ],
          missingTerms: [],
        },
      })
      .mockResolvedValueOnce({ data: undefined });

    const confirmOpts = modalConfirmMock.mock.calls[0][0] as { onOk: () => Promise<void> };
    await confirmOpts.onOk();
    await settle();

    const modalNode = all(root).find((n) => n.props['data-modal'] === '补填默认推算必填动态字段');
    expect(modalNode).toBeDefined();
    expect(content(modalNode!)).toContain('裁剪');

    // 点击弹窗确认重交，验证带入最新 designRevision 与定位业务键
    const resubmitBtn = findButton(modalNode!, '确认生成默认推算');
    await resubmitBtn?.props.onClick?.();
    await settle();
    expect(workflowApiMock.restoreDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({
        workflowId: '900719925474099501',
        version: 3,
        designRevision: 9,
        calculationSupplements: [
          expect.objectContaining({
            startType: 3,
            startRowId: null,
            targetRowId: '900719925474099601',
          }),
        ],
      })
    );
    app.unmount();
  });

  it('仅修改或清空推算/参与项/子流程动态列时启用保存按钮、按 patch 下发清空补丁，并保护切行/切页签/左侧查询重置分页', async () => {
    designSchemaRef.revision = 12;
    designSchemaRef.fields = [
      {
        field: { code: 'ext_calc_note', name: '推算备注', kind: 'TEXT', anchor: 'rows.calculations', active: true },
        create: true,
        edit: true,
        options: [],
      },
      {
        field: { code: 'ext_term_note', name: '参与备注', kind: 'TEXT', anchor: 'rows.terms', active: true },
        create: true,
        edit: true,
        options: [],
      },
      {
        field: { code: 'ext_child_note', name: '子节点备注', kind: 'TEXT', anchor: 'rows.children', active: true },
        create: true,
        edit: true,
        options: [],
      },
    ];

    const secondWorkflow: ApsWorkflowVO = {
      ...SAMPLE_WORKFLOW,
      id: '900719925474099502',
      name: '样板标准流程',
      orderType: 1,
    };
    const rowsWithChildExt: ApsWorkflowRowVO[] = SAMPLE_ROWS.map((r) =>
      r.id === '900719925474099603'
        ? {
            ...r,
            children: [
              {
                ...(r.children![0]),
                rowExtensions: { ext_child_note: ['旧子节点备注'] },
              },
            ],
          }
        : r
    );
    const workflowWithExt: ApsWorkflowVO = { ...SAMPLE_WORKFLOW, rows: rowsWithChildExt };
    workflowApiMock.queryPage.mockResolvedValue({
      data: { list: [workflowWithExt, secondWorkflow], total: 2 },
    });
    workflowApiMock.queryRows.mockResolvedValue({ data: workflowWithExt });
    workflowApiMock.queryCalculations.mockResolvedValue({
      data: {
        ...workflowWithExt,
        calculations: [
          {
            id: '900719925474099801',
            startType: 3,
            startRowId: null,
            targetRowId: '900719925474099601',
            rowExtensions: { ext_calc_note: ['旧推算备注'] },
            terms: [
              {
                id: '900719925474099901',
                workflowRowId: '900719925474099602',
                mode: 2,
                rowExtensions: { ext_term_note: ['旧参与备注'] },
              },
            ],
          },
        ],
      },
    });

    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    await settle();

    // 初始加载无未保存改动：保存推算与保存子流程均禁用
    expect(findButton(root, '保存推算')?.props.disabled).toBe(true);
    expect(findButton(root, '保存子流程')?.props.disabled).toBe(true);

    // 1) 仅通过 RowCell 清空推算目标动态列并修改参与项动态列 -> 保存推算启用且按 patch 下发清空补丁 []
    const calcCell = all(root).find(
      (n) => n.type === 'row-cell' && n.props['data-group'] === 'calculations' && n.props['data-field-code'] === 'ext_calc_note'
    );
    const termCell = all(root).find(
      (n) => n.type === 'row-cell' && n.props['data-group'] === 'terms' && n.props['data-field-code'] === 'ext_term_note'
    );
    expect(calcCell).toBeDefined();
    expect(termCell).toBeDefined();

    calcCell!.props.onWrite([]);
    termCell!.props.onWrite(['新参与备注']);
    await settle();
    expect(findButton(root, '保存推算')?.props.disabled).toBe(false);

    // 未保存状态下：触发左侧重置、左侧分页、切换左侧主档及切换右侧页签均弹未保存确认，取消时保持现状
    modalConfirmMock.mockImplementationOnce((cfg: { onCancel?: () => void }) => cfg.onCancel?.());
    await findButton(root, '重置')?.props.onClick?.();
    await settle();
    expect(modalConfirmMock).toHaveBeenCalledTimes(1);
    expect(workflowApiMock.queryPage).toHaveBeenCalledTimes(1);

    modalConfirmMock.mockImplementationOnce((cfg: { onCancel?: () => void }) => cfg.onCancel?.());
    const pager = all(root).find((n) => n.type === 'a-pagination');
    await pager?.props.onPageChange?.(2, 20);
    await settle();
    expect(modalConfirmMock).toHaveBeenCalledTimes(2);
    expect(workflowApiMock.queryPage).toHaveBeenCalledTimes(1);

    modalConfirmMock.mockImplementationOnce((cfg: { onCancel?: () => void }) => cfg.onCancel?.());
    const secondLeftRow = all(root).find((n) => n.props['data-row-id'] === '900719925474099502');
    await secondLeftRow?.props.onClick?.({ detail: 1, target: null });
    await settle();
    expect(modalConfirmMock).toHaveBeenCalledTimes(3);
    expect(workflowApiMock.queryRows).toHaveBeenCalledTimes(1);

    // 点击保存推算：验证 patch 下发清空 [] 与新值
    await findButton(root, '保存推算')?.props.onClick?.();
    await settle();
    expect(rowPatchSpy).toHaveBeenCalledWith('calculations', { ext_calc_note: [] });
    expect(rowPatchSpy).toHaveBeenCalledWith('terms', { ext_term_note: ['新参与备注'] });
    expect(workflowApiMock.saveCalculations).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: '900719925474099501',
        designRevision: 12,
        calculations: [
          expect.objectContaining({
            id: '900719925474099801',
            rowExtensions: { ext_calc_note: [] },
            terms: [
              expect.objectContaining({
                id: '900719925474099901',
                rowExtensions: { ext_term_note: ['新参与备注'] },
              }),
            ],
          }),
        ],
      })
    );

    // 2) 切换到子流程页签并仅清空子节点动态列 -> 保存子流程启用、切页签触发确认、保存下发清空补丁 []
    const tabs = all(root).find((n) => n.type === 'a-tabs');
    await tabs?.props.onTabChange?.('children');
    await settle();

    const childCell = all(root).find(
      (n) => n.type === 'row-cell' && n.props['data-group'] === 'children' && n.props['data-field-code'] === 'ext_child_note'
    );
    expect(childCell).toBeDefined();
    childCell!.props.onWrite([]);
    await settle();
    expect(findButton(root, '保存子流程')?.props.disabled).toBe(false);

    // 切回节点列表页签触发未保存确认，取消时仍留在 children
    modalConfirmMock.mockImplementationOnce((cfg: { onCancel?: () => void }) => cfg.onCancel?.());
    await tabs?.props.onTabChange?.('rows');
    await settle();
    expect(modalConfirmMock).toHaveBeenCalledTimes(4);
    expect(all(root).find((n) => n.type === 'a-tabs')?.props.activeKey).toBe('children');

    await findButton(root, '保存子流程')?.props.onClick?.();
    await settle();
    expect(rowPatchSpy).toHaveBeenCalledWith('children', { ext_child_note: [] });
    expect(workflowApiMock.saveRows).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: '900719925474099501',
        designRevision: 12,
        rows: [
          expect.objectContaining({
            id: '900719925474099603',
            children: [
              expect.objectContaining({
                id: '900719925474099701',
                rowExtensions: { ext_child_note: [] },
              }),
            ],
          }),
        ],
      })
    );
    app.unmount();
  });

  it('无查询权时展示 403 且不请求列表接口', async () => {
    permState.administratorFlag = false;
    permState.permissions.clear();
    const { app, root } = mountApp(ApsWorkflowList);
    await settle();
    expect(provideDesignMock).toHaveBeenCalledWith('apsWorkflow', true);
    expect(workflowApiMock.queryPage).not.toHaveBeenCalled();
    expect(all(root).find((n) => n.props['data-stub'] === 'AResult')).toBeDefined();
    app.unmount();
  });
});
