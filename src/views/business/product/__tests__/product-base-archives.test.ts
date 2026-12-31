/*
 * 产品基础 3 档案（套装部位、工艺说明、尺寸部位）页面交互、全字段权限四态、受控文件流 ObjectURL 生命周期、
 * 双删除语义、decimal.js 生成尺寸与 CommonSelect 新加载器单元测试
 *
 * @author lzl
 * @since 2026-12-24
 */
import * as VueRuntime from 'vue';
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ProductSuitPartVO } from '/@/api/business/product/suit-part/suit-part-model';
import type { ProductCraftCategoryVO, ProductCraftVO } from '/@/api/business/product/craft/craft-model';
import type {
  ProductSizePartCategoryVO,
  ProductSizePartMatrixVO,
  ProductSizePartVO,
} from '/@/api/business/product/size-part/size-part-model';
import { COMMON_SELECT_LOADER_MAP } from '/@/components/system/common-select/loaders';
import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
import { PRODUCT_TECH_ARCHIVE_SUBFOLDER } from '/@/constants/business/product/archive-const';
import LabelForm from '../label/form.vue';
import ProductSuitPartList from '../suit-part/list.vue';
import ProductSuitPartForm from '../suit-part/form.vue';
import ProductCraftList from '../craft/list.vue';
import ProductCraftForm from '../craft/form.vue';
import ProductCraftCategoryTree from '../craft/components/category-tree.vue';
import ProductCraftCategoryForm from '../craft/components/category-form.vue';
import ProductSizePartList from '../size-part/list.vue';
import ProductSizePartForm from '../size-part/form.vue';
import ProductSizePartCategoryTree from '../size-part/components/category-tree.vue';
import ProductSizePartCategoryForm from '../size-part/components/category-form.vue';
import ProductSizePartMatrix from '../size-part/components/size-part-matrix.vue';

const {
  suitPartApiMock,
  craftCategoryApiMock,
  craftApiMock,
  sizePartCategoryApiMock,
  sizePartApiMock,
  fileApiMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  permState,
  formValidateState,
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
    suitPartApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    craftCategoryApiMock: {
      queryTree: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      sort: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
    },
    craftApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      fetchFileContent: vi.fn(),
      downloadFile: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    sizePartCategoryApiMock: {
      queryTree: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      sort: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
    },
    sizePartApiMock: {
      queryPage: vi.fn(),
      queryMatrix: vi.fn(),
      saveBatch: vi.fn(),
      sort: vi.fn(),
      updateStatus: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
      fetchFileContent: vi.fn(),
      downloadFile: vi.fn(),
      downloadImportTemplate: vi.fn(),
      importExcel: vi.fn(),
      importRows: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    fileApiMock: {
      upload: vi.fn(),
      queryUrl: vi.fn(),
      download: vi.fn(),
    },
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    permState: {
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
      permissionsReady: true,
      administratorFlag: false,
    },
    formValidateState: {
      impl: async () => true as unknown,
    },
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30401' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('ant-design-vue');
  return {
    ...actual,
    message: {
      warning: messageWarningMock,
      success: messageSuccessMock,
      info: messageInfoMock,
      error: vi.fn(),
    },
    Modal: {
      confirm: modalConfirmMock,
    },
    theme: {
      useToken: () => ({
        token: {
          value: {
            colorBgContainer: '#fff',
            colorTextBase: '#000',
            colorPrimary: '#1677ff',
            colorBorderSecondary: '#f0f0f0',
            colorText: '#000',
            colorTextQuaternary: '#ccc',
            colorError: '#ff4d4f',
          },
        },
      }),
    },
  };
});

const revoked = VueRuntime.reactive(new Set<string>());
vi.mock('../../../../store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() {
      return permState.permissionsReady;
    },
    get administratorFlag() {
      return permState.administratorFlag;
    },
    get getToken() {
      return 'test-token';
    },
    hasPermission: (code: string) => !revoked.has(code) && (permState.administratorFlag || permState.permissions.has(code)),
    canViewField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      return !permState.hiddenFields.has(`${resource}.${field}`);
    },
    canEditField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      const key = `${resource}.${field}`;
      return !permState.hiddenFields.has(key) && !permState.readonlyFields.has(key);
    },
  }),
}));

vi.mock('../../../../store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: (code: string) => (code === 'product_unit' ? [{ dataValue: 'cm', dataLabel: 'cm', disabledFlag: false }] : []),
  }),
}));

const labelMock = vi.hoisted(() => ({ detail: vi.fn(), create: vi.fn(), update: vi.fn(), clear: vi.fn() }));
vi.mock('/@/api/business/product/label/label-api', () => ({ labelApi: labelMock }));
vi.mock('/@/views/business/product/label/components/barcode-picker.vue', () => ({ default: container('barcode-picker') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('row-settings') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('row-cell') }));
const extraMock = vi.hoisted(() => ({ enabled: false, save: vi.fn(), version: 1, alias: '旧值' }));
const scroll = vi.hoisted(() => ({ capture: vi.fn(), restore: vi.fn(), reset: vi.fn() }));
const companyDetail = vi.hoisted(() => vi.fn((_id: Id, open: () => unknown) => open()));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: { setup: () => () => null, methods: { detail: companyDetail } },
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/matrix-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/lib/axios', () => ({
  putRequest: extraMock.save,
  getRequest: async (path: string) => ({
    data: path.endsWith('/extensions')
      ? { revision: 42, fields: extraMock.enabled ? [{ field: { name: '别名', code: 'ext_1', kind: 'TEXT', required: true }, edit: true }] : [], appearance: { formHidden: [], hidden: [] } }
      : { rows: [
        { id: '801', version: extraMock.version, editable: true, extensions: { ext_1: [extraMock.alias] } },
        { id: '802', version: 2, editable: true }, { id: '803', version: 1, editable: true },
      ] },
  }),
}));
vi.mock('/@/components/business/design/field-input.vue', () => ({
  default: container('field-input'),
}));
vi.mock('../../../../lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('../../../../api/business/product/suit-part/suit-part-api', () => ({ productSuitPartApi: suitPartApiMock }));
vi.mock('../../../../api/business/product/craft/craft-api', () => ({
  productCraftCategoryApi: craftCategoryApiMock,
  productCraftApi: craftApiMock,
}));
vi.mock('../../../../api/business/product/size-part/size-part-api', () => ({
  productSizePartCategoryApi: sizePartCategoryApiMock,
  productSizePartApi: sizePartApiMock,
  productSizePartImportApi: {
    downloadTemplate: sizePartApiMock.downloadImportTemplate,
    importExcel: sizePartApiMock.importExcel,
    importRows: sizePartApiMock.importRows,
  },
}));
vi.mock('../../../../api/support/file-api', () => ({ fileApi: fileApiMock }));

vi.mock('../../../../components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    name: 'RecordPanel',
    props: ['open', 'title', 'saveChanges', 'dirty', 'busy'],
    emits: ['close', 'update:open'],
    setup(props, { slots, expose }) {
      expose({
        requestClose: async () => true,
        resetChanges: scroll.reset,
        captureScroll: scroll.capture,
      });
      return () =>
        props.open
          ? h('record-panel', { title: props.title, hasSave: Boolean(props.saveChanges) }, [
              slots.sections?.(),
              slots.extra?.(),
              slots.default?.(),
              slots.footer?.({ close: () => {} }),
            ])
          : null;
    },
  }),
}));

vi.mock('../../../../components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTable',
    props: ['columns', 'dataSource', 'loading'],
    setup(props, { slots }) {
      return () => h('record-table', { columns: props.columns, dataSource: props.dataSource }, slots.default?.());
    },
  }),
}));

vi.mock('../../../../components/support/table-operator/index.vue', () => ({
  default: defineComponent({
    name: 'TableOperator',
    props: ['modelValue', 'tableId'],
    emits: ['update:modelValue'],
    setup(props) {
      return () => h('table-operator', { tableId: props.tableId });
    },
  }),
}));

vi.mock('../../../../components/support/data-change-log/index.vue', () => ({
  default: defineComponent({
    name: 'DataChangeLog',
    props: ['targetDataId', 'businessType', 'queryPage'],
    setup(props) {
      return () => h('data-change-log', { targetDataId: props.targetDataId, businessType: props.businessType });
    },
  }),
}));

vi.mock('../../../../components/support/excel-import/ExcelImport.vue', () => ({
  default: defineComponent({
    name: 'ExcelImport',
    props: ['title', 'columns', 'api'],
    setup(props, { expose }) {
      expose({ open: vi.fn() });
      return () => h('excel-import', { title: props.title, columns: props.columns });
    },
  }),
}));

vi.mock('../../../../components/support/file-upload/index.vue', () => ({
  default: defineComponent({
    name: 'FileUpload',
    props: ['folder', 'subFolder', 'disabled', 'defaultFileList', 'contentReader'],
    emits: ['change', 'uploaded', 'pending'],
    setup(props) {
      return () =>
        h('file-upload', {
          folder: props.folder,
          subFolder: props.subFolder,
          disabled: props.disabled,
        });
    },
  }),
}));

vi.mock('../../../../components/support/file-preview-modal/index.vue', () => ({
  default: defineComponent({
    name: 'FilePreviewModal',
    props: ['contentReader'],
    setup(_, { expose }) {
      expose({ showPreview: vi.fn(), close: vi.fn() });
      return () => h('file-preview-modal');
    },
  }),
}));

vi.mock('../../../../components/framework/enum-select/index.vue', () => ({
  default: defineComponent({
    name: 'EnumSelect',
    props: ['value', 'enumName', 'options', 'disabled'],
    emits: ['update:value', 'change'],
    setup(props) {
      return () => h('enum-select', { value: props.value, enumName: props.enumName });
    },
  }),
}));

vi.mock('../../../../components/framework/enum-tag/index.vue', () => ({
  default: defineComponent({
    name: 'EnumTag',
    props: ['enumName', 'value'],
    setup(props) {
      return () => h('enum-tag', { enumName: props.enumName, value: props.value });
    },
  }),
}));

vi.mock('../../../../components/system/common-select/index.vue', () => ({
  default: defineComponent({
    name: 'CommonSelect',
    props: ['type', 'value', 'disabled'],
    emits: ['update:value'],
    setup(props) {
      return () => h('common-select', { type: props.type, value: props.value });
    },
  }),
}));

vi.mock('../../../../components/business/archive-summary.vue', () => ({
  default: defineComponent({
    name: 'ArchiveSummary',
    props: ['fields'],
    setup(props) {
      return () => h('archive-summary', { fields: props.fields });
    },
  }),
}));

vi.mock('../../../../components/business/archive-tab-bar.vue', () => ({
  default: defineComponent({
    name: 'ArchiveTabBar',
    props: ['tabs', 'modelValue'],
    emits: ['update:modelValue'],
    setup(props) {
      return () => h('archive-tab-bar', { tabs: props.tabs });
    },
  }),
}));

function ok<T>(data: T): ResponseModel<T> {
  return { code: 0, msg: 'ok', data } as ResponseModel<T>;
}

function pageOk<T>(list: T[]): ResponseModel<PageResultModel<T>> {
  return ok({ list, total: list.length, pageNum: 1, pageSize: 20, pages: 1 } as PageResultModel<T>);
}

const activeApps: Array<{ unmount: () => void }> = [];

function mountComponent(comp: unknown, props: Record<string, unknown> = {}) {
  const root = node('root');
  const app = renderer.createApp(comp as never, props);
  const stubTags = [
    'a-card',
    'a-row',
    'a-col',
    'a-form-item',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-checkbox',
    'a-date-picker',
    'a-popconfirm',
    'a-qrcode',
    'a-select',
    'a-auto-complete',
    'a-tree',
    'a-tree-select',
    'a-space',
    'a-button',
    'a-alert',
    'a-spin',
    'a-skeleton',
    'a-tag',
    'a-table',
    'a-empty',
    'a-result',
    'a-modal',
    'a-pagination',
  ];
  stubTags.forEach((tag) => app.component(tag, container(tag)));
  app.component(
    'a-form',
    defineComponent({
      inheritAttrs: false,
      setup(_props, { slots, attrs, expose }) {
        expose({
          validate: () => formValidateState.impl(),
          validateFields: () => formValidateState.impl(),
          clearValidate: () => {},
        });
        return () => h('a-form', attrs, slots.default?.());
      },
    })
  );
  const vm = app.mount(root) as unknown as Record<string, unknown>;
  activeApps.push(app);
  return { root, vm, app };
}

function findNodes(root: TestNode, predicate: (item: TestNode) => boolean): TestNode[] {
  return all(root).filter(predicate);
}

let createObjectUrlSpy: { mockRestore: () => void };
let revokeObjectUrlSpy: { mockRestore: () => void };
let blobUrlSeq = 0;

beforeEach(() => {
  vi.clearAllMocks();
  revoked.clear();
  extraMock.enabled = false;
  extraMock.version = 1;
  extraMock.alias = '旧值';
  scroll.capture.mockReturnValue(scroll.restore);
  blobUrlSeq = 0;
  advanceSession();
  unbindTabSession();
  permState.permissions = new Set([
    'product:suitPart:query',
    'product:suitPart:create',
    'product:suitPart:update',
    'product:suitPart:delete',
    'product:suitPart:export',
    'product:suitPart:logQuery',
    'product:craftCategory:query',
    'product:craftCategory:create',
    'product:craftCategory:update',
    'product:craftCategory:delete',
    'product:craftCategory:sort',
    'product:craftCategory:move',
    'product:craft:query',
    'product:craft:create',
    'product:craft:update',
    'product:craft:delete',
    'product:craft:export',
    'product:craft:logQuery',
    'product:sizePartCategory:query',
    'product:sizePartCategory:create',
    'product:sizePartCategory:update',
    'product:sizePartCategory:delete',
    'product:sizePartCategory:sort',
    'product:sizePartCategory:move',
    'product:sizePart:query',
    'product:sizePart:create',
    'product:sizePart:update',
    'product:sizePart:delete',
    'product:sizePart:enable',
    'product:sizePart:disable',
    'product:sizePart:sort',
    'product:sizePart:move',
    'product:sizePart:import',
    'product:sizePart:export',
    'product:sizePart:logQuery',
    'product:sizeGroup:query',
    'support:file:upload',
  ]);
  permState.hiddenFields = new Set();
  permState.readonlyFields = new Set();
  permState.permissionsReady = true;
  permState.administratorFlag = false;
  formValidateState.impl = async () => true;

  createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test-${++blobUrlSeq}`);
  revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  while (activeApps.length) {
    activeApps.pop()?.unmount();
  }
  createObjectUrlSpy.mockRestore();
  revokeObjectUrlSpy.mockRestore();
  vi.restoreAllMocks();
});

it('打印单保存后带回单号、明细主键和最新版本，第二次保存只更新同一单据', async () => {
  for (const key of ['label:query', 'label:add', 'label:update', 'label:clear', 'barcode:query', 'item:query', 'item:queryFormalItem']) {
    permState.permissions.add('product:' + key);
  }
  const sheet = {
    id: '801', number: 'DY-001', date: '2026-12-29', version: 3, approved: false,
    lines: [{ id: '80001', skuId: '888', quantity: 3 }],
  };
  labelMock.create.mockResolvedValueOnce(ok(sheet.id));
  labelMock.update.mockResolvedValueOnce(ok(undefined));
  labelMock.detail.mockResolvedValueOnce(ok(sheet)).mockResolvedValueOnce(ok({
    ...sheet, version: 7, lines: [{ ...sheet.lines[0], quantity: 10 }],
  }));
  const saved = vi.fn();
  const { vm, root } = mountComponent(LabelForm, { onReloadList: saved });
  await (vm.showModal as () => Promise<void>)();
  await settle();
  findNodes(root, (n) => n.type === 'barcode-picker')[0].props.onChoose([{ skuId: '888', skuVersion: 1, quantity: 3 }]);
  await settle();
  await click(root, '保存');
  expect(vm.open).toBe(true);
  expect(saved).toHaveBeenLastCalledWith('801');
  expect(findNodes(root, (n) => n.type === 'record-panel')[0].props.title).toBe('DY-001');
  const line = () => findNodes(root, (n) => n.type === 'record-table')[0].props.dataSource[0];
  expect(line()).toMatchObject({ id: '80001', quantity: 3 });
  line().quantity = 10;
  await settle();
  await click(root, '保存');
  expect(labelMock.create).toHaveBeenCalledOnce();
  expect(labelMock.update).toHaveBeenCalledWith({ id: '801', version: 3, lines: [{ id: '80001', quantity: 10 }] });
  expect(saved).toHaveBeenCalledTimes(2);
  expect(line()).toMatchObject({ id: '80001', quantity: 10 });
  expect(vm.open).toBe(true);
  labelMock.clear.mockResolvedValueOnce(ok(undefined));
  labelMock.detail.mockResolvedValueOnce(ok({ ...sheet, version: 8, lines: [{ ...sheet.lines[0], quantity: 0 }] }));
  const clear = findNodes(root, (n) => n.type === 'a-popconfirm' && content(n).includes('清量'))[0];
  await clear.props.onConfirm();
  await settle();
  expect(labelMock.clear).toHaveBeenCalledWith({ id: '801', version: 7 });
  expect(vm.open).toBe(true);
  expect(line()).toMatchObject({ id: '80001', quantity: 0 });
});

describe('产品档案工具栏按已勾选记录办理', () => {
  const records = ['甲', '乙', '丙'].map((name, index) => ({
    id: '900719925474099' + index, version: index + 1, name, status: 1, categoryId: '401',
  }));
  const [a, b, c] = records;
  const cases = [
    ['套装部位', ProductSuitPartList, suitPartApiMock],
    ['工艺说明', ProductCraftList, craftApiMock],
    ['尺寸部位', ProductSizePartList, sizePartApiMock],
  ] as const;
  async function openList(component: unknown, api: (typeof cases)[number][2]) {
    craftCategoryApiMock.queryTree.mockResolvedValue(ok([]));
    sizePartCategoryApiMock.queryTree.mockResolvedValue(ok([]));
    api.queryPage.mockResolvedValue(pageOk(records));
    api.remove.mockResolvedValue(ok(undefined));
    if ('queryDetail' in api) api.queryDetail.mockImplementation((id: Id) => Promise.resolve(ok(records.find((row) => row.id === id))));
    const { root, vm } = mountComponent(component);
    await settle();
    const table = () => findNodes(root, (n) => n.type === 'record-table')[0].props;
    const check = async (...keys: Id[]) => { table().rowSelection.onChange(keys); await settle(); };
    const button = (label: string) => findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === label).at(-1)!.props;
    table().customRow(a).onClick({ detail: 1, target: {} });
    await settle();
    await check(b.id);
    return { root, vm, check, table, button };
  }

  it.each(cases)('%s 详情与联动使用同一主键，勾选多条不能退回定位行', async (_name, component, api) => {
    const { root, button, check, table } = await openList(component, api);
    await check(b.id, c.id);
    expect(button('详情').disabled).toBe(true);
    await button('详情').onClick();
    expect(companyDetail).not.toHaveBeenCalled();
    await check(b.id);
    await click(root, '详情');
    expect(companyDetail).toHaveBeenCalledExactlyOnceWith(b.id, expect.any(Function));
    if ('queryDetail' in api) expect(api.queryDetail).toHaveBeenCalledWith(b.id);
    else expect(findNodes(root, (n) => n.type === 'record-panel').at(-1)?.props.title).toContain(b.name);
    table().customRow(c).onDblclick({ target: {} });
    await settle();
    if ('queryDetail' in api) expect(api.queryDetail).toHaveBeenLastCalledWith(c.id);
    else expect(findNodes(root, (n) => n.type === 'record-panel').at(-1)?.props.title).toContain(c.name);
    expect(companyDetail).toHaveBeenCalledOnce();
  });

  it.each(cases)('%s 删除前重新校验选择，过期确认不生效，重复确认只提交一次', async (_name, component, api) => {
    const { button, check } = await openList(component, api);
    const destroy = vi.fn();
    modalConfirmMock.mockReturnValueOnce({ destroy });
    button('删除').onClick();
    const initial = modalConfirmMock.mock.calls[0][0];
    expect(initial.content).toContain(b.name);
    await check(c.id);
    expect(destroy).toHaveBeenCalledOnce();
    await initial.onOk();
    expect(api.remove).not.toHaveBeenCalled();
    button('删除').onClick();
    const next = modalConfirmMock.mock.calls[1][0];
    await Promise.all([next.onOk(), next.onOk()]);
    expect(api.remove).toHaveBeenCalledExactlyOnceWith({ items: [{ id: c.id, version: c.version }] });
  });

  it('工艺说明在确认时撤销删除权，旧确认不能继续', async () => {
    const { button } = await openList(ProductCraftList, craftApiMock);
    button('删除').onClick();
    const initial = modalConfirmMock.mock.calls[0][0];
    revoked.add('product:craft:delete');
    await initial.onOk();
    expect(craftApiMock.remove).not.toHaveBeenCalled();
  });

  it('尺寸部位汇总批量停用核对记录数量，过期会话不能继续', async () => {
    const { button, check } = await openList(ProductSizePartList, sizePartApiMock);
    await check(b.id, c.id);
    button('停用').onClick();
    const initial = modalConfirmMock.mock.calls[0][0];
    expect(initial.title).toContain('2 条');
    expect(initial.content).toContain('乙、丙');
    advanceSession();
    await initial.onOk();
    expect(sizePartApiMock.updateStatus).not.toHaveBeenCalled();
  });

  it('尺寸部位停用只提交勾选的已启用行和对应版本', async () => {
    sizePartApiMock.updateStatus.mockResolvedValue(ok(undefined));
    const { button } = await openList(ProductSizePartList, sizePartApiMock);
    button('停用').onClick();
    const pending = modalConfirmMock.mock.calls[0][0];
    expect(sizePartApiMock.updateStatus).not.toHaveBeenCalled();
    await pending.onOk();
    expect(sizePartApiMock.updateStatus).toHaveBeenCalledExactlyOnceWith({ items: [{ id: b.id, version: b.version }], status: 0 });
  });

  it('刷新失败后不能打开、删除上一页的旧目标', async () => {
    const { button, vm } = await openList(ProductSuitPartList, suitPartApiMock);
    suitPartApiMock.queryPage.mockRejectedValueOnce(new Error('查询失败'));
    await (vm.queryPage as () => Promise<void>)();
    await settle();
    for (const label of ['详情', '删除']) {
      expect(button(label).disabled).toBe(true);
      await button(label).onClick();
    }
    expect(companyDetail).not.toHaveBeenCalled();
    expect(modalConfirmMock).not.toHaveBeenCalled();
  });

  it('尺寸部位移动不得沿用旧分类或失效选区的确认', async () => {
    const { vm, check } = await openList(ProductSizePartList, sizePartApiMock);
    vm.categoryTree = ['401', '402', '403'].map((id, index) => ({ id, version: 3, sizeGroupId: '50' + index }));
    const open = vm.openMoveModal as (targets: ProductSizePartVO[]) => Promise<void>;
    const submit = vm.handleConfirmMove as () => Promise<void>;
    await open([a]);
    expect(vm.moveSourceRows).toEqual([]);
    await open([b]);
    vm.moveTargetCategoryId = '402';
    await submit();
    const first = modalConfirmMock.mock.calls[0][0];
    vm.moveTargetCategoryId = '403';
    await first.onOk();
    expect(sizePartApiMock.move).not.toHaveBeenCalled();
    await submit();
    const second = modalConfirmMock.mock.calls[1][0];
    await check(c.id);
    await second.onOk();
    expect(sizePartApiMock.move).not.toHaveBeenCalled();
    expect(vm.moveSourceRows).toEqual([]);
  });
});

describe('CommonSelect 产品基础 3 档案下拉加载器', () => {
  it('productSuitPart、productCraft 与 productSizePart 正确透传参数并保留长字符串主键', async () => {
    const suitRows = [{ value: '90071992547410001', label: 'SP001 · 上衣' }];
    suitPartApiMock.queryOptions.mockResolvedValueOnce(ok(suitRows));
    expect(await COMMON_SELECT_LOADER_MAP.productSuitPart()).toBe(suitRows);
    expect(suitPartApiMock.queryOptions).toHaveBeenCalledOnce();

    const craftRows = [{ value: '90071992547410002', label: 'CR001 · 压胶工艺' }];
    craftApiMock.queryOptions.mockResolvedValueOnce(ok(craftRows));
    expect(await COMMON_SELECT_LOADER_MAP.productCraft()).toBe(craftRows);
    expect(craftApiMock.queryOptions).toHaveBeenCalledOnce();

    const sizePartRows = [{ value: '90071992547410003', label: 'ZP001 · 衣长' }];
    sizePartApiMock.queryOptions.mockResolvedValueOnce(ok(sizePartRows));
    expect(await COMMON_SELECT_LOADER_MAP.productSizePart()).toBe(sizePartRows);
    expect(sizePartApiMock.queryOptions).toHaveBeenLastCalledWith(undefined);

    sizePartApiMock.queryOptions.mockResolvedValueOnce(ok(sizePartRows));
    expect(await COMMON_SELECT_LOADER_MAP.productSizePart({ categoryId: '90071992547410999' as Id })).toBe(sizePartRows);
    expect(sizePartApiMock.queryOptions).toHaveBeenLastCalledWith({ categoryId: '90071992547410999' });
  });
});

describe('套装部位档案：全字段权限四态、自动发号、授权改码与带版本删除', () => {
  it('列表遵守未加载/无查看权裁剪列，且无权字段不能被列变更恢复', async () => {
    permState.permissionsReady = false;
    suitPartApiMock.queryPage.mockResolvedValue(pageOk<ProductSuitPartVO>([]));
    const { vm } = mountComponent(ProductSuitPartList);
    await settle();
    expect((vm.columns as unknown[]).length).toBe(0);

    permState.permissionsReady = true;
    permState.hiddenFields.add('productSuitPart.nameJa');
    permState.hiddenFields.add('productSuitPart.remark');
    const { vm: vm2 } = mountComponent(ProductSuitPartList);
    await settle();
    const visibleKeys = (vm2.columns as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
    expect(visibleKeys).toContain('code');
    expect(visibleKeys).toContain('name');
    expect(visibleKeys).not.toContain('nameJa');
    expect(visibleKeys).not.toContain('remark');
  });

  it('新建缺必填名称修改权阻止打开；新建留空 code 交由后端发 SP 码且不自动复制中文到四语种；授权后编辑自动编码仅提差异与主动清空', async () => {
    permState.readonlyFields.add('productSuitPart.name');
    const { root, vm } = mountComponent(ProductSuitPartForm);
    await (vm.showCreate as () => Promise<void>)();
    expect(vm.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('名称'));

    permState.readonlyFields.clear();
    permState.readonlyFields.add('productSuitPart.nameEn');
    suitPartApiMock.create.mockResolvedValueOnce(ok('10001' as Id));
    await (vm.showCreate as () => Promise<void>)();
    expect(vm.open).toBe(true);
    const draft = vm.draft as Record<string, unknown>;
    draft.name = '上衣';
    draft.code = '   ';
    // 编辑已生成编码，提交新编码但不回传来源标记，主动清空 remark 显式提交 null，只读 nameEn 不提交
    const detail: ProductSuitPartVO = {
      id: '10001' as Id,
      version: 3,
      code: 'SP2026122400000001',
      autoCode: 1,
      name: '上衣',
      nameEn: 'Top',
      remark: '旧备注',
    };
    suitPartApiMock.queryDetail.mockResolvedValueOnce(ok(detail))
      .mockResolvedValueOnce(ok({ ...detail, code: '001-自定义A', remark: null, version: 8 }));
    suitPartApiMock.update.mockResolvedValueOnce(ok(undefined));
    expect(await (vm.handleSave as () => Promise<boolean>)()).toBe(true);
    expect(suitPartApiMock.create).toHaveBeenCalledWith({ name: '上衣' });
    expect(suitPartApiMock.queryDetail).toHaveBeenCalledWith('10001');
    expect(vm.open).toBe(true);
    expect(vm.original).toMatchObject({ id: '10001', version: 3 });
    expect(vm.draft).toMatchObject({ code: 'SP2026122400000001' });
    expect(scroll.restore).toHaveBeenCalledOnce();
    await settle();
    const editDraft = vm.draft as Record<string, unknown>;
    expect(findNodes(root, (n) => n.type === 'a-input' && n.props.placeholder === '请输入套装部位编码')[0]?.props.disabled).toBe(false);
    editDraft.code = '001-自定义A';
    editDraft.nameEn = 'IllegalChange';
    editDraft.remark = '';
    vm.activeTab = '变更记录';
    await settle();
    expect(await (vm.handleSave as () => Promise<boolean>)()).toBe(true);
    expect(vm.open).toBe(true);
    expect(vm.activeTab).toBe('变更记录');
    expect(vm.original).toMatchObject({ id: '10001', version: 8 });
    expect(scroll.restore).toHaveBeenCalledTimes(2);
    expect(suitPartApiMock.create).toHaveBeenCalledOnce();
    expect(suitPartApiMock.update).toHaveBeenCalledWith({
      id: '10001',
      version: 3,
      code: '001-自定义A',
      remark: null,
    });
  });

  it.each(['缺少主键', '回读失败', '主键不符', '撤销查询权'])('新建已落库但%s时停留并防止重复创建', async (reason) => {
    const { vm, root } = mountComponent(ProductSuitPartForm);
    suitPartApiMock.create.mockImplementationOnce(async () => {
      if (reason === '撤销查询权') revoked.add('product:suitPart:query');
      return ok(reason === '缺少主键' ? undefined : '708');
    });
    if (reason === '回读失败') suitPartApiMock.queryDetail.mockRejectedValueOnce(new Error('读取失败'));
    if (reason === '主键不符') suitPartApiMock.queryDetail.mockResolvedValueOnce(ok({ id: '709', name: '其他档案', version: 1 }));
    await (vm.showCreate as () => Promise<void>)();
    (vm.draft as { name: string }).name = '新建部位';
    const submit = vm.handleSave as () => Promise<boolean>;
    expect(await submit()).toBe(false);
    expect(vm.open).toBe(true);
    expect(vm.draft).toEqual({});
    expect(vm.original).toBeNull();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(all(root).find((n) => n.type === 'record-panel')?.props.hasSave).toBe(false);
    expect(await submit()).toBe(false);
    expect(suitPartApiMock.create).toHaveBeenCalledOnce();
    if (reason === '缺少主键' || reason === '撤销查询权') expect(suitPartApiMock.queryDetail).not.toHaveBeenCalled();
  });

  it('新建成功后无修改权限，原窗转为只读，重复保存不会再新增', async () => {
    revoked.add('product:suitPart:update');
    const { root, vm } = mountComponent(ProductSuitPartForm);
    suitPartApiMock.create.mockResolvedValueOnce(ok('710'));
    suitPartApiMock.queryDetail.mockResolvedValueOnce(ok({ id: '710', version: 1, name: '只读部位' }));
    await (vm.showCreate as () => Promise<void>)();
    (vm.draft as { name: string }).name = '只读部位';
    const submit = vm.handleSave as () => Promise<boolean>;
    expect(await submit()).toBe(true);
    expect(vm.original).toMatchObject({ id: '710', version: 1 });
    expect(all(root).find((n) => n.type === 'record-panel')?.props.hasSave).toBe(false);
    expect(await submit()).toBe(false);
    expect(suitPartApiMock.create).toHaveBeenCalledOnce();
    expect(suitPartApiMock.update).not.toHaveBeenCalled();
  });

  it('套装部位编码只读时保留原有自动编号，其他字段仍可修改', async () => {
    permState.readonlyFields.add('productSuitPart.code');
    const { root, vm } = mountComponent(ProductSuitPartForm);
    suitPartApiMock.queryDetail.mockResolvedValueOnce(ok({ id: '10003', version: 4, code: 'SP0003', autoCode: 1, name: '上衣' }))
      .mockResolvedValueOnce(ok({ id: '10003', version: 5, code: 'SP0003', autoCode: 1, name: '上装' }));
    suitPartApiMock.update.mockResolvedValueOnce(ok(undefined));
    await (vm.showDetail as (id: Id) => Promise<void>)('10003' as Id);
    await settle();
    expect(findNodes(root, (n) => n.type === 'a-input' && n.props.placeholder === '请输入套装部位编码')[0]?.props.disabled).toBe(true);
    const draft = vm.draft as Record<string, unknown>;
    draft.code = '不可提交';
    draft.name = '上装';
    await (vm.handleSave as () => Promise<boolean>)();
    expect(suitPartApiMock.update).toHaveBeenCalledWith({ id: '10003', version: 4, name: '上装' });
  });

  it('套装部位列表删除传 items[{ id, version }] 且导出透传当前查询条件', async () => {
    const row: ProductSuitPartVO = { id: '10002' as Id, version: 4, code: 'SP002', name: '裤子' };
    suitPartApiMock.queryPage.mockResolvedValue(pageOk([row]));
    suitPartApiMock.remove.mockResolvedValue(ok(undefined));
    suitPartApiMock.exportExcel.mockResolvedValue(undefined);
    const { vm } = mountComponent(ProductSuitPartList);
    await settle();
    (vm.query as Record<string, unknown>).name = '裤';
    await (vm.handleExportExcel as () => Promise<void>)();
    expect(suitPartApiMock.exportExcel).toHaveBeenCalledWith(expect.objectContaining({ name: '裤' }));
  });
});

describe('工艺说明：受保护文件流式预览、ObjectURL 释放与左树调序', () => {
  it.each([true, false])('双击分类按操作权进入可改或只读状态，修改权 %s', async (editable) => {
    if (!editable) permState.permissions.delete('product:craftCategory:update');
    craftCategoryApiMock.queryTree.mockResolvedValueOnce(ok([{ id: '301' as Id, version: 1, code: 'CF01', autoCode: 1, name: '车缝' }]));
    const { root } = mountComponent(ProductCraftCategoryTree, { selectedId: '301' as Id });
    await settle();
    const tree = findNodes(root, (node) => node.type === 'a-tree')[0];
    const codeInput = () => findNodes(root, (node) => node.type === 'a-input' && node.props.placeholder === '请输入分类编码')[0];
    tree.props.onDblclick({}, { key: '302' });
    expect(codeInput()).toBeUndefined();
    tree.props.onDblclick({}, { key: '301' });
    await settle();
    expect(codeInput().props.disabled).toBe(!editable);
  });

  it('列表首图与详情多图统一经受控流读取 Blob，关闭与卸载时严格 revokeObjectURL，显式清空图片提交空数组', async () => {
    const sampleBlob = new Blob(['fake-image'], { type: 'image/png' });
    craftApiMock.fetchFileContent.mockResolvedValue(sampleBlob);
    craftCategoryApiMock.queryTree.mockResolvedValue(ok<ProductCraftCategoryVO[]>([]));
    craftApiMock.queryPage.mockResolvedValue(
      pageOk<ProductCraftVO>([
        {
          id: '20001' as Id,
          version: 1,
          categoryId: '201' as Id,
          code: 'CR001',
          name: '拷边工艺',
          imageFileIds: ['9001' as Id],
          imageFiles: [{ id: '9001' as Id, fileName: 'craft.png', fileType: 'png' }],
        },
      ])
    );

    const { vm: listVm, app: listApp } = mountComponent(ProductCraftList);
    await settle();
    expect(craftApiMock.fetchFileContent).toHaveBeenCalledWith('9001');
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect((listVm.thumbUrls as Record<string, string>)['9001']).toBe('blob:test-1');

    listApp.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1');

    // 详情表单加载受控图并验证 folder=15, subFolder=craft 及显式清空提交 []
    craftApiMock.queryDetail.mockResolvedValueOnce(
      ok<ProductCraftVO>({
        id: '20001' as Id,
        version: 2,
        categoryId: '201' as Id,
        code: 'CR001',
        name: '拷边工艺',
        imageFileIds: ['9001' as Id],
        imageFiles: [{ id: '9001' as Id, fileName: 'craft.png', fileType: 'png' }],
        attachmentFileIds: ['9002' as Id],
        attachmentFiles: [{ id: '9002' as Id, fileName: 'spec.pdf', fileType: 'pdf' }],
      })
    );
    craftApiMock.update.mockResolvedValueOnce(ok(undefined));
    craftApiMock.queryDetail.mockResolvedValueOnce(ok({
      id: '20001', categoryId: '201', version: 3, name: '拷边工艺', code: 'CR001', imageFileIds: [], attachmentFileIds: ['9002'],
    }));
    const { root: formRoot, vm: formVm } = mountComponent(ProductCraftForm, { categoryTree: [] });
    await (formVm.showDetail as (id: Id) => Promise<void>)('20001' as Id);
    await settle();

    const uploadEls = findNodes(formRoot, (n) => n.type === 'file-upload');
    expect(uploadEls.length).toBeGreaterThanOrEqual(2);
    expect(uploadEls[0].props.folder).toBe(FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value);
    expect(uploadEls[0].props.subFolder).toBe(PRODUCT_TECH_ARCHIVE_SUBFOLDER.CRAFT);
    expect((formVm.imageBlobUrls as Record<string, string>)['9001']).toBe('blob:test-2');

    // 显式清空图片 -> 立即释放旧 ObjectURL 且保存提交 imageFileIds: []
    (formVm.handleImagesChange as (files: unknown[]) => void)([]);
    await settle();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-2');
    expect(await (formVm.handleSave as () => Promise<boolean>)()).toBe(true);
    expect(formVm.open).toBe(true);
    expect(formVm.original).toMatchObject({ version: 3, attachmentFileIds: ['9002'] });
    expect(craftApiMock.update).toHaveBeenCalledWith({
      id: '20001',
      version: 2,
      imageFileIds: [],
    });
  });

  it('工艺说明分类树同级调序调用 sort 接口并传 version', async () => {
    craftCategoryApiMock.queryTree.mockResolvedValue(
      ok<ProductCraftCategoryVO[]>([
        { id: '301' as Id, version: 1, parentId: '0' as Id, code: 'CF01', name: '车缝' },
        { id: '302' as Id, version: 2, parentId: '0' as Id, code: 'CF02', name: '整烫' },
      ])
    );
    craftCategoryApiMock.sort.mockResolvedValueOnce(ok(undefined));
    const { vm } = mountComponent(ProductCraftCategoryTree, { selectedId: '302' as Id });
    await settle();
    await (vm.handleMoveOrder as (dir: 'UP' | 'DOWN') => Promise<void>)('UP');
    expect(craftCategoryApiMock.sort).toHaveBeenCalledWith({ id: '302', version: 2, direction: 'UP' });
  });
});

it.each([
  { title: '移动工艺说明分类', tree: ProductCraftCategoryTree, api: craftCategoryApiMock },
  { title: '移动尺寸部位分类', tree: ProductSizePartCategoryTree, api: sizePartCategoryApiMock },
])('$title 成功后保留窗口，继续修改使用树中实际版本，旧版本回读禁止再次提交', async ({ title, tree, api }) => {
  const parent = { id: '301', version: 1, parentId: '0', name: '上级' };
  const original = { id: '302', version: 2, parentId: '0', name: '细项' };
  const child = { ...original, parentId: '301', version: 7 };
  api.queryTree.mockResolvedValueOnce(ok([parent, original]))
    .mockResolvedValueOnce(ok([{ ...parent, children: [child] }]))
    .mockResolvedValueOnce(ok([parent, { ...child, parentId: '0' }]));
  api.move.mockResolvedValue(ok(undefined));
  const { root } = mountComponent(tree, { selectedId: '302' });
  await settle();
  await click(root, '移动');
  const modal = () => findNodes(root, (n) => n.type === 'a-modal' && n.props.title === title)[0];
  const change = async (id: string) => {
    findNodes(modal(), (n) => n.type === 'a-tree-select')[0].props['onUpdate:value'](id);
    await settle();
    await click(modal(), '确定');
  };
  await change('301');
  expect(modal().props.open).toBe(true);
  expect(api.move).toHaveBeenCalledWith({ id: '302', version: 2, targetParentId: '301' });
  expect(findNodes(modal(), (n) => content(n).trim() === '确定' && n.type === 'a-button')[0].props.disabled).toBe(true);
  await change('0');
  expect(api.move).toHaveBeenLastCalledWith({ id: '302', version: 7, targetParentId: '0' });
  expect(modal().props.open).toBe(true);
  expect(findNodes(modal(), (n) => n.type === 'a-alert')[0].props.message).toContain('已移动');
  expect(findNodes(modal(), (n) => n.type === 'a-tree-select')).toHaveLength(0);
});

it('新建工艺说明分类只按返回主键定位树中子项，允许在原窗继续修改', async () => {
  const id = '90071992547409999';
  const category = { id, parentId: '321', name: '包边', version: 2, code: 'GY-03', sortOrder: 3 };
  const tree = [{ id: '321', version: 5, name: '工艺', children: [category] }];
  craftCategoryApiMock.create.mockResolvedValueOnce(ok(id));
  craftCategoryApiMock.queryTree.mockResolvedValueOnce(ok(tree))
    .mockResolvedValueOnce(ok([{ ...tree[0], children: [{ ...category, version: 8, name: '滚边' }] }]));
  craftCategoryApiMock.update.mockResolvedValueOnce(ok(undefined));
  const changed = vi.fn();
  const { vm } = mountComponent(ProductCraftCategoryForm, { treeNodes: tree, onReloadTree: changed });
  await (vm.showCreate as (parent: Id) => Promise<void>)('321');
  const save = vm.handleSave as () => Promise<boolean>;
  (vm.draft as { name: string }).name = '包边';
  expect(await save()).toBe(true);
  expect(changed).toHaveBeenCalledWith(tree);
  expect(vm.open).toBe(true);
  expect(vm.draft).toMatchObject({ code: 'GY-03', name: '包边' });
  (vm.draft as { name: string }).name = '滚边';
  expect(await save()).toBe(true);
  expect(craftCategoryApiMock.create).toHaveBeenCalledOnce();
  expect(craftCategoryApiMock.update).toHaveBeenCalledWith({ id, version: 2, name: '滚边' });
});

describe('尺寸部位分类表单：正背面图防互反、粘贴上传与换尺码组二次确认', () => {
  it('正背面图分别映射到 frontImageFileId / backImageFileId，更换尺码组弹出二次确认且不泄露无权原值', async () => {
    const sampleBlob = new Blob(['img'], { type: 'image/png' });
    sizePartApiMock.fetchFileContent.mockResolvedValue(sampleBlob);
    sizePartCategoryApiMock.update.mockResolvedValue(ok(undefined));
    permState.hiddenFields.add('productSizePartCategory.baseSizeId');

    const category: ProductSizePartCategoryVO = {
      id: '401' as Id,
      version: 5,
      parentId: '0' as Id,
      code: 'ZC01',
      name: '上装尺寸',
      sizeGroupId: '501' as Id,
      sizeGroupName: '成人常规组',
      baseSizeId: '601' as Id,
      baseSizeName: 'L码敏感原值',
      frontImageFileId: '701' as Id,
      backImageFileId: '702' as Id,
    };

    sizePartCategoryApiMock.queryTree.mockResolvedValueOnce(ok([
      { ...category, version: 7, sizeGroupId: '502', backImageFileId: '703' },
    ]));
    const { vm } = mountComponent(ProductSizePartCategoryForm, { treeNodes: [category] });
    await (vm.showEdit as (n: ProductSizePartCategoryVO) => Promise<void>)(category);
    await settle();

    // 校验正背面严格对应，不互反
    const draft = vm.draft as Record<string, unknown>;
    expect(draft.frontImageFileId).toBe('701');
    expect(draft.backImageFileId).toBe('702');
    expect(vm.frontBlobUrl).toBe('blob:test-1');
    expect(vm.backBlobUrl).toBe('blob:test-2');

    // Ctrl+V 粘贴上传背面图 -> folder=15, subFolder='size-part'，不覆盖正面图
    fileApiMock.upload.mockResolvedValueOnce(ok({ id: '703' as Id, fileName: 'back-new.png' }));
    const mockFile = new File(['abc'], 'paste.png', { type: 'image/png' });
    await (vm.handlePasteImage as (slot: 'front' | 'back', e: ClipboardEvent) => Promise<void>)('back', {
      preventDefault: vi.fn(),
      clipboardData: { items: [{ type: 'image/png', getAsFile: () => mockFile }] },
    } as unknown as ClipboardEvent);
    expect(fileApiMock.upload).toHaveBeenCalledWith(
      expect.any(FormData),
      FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value,
      PRODUCT_TECH_ARCHIVE_SUBFOLDER.SIZE_PART,
      '401'
    );
    expect(draft.frontImageFileId).toBe('701');
    expect(draft.backImageFileId).toBe('703');

    // 更换尺码组触发二次确认，且确认框不包含无权查看的 baseSizeName
    draft.sizeGroupId = '502' as Id;
    modalConfirmMock.mockImplementationOnce((cfg: { title: string; content: string; onOk?: () => void }) => {
      expect(cfg.content).not.toContain('L码敏感原值');
      cfg.onOk?.();
    });
    expect(await (vm.handleSave as () => Promise<boolean>)()).toBe(true);
    expect(vm.open).toBe(true);
    expect(vm.draft).toMatchObject({ sizeGroupId: '502', backImageFileId: '703' });
    expect(modalConfirmMock).toHaveBeenCalledOnce();
    expect(sizePartCategoryApiMock.update).toHaveBeenCalledWith({
      id: '401',
      version: 5,
      sizeGroupId: '502',
      backImageFileId: '703',
    });

    // 关闭时释放全部 ObjectURL
    (vm.close as () => void)();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
});

describe('尺寸部位档案：双视图、双删除语义、decimal.js 生成尺寸与整分类原子差异保存', () => {
  const sampleMatrixData: ProductSizePartMatrixVO = {
    category: {
      id: '401' as Id,
      version: 9,
      code: 'ZC01',
      name: '上装',
      sizeGroupId: '501' as Id,
      sizeGroupName: 'S-M-L',
      baseSizeId: '602' as Id,
      detailSkipFlag: 0,
    },
    sizes: [
      { sizeId: '601' as Id, code: 'S', name: 'S', sortOrder: 1 },
      { sizeId: '602' as Id, code: 'M', name: 'M', sortOrder: 2 },
      { sizeId: '603' as Id, code: 'L', name: 'L', sortOrder: 3 },
    ],
    rows: [
      {
        id: '801' as Id,
        version: 1,
        categoryId: '401' as Id,
        code: 'ZP01',
        autoCode: 1,
        name: '衣长',
        unit: 'cm',
        positiveError: '0.5000',
        negativeError: '-0.5000',
        preSkipRule: '1.2500',
        nextSkipRule: '1.5000',
        locationRemark: '后领中量至下摆',
        status: 1,
        sortOrder: 1,
        sizeValues: [
          { sizeId: '601' as Id, sizeValue: null, skipValue: '1.1000' },
          { sizeId: '602' as Id, sizeValue: '70.1234', skipValue: null },
          { sizeId: '603' as Id, sizeValue: null, skipValue: '-0.2500' },
        ],
      },
      {
        id: '802' as Id,
        version: 2,
        categoryId: '401' as Id,
        code: 'ZP02',
        autoCode: 0,
        name: '胸围',
        unit: 'cm',
        preSkipRule: '80.0000',
        nextSkipRule: '2.0000',
        status: 1,
        sortOrder: 2,
        sizeValues: [
          { sizeId: '601' as Id, sizeValue: null, skipValue: null },
          { sizeId: '602' as Id, sizeValue: null, skipValue: null },
          { sizeId: '603' as Id, sizeValue: null, skipValue: null },
        ],
      },
    ],
  };

  it('decimal.js 生成尺寸：支持常规/明细跳码高精度字符串样本，缺基码或推算负值整批中止不写入', async () => {
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' as Id });
    await settle();

    const rows = vm.draftRows as Array<{ rowKey: string; sizeMap: Record<string, { sizeValue: string | null; skipValue: string | null }> }>;

    // 1. 勾选两行，第 2 行缺基准尺码值 -> 整批中止且第 1 行不被写入
    (vm.selectedRowKeys as string[]).splice(0, 0, '801', '802');
    const missingRes = (vm.computeAndApplyGeneratedSizes as () => { ok: boolean; errorMessage?: string })();
    expect(missingRes.ok).toBe(false);
    expect(missingRes.errorMessage).toContain('第 2 行');
    expect(rows[0].sizeMap['601'].sizeValue).toBeNull();

    // 2. 给第 2 行填入 M=50 但 preSkipRule=80 -> S 推算 -30 < 0 -> 整批中止且两行均不被写入
    rows[1].sizeMap['602'].sizeValue = '50.0000';
    const negativeRes = (vm.computeAndApplyGeneratedSizes as () => { ok: boolean; errorMessage?: string })();
    expect(negativeRes.ok).toBe(false);
    expect(negativeRes.errorMessage).toContain('小于 0');
    expect(rows[0].sizeMap['601'].sizeValue).toBeNull();
    expect(rows[1].sizeMap['601'].sizeValue).toBeNull();

    // 3. 仅勾选第 1 行（常规模式）：M=70.1234，前跳 1.25 -> S=68.8734，后跳 1.5 -> L=71.6234
    (vm.selectedRowKeys as string[]).splice(0, 2, '801');
    await settle();
    await click(root, '生成尺寸');
    expect(rows[0].sizeMap['601'].sizeValue).toBeNull();
    await click(root, '仅补空值（2）');
    expect(rows[0].sizeMap['601'].sizeValue).toBe('68.8734');
    expect(rows[0].sizeMap['602'].sizeValue).toBe('70.1234');
    expect(rows[0].sizeMap['603'].sizeValue).toBe('71.6234');
    expect(sizePartApiMock.saveBatch).not.toHaveBeenCalled();

    // 4. 开启明细跳码：S skip=1.1 -> S=69.0234；L skip=-0.25 -> L=69.8734
    vm.detailSkipFlagDraft = 1;
    await settle();
    await click(root, '生成尺寸');
    expect(rows[0].sizeMap['601'].sizeValue).toBe('68.8734');
    expect(findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === '仅补空值（0）')[0].props.disabled).toBe(true);
    findNodes(root, (n) => n.type === 'a-checkbox' && content(n).includes('允许覆盖'))[0].props['onUpdate:checked'](true);
    await settle();
    await click(root, '确认覆盖（2）');
    expect(rows[0].sizeMap['601'].sizeValue).toBe('69.0234');
    expect(rows[0].sizeMap['603'].sizeValue).toBe('69.8734');
  });

  it('尺寸预览只列变化的尺码，保留勾选、手填零和原始精度，取消或撤权不改草稿', async () => {
    permState.hiddenFields.add('productSizePart.name');
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' as Id });
    await settle();
    const rows = vm.draftRows as Array<{ sizeMap: Record<string, { sizeValue: string | null }> }>;
    const sizes = rows[0].sizeMap;
    sizes['601'].sizeValue = '0.0000';
    sizes['602'].sizeValue = '70.1000';
    (vm.selectedRowKeys as string[]).push('801');
    const modal = () => findNodes(root, (n) => n.type === 'a-modal' && n.props.title === '生成尺寸预览')[0];
    const preview = () => findNodes(modal(), (n) => n.type === 'record-table')[0].props;
    await settle();
    await click(root, '生成尺寸');
    expect(preview().dataSource).toMatchObject([
      { rowKey: '801', part: '第 1 行 · ZP01 · cm', size: 'S', before: '0', after: '68.85' },
      { rowKey: '801', part: '第 1 行 · ZP01 · cm', size: 'L', before: null, after: '71.6' },
    ]);
    await click(modal(), '取消');
    expect(sizes['603'].sizeValue).toBeNull();
    expect(vm.selectedRowKeys).toEqual(['801']);
    await click(root, '生成尺寸');
    await click(modal(), '仅补空值（1）');
    expect(sizes['601'].sizeValue).toBe('0.0000');
    expect(sizes['602'].sizeValue).toBe('70.1000');
    expect(sizes['603'].sizeValue).toBe('71.6');
    expect(rows[1].sizeMap['601'].sizeValue).toBeNull();
    await click(root, '生成尺寸');
    expect(preview().dataSource).toHaveLength(1);
    findNodes(modal(), (n) => n.type === 'a-checkbox')[0].props['onUpdate:checked'](true);
    await settle();
    permState.readonlyFields.add('productSizePart.sizeValues');
    await click(modal(), '确认覆盖（1）');
    expect(sizes['601'].sizeValue).toBe('0.0000');
    expect(sizePartApiMock.saveBatch).not.toHaveBeenCalled();
  });

  it('生成尺寸的筛选只能回填预览可见项，原基码或跳码变化后旧确认失效', async () => {
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' as Id });
    await settle();
    (vm.selectedRowKeys as string[]).push('801');
    const sizes = (vm.draftRows as Array<{ sizeMap: Record<string, { sizeValue: string | null }> }>)[0].sizeMap;
    await settle();
    await click(root, '生成尺寸');
    const preview = findNodes(root, (n) => n.type === 'record-table').at(-1)!.props;
    preview.onLocalRows([preview.dataSource[1]]);
    await settle();
    await click(root, '仅补空值（1）');
    expect(sizes['601'].sizeValue).toBeNull();
    expect(sizes['603'].sizeValue).toBe('71.6234');
    await click(root, '生成尺寸');
    const stale = findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === '仅补空值（1）')[0];
    sizes['602'].sizeValue = '73.5';
    stale.props.onClick();
    await settle();
    expect(sizes['601'].sizeValue).toBeNull();
    expect(sizes['603'].sizeValue).toBe('71.6234');
    expect(findNodes(root, (n) => n.type === 'a-modal' && n.props.title === '生成尺寸预览')).toHaveLength(0);
    expect(sizePartApiMock.saveBatch).not.toHaveBeenCalled();
  });

  it('尺寸部位支持混合补空与覆盖，保留未授权尺码标识和未选行的边界', async () => {
    permState.hiddenFields.add('productSize.name');
    permState.hiddenFields.add('productSize.code');
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' as Id });
    await settle();
    const rows = vm.draftRows as Array<{ sizeMap: Record<string, { sizeValue: string | null }> }>;
    rows[0].sizeMap['601'].sizeValue = '80.05';
    (vm.selectedRowKeys as string[]).push('801');
    await settle();
    await click(root, '生成尺寸');
    const preview = findNodes(root, (n) => n.type === 'record-table').at(-1)!.props;
    expect(preview.dataSource).toMatchObject([{ size: '第 1 码' }, { size: '第 3 码' }]);
    findNodes(root, (n) => n.type === 'a-checkbox' && content(n).includes('允许覆盖'))[0].props['onUpdate:checked'](true);
    await settle();
    await click(root, '确认覆盖并补空值（2）');
    expect(rows[0].sizeMap['601'].sizeValue).toBe('68.8734');
    expect(rows[0].sizeMap['603'].sizeValue).toBe('71.6234');
    expect(rows[1].sizeMap['603'].sizeValue).toBeNull();
    await click(root, '生成尺寸');
    expect(messageInfoMock).toHaveBeenLastCalledWith(expect.stringContaining('无需修改'));
    expect(sizePartApiMock.saveBatch).not.toHaveBeenCalled();
  });

  it('矩阵变更记录、同级调序和移动分类优先使用勾选行，多选或待删时禁用单行操作', async () => {
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    sizePartApiMock.sort.mockResolvedValueOnce(ok(undefined));
    const onOpenLogs = vi.fn();
    const onRequestMove = vi.fn();
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401', onOpenLogs, onRequestMove });
    const button = (label: string) => findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === label)[0].props;
    await settle();
    vm.currentRowKey = '801';
    await settle();
    await click(root, '变更记录');
    expect(onOpenLogs).toHaveBeenLastCalledWith(sampleMatrixData.rows[0]);
    vm.selectedRowKeys = ['802'];
    await settle();
    await click(root, '变更记录');
    await click(root, '移动分类');
    expect(onOpenLogs).toHaveBeenLastCalledWith(sampleMatrixData.rows[1]);
    expect(onRequestMove).toHaveBeenCalledWith([sampleMatrixData.rows[1]]);
    expect(vm.savedActionTargets).toEqual([sampleMatrixData.rows[1]]);
    expect(button('下移').disabled).toBe(true);
    await click(root, '上移');
    expect(sizePartApiMock.sort).toHaveBeenCalledWith({ id: '802', version: 2, direction: 'UP' });
    expect(vm.currentRowKey).toBe('802');
    vm.selectedRowKeys = ['801', '802'];
    await settle();
    expect(button('变更记录').disabled).toBe(true);
    expect(button('上移').disabled).toBe(true);
    button('变更记录').onClick();
    await button('上移').onClick();
    expect(sizePartApiMock.sort).toHaveBeenCalledOnce();
    vm.selectedRowKeys = ['801'];
    await settle();
    await click(root, '删除');
    expect(vm.savedActionTargets).toEqual([]);
    expect(button('变更记录').disabled).toBe(true);
    vm.selectedRowKeys = ['801', '802'];
    await settle();
    expect(vm.savedActionTargets).toEqual([sampleMatrixData.rows[1]]);
    expect(button('变更记录').disabled).toBe(true);
    button('变更记录').onClick();
    expect(onOpenLogs).toHaveBeenCalledTimes(2);
  });

  it('矩阵缺少分类查询权时隐藏移动入口，重新加载期间不沿用旧勾选行', async () => {
    permState.permissions.delete('product:sizePartCategory:query');
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok(sampleMatrixData));
    const { root, vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' });
    await settle();
    vm.selectedRowKeys = ['801'];
    await settle();
    expect(vm.savedActionTargets).toEqual([sampleMatrixData.rows[0]]);
    expect(findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === '移动分类')).toHaveLength(0);
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok({ ...sampleMatrixData, rows: [] }));
    const reload = (vm.loadMatrix as () => Promise<void>)();
    expect(vm.savedActionTargets).toEqual([]);
    await reload;
    expect(vm.savedActionTargets).toEqual([]);
  });

  it('汇总详情按分类和行版本保存授权字段，自动编码与动态资料一并修改且不覆盖只读字段', async () => {
    extraMock.enabled = true;
    permState.readonlyFields.add('productSizePart.name');
    sizePartApiMock.saveBatch.mockResolvedValueOnce(ok(undefined));
    const { root, vm } = mountComponent(ProductSizePartForm);
    const show = vm.showDetail as (row: ProductSizePartVO, tab: 'basic', version: number) => void;
    const row = { id: '801' as Id, categoryId: '401' as Id, version: 1, name: '肩宽', code: 'ZP123', autoCode: 1 };
    show(row, 'basic', 9);
    await settle();
    const field = (name: string) => findNodes(root, (n) => n.type === 'a-input' && n.props.placeholder === '请输入' + name)[0];
    expect(field('编码').props.disabled).toBe(false);
    expect(field('名称').props.disabled).toBe(true);
    field('编码').props['onUpdate:value'](' 001-A ');
    field('名称').props['onUpdate:value']('不可提交');
    findNodes(root, (item) => item.type === 'field-input')[0].props['onUpdate:value'](['新值']);
    await settle();
    extraMock.version = 6;
    extraMock.alias = '新值';
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok({
      category: { id: '401', version: 12 }, rows: [{ ...row, code: '001-A', version: 6 }], sizes: [],
    }));
    await click(root, '保存');
    expect(vm.open).toBe(true);
    expect(vm.record).toMatchObject({ id: '801', version: 6, code: '001-A' });
    expect(sizePartApiMock.saveBatch).toHaveBeenCalledWith({
      categoryId: '401',
      categoryVersion: 9,
      rows: [{ id: '801', version: 1, code: '001-A', extensions: { ext_1: ['新值'] } }],
      deleteItems: [],
    });
    expect(extraMock.save).not.toHaveBeenCalled();
    expect(row.code).toBe('ZP123');
    field('编码').props['onUpdate:value']('001-B');
    await settle();
    extraMock.version = 7;
    sizePartApiMock.saveBatch.mockResolvedValueOnce(ok(undefined));
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok({
      category: { id: '401', version: 12 }, rows: [{ ...row, code: '001-B', version: 7 }], sizes: [],
    }));
    await click(root, '保存');
    expect(sizePartApiMock.saveBatch).toHaveBeenLastCalledWith({
      categoryId: '401', categoryVersion: 12, rows: [{ id: '801', version: 6, code: '001-B' }], deleteItems: [],
    });
  });

  it('汇总详情单独保存动态字段，按版本提交且变更记录入口始终只读', async () => {
    extraMock.enabled = true;
    const saved = vi.fn();
    const read = vi.fn(async () => ({ id: '801', version: 2, name: '肩宽' }));
    const { root, vm } = mountComponent(ProductSizePartForm, { onSaved: saved, reloadSaved: read });
    const show = vm.showDetail as (row: ProductSizePartVO, tab: 'basic' | 'logs') => void;
    const row = { id: '801' as Id, version: 1, name: '肩宽' };
    await settle();
    show(row, 'basic');
    await settle();
    const input = findNodes(root, (item) => item.type === 'field-input')[0];
    expect(input.props.value).toEqual(['旧值']);
    expect(input.props.disabled).toBe(false);
    input.props['onUpdate:value'](['新值']);
    await settle();
    extraMock.version = 2;
    extraMock.alias = '新值';
    await click(root, '保存动态字段');
    expect(extraMock.save).toHaveBeenCalledWith('/admin/pageFields/productSizePart/values', {
      id: '801', version: 1, revision: 42, values: { ext_1: ['新值'] },
    });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(vm.open).toBe(true);
    expect(read).toHaveBeenCalledWith('801');
    expect(vm.record).toMatchObject({ id: '801', version: 2 });
    expect(findNodes(root, (n) => n.type === 'field-input')[0].props.value).toEqual(['新值']);
    show(row, 'logs');
    await settle();
    vm.activeTab = '基本信息';
    await settle();
    expect(content(root)).not.toContain('保存动态字段');
    expect(findNodes(root, (item) => item.type === 'field-input')).toHaveLength(0);
  });

  it('矩阵整分类原子保存仅提交变化字段、保留 0/false、支持显式清空及标记删除/撤销删除', async () => {
    permState.readonlyFields.add('productSizePart.measureMethod');
    sizePartApiMock.queryMatrix.mockResolvedValue(ok(sampleMatrixData));
    sizePartApiMock.saveBatch.mockResolvedValue(ok(undefined));
    const { vm } = mountComponent(ProductSizePartMatrix, { categoryId: '401' as Id });
    await settle();

    const rows = vm.draftRows as Array<Record<string, unknown>>;
    // 行 1：保留 '0'、主动清空 locationRemark、授权改码并忽略只读 measureMethod
    rows[0].positiveError = '0';
    rows[0].locationRemark = '';
    rows[0].measureMethod = '越权修改';
    rows[0].code = '001-YP';

    // 行 2：标记待删 -> 撤销删除 -> 再标记待删，不触发独立 DELETE 接口
    vm.currentRowKey = '802';
    (vm.handleToggleMarkDelete as () => void)();
    expect(rows[1].markedDelete).toBe(true);
    expect(sizePartApiMock.remove).not.toHaveBeenCalled();
    (vm.handleToggleMarkDelete as () => void)();
    expect(rows[1].markedDelete).toBe(false);
    (vm.handleToggleMarkDelete as () => void)();
    expect(rows[1].markedDelete).toBe(true);

    // 新增第 3 行（默认 unit='cm', status=1）
    (vm.handleAddRow as () => void)();
    const added = (vm.draftRows as Array<Record<string, unknown>>)[2];
    expect(added.unit).toBe('cm');
    expect(added.status).toBe(1);
    added.name = '肩宽';
    vm.currentRowKey = '801';
    vm.selectedRowKeys = ['801', '802'];
    extraMock.version = 4;
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok({
      ...sampleMatrixData, rows: [
        { ...sampleMatrixData.rows[0], version: 4, code: '001-YP', positiveError: '0', locationRemark: null },
        { id: '803', categoryId: '401', version: 1, name: '肩宽', unit: 'cm', status: 1 },
      ],
    }));
    expect(await (vm.handleSaveBatch as () => Promise<boolean>)()).toBe(true);
    expect(vm.currentRowKey).toBe('801');
    expect(vm.selectedRowKeys).toEqual(['801']);
    expect(vm.draftRows).toMatchObject([{ id: '801', version: 4 }, { id: '803', version: 1 }]);
    expect(vm.isDirty).toBe(false);
    expect(sizePartApiMock.saveBatch).toHaveBeenCalledTimes(1);
    const savedPayload = sizePartApiMock.saveBatch.mock.calls[0][0];
    expect(savedPayload.categoryId).toBe('401');
    expect(savedPayload.categoryVersion).toBe(9);
    expect(savedPayload.deleteItems).toEqual([{ id: '802', version: 2 }]);
    expect(savedPayload.rows).toEqual([
      { id: '801', version: 1, code: '001-YP', positiveError: '0', locationRemark: null },
      { name: '肩宽', unit: 'cm', status: 1 },
    ]);
  });

  it('尺寸部位同尺码组批量移动保留勾选和窗口，核对实际版本后续改，记录不在当前页时停在结果', async () => {
    const category = (id: Id) => ({ id, version: 1, name: '分类' + id, sizeGroupId: '501' });
    sizePartCategoryApiMock.queryTree.mockResolvedValueOnce(ok([category('401'), category('402'), category('403')]));
    const row = { id: '801', version: 3, categoryId: '401', name: '衣长' };
    const next = { ...row, categoryId: '402', version: 10 };
    sizePartApiMock.queryPage.mockResolvedValueOnce(pageOk([row]))
      .mockResolvedValueOnce(pageOk([next])).mockResolvedValueOnce(pageOk([]));
    sizePartApiMock.move.mockResolvedValue(ok(undefined));
    const { root, vm } = mountComponent(ProductSizePartList);
    const modal = () => findNodes(root, (n) => n.type === 'a-modal' && n.props.title === '批量移动尺寸部位分类')[0];
    await settle();
    findNodes(root, (n) => n.type === 'record-table')[0].props.rowSelection.onChange([row.id]);
    await settle();
    await (vm.openMoveModal as (targets: ProductSizePartVO[]) => Promise<void>)([row]);
    const submit = vm.handleConfirmMove as () => Promise<void>;
    vm.moveTargetCategoryId = '402';
    await submit();
    await settle();
    expect(modalConfirmMock).not.toHaveBeenCalled();
    expect(modal().props.open).toBe(true);
    expect(vm.moveSourceRows).toEqual([next]);
    expect(vm.moveTargetCategoryId).toBe('402');
    await submit();
    expect(sizePartApiMock.move).toHaveBeenCalledOnce();
    vm.moveTargetCategoryId = '403';
    await submit();
    await settle();
    expect(sizePartApiMock.move).toHaveBeenLastCalledWith({ items: [{ id: '801', version: 10 }], targetCategoryId: '403' });
    expect(modal().props.open).toBe(true);
    expect(vm.moveSourceRows).toEqual([]);
    expect(findNodes(modal(), (n) => n.type === 'a-alert')[0].props.message).toContain('重新选择');
  });

  it('未选分类汇总列表走独立删除，跨不同尺码组分类移动触发前端二次确认', async () => {
    const catA: ProductSizePartCategoryVO = { id: '401' as Id, version: 1, code: 'ZC01', name: '上装', sizeGroupId: '501' as Id };
    const catB: ProductSizePartCategoryVO = { id: '402' as Id, version: 1, code: 'ZC02', name: '下装', sizeGroupId: '502' as Id };
    sizePartCategoryApiMock.queryTree.mockResolvedValue(ok([catA, catB]));
    const summaryRow: ProductSizePartVO = {
      id: '801' as Id,
      version: 3,
      categoryId: '401' as Id,
      categoryName: '上装',
      code: 'ZP01',
      name: '衣长',
      status: 1,
    };
    sizePartApiMock.queryPage.mockResolvedValue(pageOk([summaryRow]));
    sizePartApiMock.remove.mockResolvedValue(ok(undefined));
    sizePartApiMock.move.mockResolvedValue(ok(undefined));

    const { root, vm } = mountComponent(ProductSizePartList);
    await settle();
    expect(sizePartApiMock.queryPage).toHaveBeenCalledOnce();
    expect(content(root)).toContain('删除');

    // 跨不同尺码组移动触发二次确认
    findNodes(root, (node) => node.type === 'record-table')[0].props.rowSelection.onChange([summaryRow.id]);
    await settle();
    await (vm.openMoveModal as (targets: ProductSizePartVO[]) => Promise<void>)([summaryRow]);
    vm.moveTargetCategoryId = '402' as Id;
    await (vm.handleConfirmMove as () => Promise<void>)();
    expect(modalConfirmMock).toHaveBeenCalledOnce();
    expect(modalConfirmMock.mock.calls[0][0].title).toContain('尺码组不同');
    expect(sizePartApiMock.move).not.toHaveBeenCalled();
    await modalConfirmMock.mock.calls[0][0].onOk();
    await settle();
    expect(sizePartApiMock.move).toHaveBeenCalledWith({
      items: [{ id: '801', version: 3 }],
      targetCategoryId: '402',
    });

    const modal = findNodes(root, (n) => n.type === 'a-modal' && n.props.title === '批量移动尺寸部位分类')[0];
    expect(modal.props.open).toBe(true);
    expect(vm.moveSourceRows).toEqual([]);
    expect(findNodes(modal, (n) => n.type === 'a-alert')[0].props.message).toContain('已移动');
    await (vm.handleConfirmMove as () => Promise<void>)();
    expect(sizePartApiMock.move).toHaveBeenCalledOnce();
    await click(modal, '关闭');

    // 选中具体分类 -> 切换至动态尺码矩阵视图并拉取 queryMatrix
    sizePartApiMock.queryMatrix.mockResolvedValueOnce(ok(sampleMatrixData));
    await (vm.handleSelectCategory as (id?: Id) => Promise<void>)('401' as Id);
    await settle();
    expect(vm.selectedCategoryId).toBe('401');
    expect(sizePartApiMock.queryMatrix).toHaveBeenCalledWith(expect.objectContaining({ categoryId: '401' }));
  });
});
