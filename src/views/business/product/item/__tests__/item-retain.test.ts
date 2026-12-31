import { TableOperator } from '/@/test-utils/reference-layout';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, watch } from 'vue';
import { all, click, container, content, node, rendererWithTargets, settle, type TestNode } from '/@/test-utils/renderer';
import type { Draft, FileSelection, Item } from '/@/api/business/product/item/item-model';
import type { Visible } from '/@/components/business/design/page-design';
import { savedRows } from '../components/saved-position';
import ItemForm from '../form.vue';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  force: vi.fn(),
  batchApprove: vi.fn(),
  batchRevoke: vi.fn(),
  allowOrder: vi.fn(),
  cancelOrder: vi.fn(),
  measurementsApprove: vi.fn(),
  measurementsRevoke: vi.fn(),
  craftsApprove: vi.fn(),
  craftsRevoke: vi.fn(),
  imagesRowApprove: vi.fn(),
  imagesRowRevoke: vi.fn(),
  attachmentsRowApprove: vi.fn(),
  attachmentsRowRevoke: vi.fn(),
  imagesApprove: vi.fn(),
  attachmentsApprove: vi.fn(),
  imagesRevoke: vi.fn(),
  partsRevoke: vi.fn(),
  attachmentsRevoke: vi.fn(),
  formalize: vi.fn(),
  toDesign: vi.fn(),
  generate: vi.fn(),
  detail: vi.fn(),
  map: vi.fn(),
  sampleDetail: vi.fn(),
  copySample: vi.fn(),
  itemUser: vi.fn(),
  session: vi.fn(),
  reload: vi.fn(),
  reset: vi.fn(),
  resync: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  design: vi.fn(),
  routeDirty: vi.fn(),
  techDirty: vi.fn(),
  techVisible: vi.fn(),
}));
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { ...api, design: api.toDesign } }));
vi.mock('/@/api/business/sample/sample-api', () => ({ sampleApi: () => ({ detail: api.sampleDetail }) }));
vi.mock('/@/api/business/product/barcode/barcode-api', () => ({ productBarcodeApi: {} }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.itemUser }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: api.session,
  isStaleSessionError: () => false,
  readSaveFailure: (e: unknown) => e,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { warning: api.warning, success: api.success, info: vi.fn() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('/@/components/business/design/page-design', async (load) => {
  const original = await load<typeof import('/@/components/business/design/page-design')>();
  return { ...original, useDesign: api.design };
});
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'settings' }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: 'row-fields' }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: 'row-cell' }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: 'designer' }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: 'summary' }));
vi.mock('/@/components/business/archive-summary', () => ({ archiveSummaryFields: () => [] }));
vi.mock('/@/components/business/sample/list.vue', () => ({
  default: defineComponent({
    setup(_, { slots, expose }) {
      expose({ locked: false });
      return () => h('sample-list', slots.order?.({ busy: false, selected: { id: '74', version: 4, status: 'APPROVED' } }));
    },
  }),
}));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: 'partner' }));
vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => true }));
vi.mock('/@/components/business/product/archive-usage.vue', () => ({ default: 'usage' }));
vi.mock('/@/components/business/product/usage', () => ({ canReadUsage: () => true }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'photo' }));
vi.mock('/@/components/business/product/sku/form.vue', () => ({ default: 'sku-form' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/framework/enable-switch/index.vue', () => ({ default: 'switch' }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: 'preview' }));
vi.mock('../components/item-overview.vue', () => ({ default: 'overview' }));
vi.mock('../components/item-fields.vue', () => ({
  default: defineComponent({ setup: (_, { slots }) => () => h('fields', slots.adjacent?.()) }),
}));
vi.mock('../components/item-variants.vue', () => ({ default: 'variants' }));
vi.mock('../components/item-factories.vue', () => ({ default: 'factories' }));
vi.mock('../components/item-relations.vue', () => ({ default: 'relations' }));
vi.mock('../components/item-technical.vue', () => ({ default: 'technical' }));
vi.mock('../components/item-measure.vue', () => ({ default: 'measure', measureVisible: () => false }));
vi.mock('../components/item-packing.vue', () => ({ default: 'packing', packingVisible: () => false }));
vi.mock('../components/item-tech.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ hasUnsavedChanges: api.techDirty, saving: false });
      return () => h('tech');
    },
  }),
  techVisible: api.techVisible,
}));
vi.mock('../components/style-materials.vue', () => ({ default: 'materials' }));
vi.mock('../components/set-parts.vue', () => ({ default: 'parts' }));
vi.mock('../components/suit-comparison.vue', () => ({ default: 'suit' }));
vi.mock('../components/sku-scope.vue', () => ({ default: 'scope' }));
vi.mock('/@/views/business/product/item-route/components/item-route-panel.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ hasUnsavedChanges: api.routeDirty });
      return () => h('route');
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.reset, captureScroll: () => api.resync });
      return () =>
        h(
          'panel',
          attrs,
          attrs.open ? [...(slots.extra?.() || []), ...(slots.default?.() || []), ...(slots.footer?.({ close: vi.fn() }) || [])] : []
        );
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    props: ['dataSource', 'rowSelection', 'columns'],
    emits: ['rowsChange'],
    setup(props, { emit }) {
      watch(
        () => props.dataSource,
        (rows) => emit('rowsChange', rows),
        { immediate: true }
      );
      return () => h('table', { selection: props.rowSelection, columns: props.columns, rows: props.dataSource });
    },
  }),
}));

const staff = reactive({
  id: '101',
  permissionVersion: 1,
  sessionGeneration: 1,
  permissionsReady: true,
  fieldPermissionMap: new Map<string, { canView: boolean; canEdit: boolean }>(),
  denied: new Set<string>(),
  hidden: new Set<string>(),
  locked: new Set<string>(),
  hasPermission(permission: string) {
    return !this.denied.has(permission);
  },
  canViewField(resource: string, field: string) {
    return !this.hidden.has(field) && !this.hidden.has(resource + '.' + field);
  },
  canEditField(_resource: string, field: string) {
    return !this.locked.has(field) && !this.hidden.has(field);
  },
});
const design = {
  writable: ref(true),
  fields: ref<Visible[]>([]),
  values: ref({}),
  initial: ref({}),
  creating: ref(true),
  patch: ref<Record<string, string[]>>({}),
  schema: ref(),
  callable: () => false,
  shown: (key: string) => key !== 'ext_hidden',
  actionConfig: () => undefined,
  reset: vi.fn((row?: Item, creating?: boolean) => {
    design.creating.value = !!creating;
    design.values.value = row?.extensions ?? {};
    design.patch.value = {};
  }),
};
const longId = '9223372036854775806';
const record = (more: Partial<Item> = {}): Item => ({ id: longId, version: 7, code: 'KH01', name: '夹克', ...more });
const result = (more: Partial<Item> = {}) => ({ data: record(more) });
let unmount: () => void;
const first = (root: TestNode, tag: string) => all(root).find((el) => el.type === tag)!;
async function start(input?: Item, copying = false, initialDesignFlag?: boolean) {
  const root = node('root');
  const app = rendererWithTargets(new Map([['body', node('body')]])).createApp(ItemForm, { onReloadList: api.reload, initialDesignFlag });
  for (const tag of [
    'alert',
    'tooltip',
    'button',
    'space',
    'checkbox',
    'checkbox-group',
    'radio-group',
    'radio-button',
    'modal',
    'result',
    'form',
    'form-item',
    'card',
    'row',
    'col',
    'tag',
    'empty',
    'input',
    'input-search',
    'select',
    'pagination',
    'spin',
    'tabs',
    'tab-pane',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  const panel = app.mount(root) as unknown as InstanceType<typeof ItemForm>;
  unmount = () => app.unmount();
  if (input) api.detail.mockResolvedValueOnce({ data: input });
  await panel.showModal(input, copying);
  await settle();
  const props = () => first(root, 'panel').props;
  const draft = (): Draft => props().draft;
  const save = () => (props()['save-changes'] ?? props().saveChanges)();
  const selectTab = async (key: string) => {
    await first(root, 'tabs').props.onChange(key);
    await settle();
  };
  const tab = () => first(root, 'tabs').props['active-key'] || first(root, 'tabs').props.activeKey;
  return { root, panel, props, draft, save, selectTab, tab };
}
beforeEach(() => {
  vi.clearAllMocks();
  staff.id = '101';
  staff.denied.clear();
  staff.hidden.clear();
  staff.locked.clear();
  staff.fieldPermissionMap = new Map([['productItem:name', { canView: true, canEdit: true }]]);
  api.itemUser.mockReturnValue(staff);
  api.session.mockReturnValue(true);
  api.routeDirty.mockReturnValue(false);
  api.techVisible.mockReturnValue(false);
  design.fields.value = [];
  api.design.mockReturnValue(design);
  api.update.mockResolvedValue({ data: undefined });
  api.create.mockResolvedValue({ data: longId });
  api.force.mockResolvedValue({ data: undefined });
  api.map.mockResolvedValue({ data: undefined });
});
afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
});

describe('款图与技术附件按行审核', () => {
  const ids = ['9223372036854775789', '9223372036854775790'];
  const ownerSetId = '9223372036854775785';
  const files = (version = 7, approvedFlag = false, extra: Partial<Item> = {}) => record({
    version, ownerSetId, imagesApprovedFlag: false, attachmentsApprovedFlag: false,
    images: ids.map((fileId, i) => ({ id: '91' + i, fileId, imageType: 3, version: version - 7 + i, sortOrder: i + 1, approvedFlag })),
    attachments: ids,
    attachmentReviews: ids.map((fileId, i) => ({ fileId, version: version - 7 + i, approvedFlag })).reverse(),
    ...extra,
  });
  const selection = (root: TestNode): FileSelection => all(root).find(el => ['overview', 'technical'].includes(el.type) && el.props.selection)!.props.selection;
  const button = (root: TestNode, label: string) => all(root).find(el => el.type === 'button' && content(el).trim() === label);
  it.each([['images', '款图'], ['attachments', '技术附件']] as const)('%s 已审送审主档上的审批员能连续审核与反审核，勾选和页签保留', async (key, label) => {
    staff.denied.add('product:item:update');
    staff.locked.add(key);
    const status = { approvedFlag: true, orderAllowedFlag: true, quoteSubmittedFlag: true };
    const { root, panel, selectTab, tab, draft, props } = await start(files(7, false, status));
    await selectTab(key);
    expect(button(root, label + '审核')).toBeUndefined();
    expect(button(root, '审核所选' + label)?.props.disabled).toBe(true);
    for (const id of ids) selection(root).toggle(id, true);
    selection(root).toggle(ids[0], true);
    selection(root).toggle('999', true);
    await settle();
    expect(button(root, '反审核所选' + label)?.props.disabled).toBe(true);
    await click(root, '审核所选' + label);
    expect(content(root)).toContain('共 2');
    expect(await panel.beforeLeave()).toBe(false);
    await selectTab('base');
    expect(tab()).toBe(key);
    api.detail.mockResolvedValueOnce({ data: files(8, true, status) });
    await click(root, '确认审核所选' + label);
    const request = (version: number) => ({ id: longId, version, ownerSetId, rows: ids.map((fileId, i) => ({
      ...(key === 'images' ? { imageId: '91' + i } : {}), fileId, version: version - 7 + i,
    })) });
    expect(api[`${key}RowApprove`]).toHaveBeenCalledWith(request(7));
    expect(api.detail).toHaveBeenLastCalledWith(longId, ownerSetId);
    expect(api.reload).toHaveBeenCalledWith(ownerSetId);
    expect(draft().version).toBe(8);
    expect(selection(root).checked).toEqual(new Set(ids));
    await click(root, '反审核所选' + label);
    api.detail.mockResolvedValueOnce({ data: files(9, false, status) });
    await click(root, '确认反审核所选' + label);
    expect(api[`${key}RowRevoke`]).toHaveBeenCalledWith(request(8));
    expect(tab()).toBe(key);
    expect(props().open).toBe(true);
    expect(draft().version).toBe(9);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
  });
  it('整组已审先撤整组，整组操作同步全部行，原先无行权限仍能整组审核', async () => {
    const { root, selectTab, draft } = await start(files(7, true, { imagesApprovedFlag: true }));
    await selectTab('images');
    expect(selection(root).disabled).toBe(true);
    expect(content(root)).toContain('请先撤销整组审核');
    await click(root, '款图撤审');
    expect(content(root)).toContain('包含未勾选的明细');
    api.detail.mockResolvedValueOnce({ data: files(8) });
    await click(root, '确认款图撤审');
    expect(api.imagesRevoke).toHaveBeenCalledWith({ id: longId, version: 7, ownerSetId });
    expect(selection(root).disabled).toBe(false);
    staff.hidden.add('productItemImage.approvedFlag');
    await settle();
    expect(button(root, '审核所选款图')).toBeUndefined();
    await click(root, '款图审核');
    const hidden = files(9, false, { imagesApprovedFlag: true });
    hidden.images = hidden.images!.map(({ approvedFlag: _hidden, ...row }) => row);
    api.detail.mockResolvedValueOnce({ data: hidden });
    await click(root, '确认款图审核');
    expect(draft().version).toBe(9);
  });
  it('停用主档和不完整的行状态不能提交，复制后不继承已审核的行身份', async () => {
    const { root, selectTab, panel, draft } = await start(files(7, false, { disabledFlag: true }));
    await selectTab('attachments');
    expect(selection(root).disabled).toBe(true);
    expect(content(root)).toContain('停用款号不能审核');
    api.detail.mockResolvedValueOnce({ data: files(8, false, { attachmentReviews: [] }) });
    await panel.showModal({ id: longId, ownerSetId });
    await selectTab('attachments');
    expect(selection(root).disabled).toBe(true);
    expect(content(root)).toContain('明细状态不完整');
    api.detail.mockResolvedValueOnce({ data: files(9, true) });
    await panel.showModal({ id: longId, ownerSetId }, true);
    await selectTab('images');
    expect(button(root, '审核所选款图')).toBeUndefined();
    expect(draft().attachmentReviews).toBeUndefined();
    expect(draft().images[0]).not.toHaveProperty('approvedFlag');
    expect(draft().images[0]).not.toHaveProperty('id');
  });
  it('提交后等待回读期间避免重复提交，撤权后旧响应不回填', async () => {
    const { root, selectTab, draft, panel } = await start(files());
    await selectTab('attachments');
    selection(root).toggle(ids[0], true);
    await settle();
    await click(root, '审核所选技术附件');
    let resolve!: (response: { data: Item }) => void;
    api.detail.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const submit = button(root, '确认审核所选技术附件')!;
    const request = submit.props.onClick();
    await settle();
    await submit.props.onClick();
    expect(panel.busy).toBe(true);
    expect(api.attachmentsRowApprove).toHaveBeenCalledTimes(1);
    expect(api.attachmentsRowApprove).toHaveBeenCalledWith({ id: longId, version: 7, ownerSetId, rows: [{ fileId: ids[0], version: 0 }] });
    staff.permissionVersion++;
    resolve({ data: files(8, true) });
    await request;
    await settle();
    expect(draft().id).toBeUndefined();
    expect(api.success).not.toHaveBeenCalled();
    expect(button(root, '确认审核所选技术附件')).toBeUndefined();
  });
  it('禁止未保存附件、混合状态、外组选择，权限变更清理待确认的旧操作', async () => {
    const row = files();
    row.images![1] = { ...row.images![1], approvedFlag: true };
    const { root, draft, selectTab, panel } = await start(row);
    await selectTab('images');
    const previous = selection(root);
    ids.forEach(id => previous.toggle(id, true));
    await settle();
    expect(content(root)).toContain('请分别选择');
    expect(button(root, '审核所选款图')?.props.disabled).toBe(true);
    await selectTab('attachments');
    previous.toggle(ids[1], true);
    expect(selection(root).checked.size).toBe(0);
    selection(root).toggle(ids[0], true);
    await settle();
    design.patch.value = { ext_note: ['待保存'] };
    await settle();
    expect(button(root, '审核所选技术附件')?.props.disabled).toBe(true);
    design.patch.value = {};
    await settle();
    await click(root, '审核所选技术附件');
    const oldConfirm = button(root, '确认审核所选技术附件')!;
    draft().attachments.push('998');
    await settle();
    await oldConfirm.props.onClick();
    expect(api.attachmentsRowApprove).not.toHaveBeenCalled();
    draft().attachments.pop();
    staff.denied.add('product:item:attachmentsRowApprove');
    await settle();
    expect(button(root, '确认审核所选技术附件')).toBeUndefined();
    await oldConfirm.props.onClick();
    expect(api.attachmentsRowApprove).not.toHaveBeenCalled();
    expect(await panel.beforeLeave()).toBe(true);
    staff.hidden.add('attachmentsApprovedFlag');
    await settle();
    expect(button(root, '反审核所选技术附件')).toBeUndefined();
  });
  it('业务失败保留原选择，回读行版本、关联或状态不符时只允许再次读取', async () => {
    const { root, selectTab, draft } = await start(files());
    await selectTab('images');
    selection(root).toggle(ids[0], true);
    await settle();
    await click(root, '审核所选款图');
    api.imagesRowApprove.mockRejectedValueOnce({ code: 30001 });
    await click(root, '确认审核所选款图');
    expect(selection(root).checked.has(ids[0])).toBe(true);
    api.detail.mockResolvedValueOnce({ data: files(7, true, { version: 8 }) });
    await click(root, '确认审核所选款图');
    expect(button(root, '确认审核所选款图')).toBeUndefined();
    expect(draft().version).toBe(7);
    expect(selection(root).disabled).toBe(true);
    const other = files(8, true);
    other.images![0].id = '888';
    for (const data of [other, files(8), files(8, true, { imagesApprovedFlag: true })]) {
      api.detail.mockResolvedValueOnce({ data });
      await click(root, '重新读取');
      expect(draft().version).toBe(7);
    }
    api.detail.mockResolvedValueOnce({ data: files(8, true) });
    await click(root, '重新读取');
    expect(draft().version).toBe(8);
    expect(api.imagesRowApprove).toHaveBeenCalledTimes(2);
  });
  it.each([true, false])('主档已审 %s 时不能删除锁定行，允许保留锁定行后修改其他字段', async (approvedFlag) => {
    const row = files(7, true, { approvedFlag, ownerSetId: undefined });
    const { draft, save, tab } = await start(row);
    draft().name = '已调整';
    draft().attachments.shift();
    await save();
    expect(tab()).toBe('attachments');
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
    draft().attachments.unshift(ids[0]);
    api.detail.mockResolvedValueOnce({ data: { ...row, version: 8, name: '已调整' } });
    await save();
    expect(approvedFlag ? api.force : api.update).toHaveBeenCalledWith({ id: longId, version: 7, name: '已调整' });
  });
});

describe('尺寸表和工艺说明独立审核', () => {
  const tech = (more: Partial<Item> = {}) => record({
    measurementsApprovedFlag: false, craftsApprovedFlag: false, approvedFlag: false,
    measurements: [{ position: '肩宽', length: '40' }], crafts: [{ instruction: '压线' }], ...more,
  });
  const button = (root: TestNode, label: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === label);
  const reason = (root: TestNode, label: string) => button(root, label)?.parent?.props['aria-label'];
  it.each([
    ['measurements', 'measurements', '尺寸表'],
    ['tech', 'crafts', '工艺说明'],
  ] as const)('已审主档无编辑权的审批员可独立审、反审 %s，回读后留在原组', async (key, group, title) => {
    staff.denied.add('product:item:update');
    staff.locked.add(group);
    const row = tech({ approvedFlag: true, orderAllowedFlag: true });
    const { root, selectTab, draft, tab, props } = await start(row);
    await selectTab(key);
    expect(button(root, '强制修改已审款号')).toBeUndefined();
    await click(root, title + '审核');
    expect(content(root)).toContain('【KH01】');
    expect(content(root)).toContain('共 1 行');
    const flag = `${group}ApprovedFlag` as const;
    api.detail.mockResolvedValueOnce({ data: { ...row, [flag]: true, version: 8 } });
    await click(root, '确认' + title + '审核');
    expect(api[`${group}Approve`]).toHaveBeenCalledWith({ id: longId, version: 7 });
    expect(draft()[flag]).toBe(true);
    await click(root, title + '反审核');
    api.detail.mockResolvedValueOnce({ data: { ...row, version: 9 } });
    await click(root, '确认' + title + '反审核');
    expect(api[`${group}Revoke`]).toHaveBeenCalledWith({ id: longId, version: 8 });
    expect(draft()).toMatchObject({ version: 9, [flag]: false, approvedFlag: true, orderAllowedFlag: true });
    expect(props().open).toBe(true);
    expect(tab()).toBe(key);
    expect(api.reload).toHaveBeenLastCalledWith(longId);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
  });
  it('内建子款按原归属审核，不泄漏不可见款号，刷新父套装', async () => {
    staff.hidden.add('code');
    const ownerSetId = '9223372036854775788';
    const { root, selectTab, draft } = await start(tech({ ownerSetId }));
    await selectTab('tech');
    await click(root, '工艺说明审核');
    expect(content(root)).not.toContain('KH01');
    api.detail.mockResolvedValueOnce({ data: tech({ ownerSetId, craftsApprovedFlag: true, version: 8 }) });
    await click(root, '确认工艺说明审核');
    expect(api.craftsApprove).toHaveBeenCalledWith({ id: longId, version: 7, ownerSetId });
    expect(api.reload).toHaveBeenLastCalledWith(ownerSetId);
    expect(api.detail).toHaveBeenLastCalledWith(longId, ownerSetId);
    expect(draft().craftsApprovedFlag).toBe(true);
  });
  it.each([
    ['measurements', 'measurements', '尺寸表反审核'],
    ['tech', 'crafts', '工艺说明反审核'],
    ['images', 'images', '款图撤审'],
    ['attachments', 'attachments', '技术附件撤审'],
    ['parts', 'parts', '套装组成撤审'],
  ] as const)('历史已审核空组 %s 可单独解除审核锁，未审空组不能提交审核', async (key, group, label) => {
    const flag = `${group}ApprovedFlag` as const;
    const row = record({ [flag]: true, [group]: [] });
    const { root, selectTab, draft, tab } = await start(row);
    if (key === 'parts') expect(all(root).some(el => el.type === 'tab-pane' && el.props.tab === '套装组成')).toBe(true);
    await selectTab(key);
    await click(root, label);
    expect(content(root)).toContain('本组历史明细为空');
    const action = `${group}Revoke` as const;
    expect(api[action]).not.toHaveBeenCalled();
    api.detail.mockResolvedValueOnce({ data: { ...row, [flag]: false, version: 8 } });
    await click(root, '确认' + label);
    expect(api[action]).toHaveBeenCalledWith({ id: longId, version: 7 });
    expect(draft()[flag]).toBe(false);
    if (key === 'parts') expect(tab()).toBe('base');
    else expect(reason(root, label.replace(/反审核|撤审/, '审核'))).toContain('添加并保存');
  });
  it('旧组仍需要明细编辑权，只有审批权限时不显示历史空组撤审操作', async () => {
    staff.locked.add('attachments');
    const { root, selectTab } = await start(record({ attachmentsApprovedFlag: true }));
    await selectTab('attachments');
    expect(content(root)).toContain('技术附件已审核');
    expect(button(root, '技术附件撤审')).toBeUndefined();
  });
  it('未保存草稿和复制不显示审核入口，复制保留获权组且不继承审核锁', async () => {
    const { root, selectTab, draft, save } = await start(tech({ measurementsApprovedFlag: true, craftsApprovedFlag: true }), true);
    await selectTab('tech');
    expect(button(root, '工艺说明审核')).toBeUndefined();
    expect(button(root, '工艺说明反审核')).toBeUndefined();
    expect(draft().craftsApprovedFlag).toBeUndefined();
    expect(draft().measurementsApprovedFlag).toBeUndefined();
    draft().name = '新款';
    api.detail.mockResolvedValueOnce({ data: tech({ version: 0 }) });
    await save();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ crafts: [expect.objectContaining({ instruction: '压线' })] }));
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('craftsApprovedFlag');
    expect(button(root, '工艺说明审核')).toBeDefined();
  });
  it('未填明细和停用款号有明确禁用原因，状态缺失、不可见或无独立授权时隐藏操作', async () => {
    const { root, panel, selectTab } = await start(tech({ measurements: [], craftsApprovedFlag: undefined }));
    await selectTab('measurements');
    expect(reason(root, '尺寸表审核')).toContain('添加并保存');
    await selectTab('tech');
    expect(button(root, '工艺说明审核')).toBeUndefined();
    const disabled = tech({ disabledFlag: true });
    api.detail.mockResolvedValueOnce({ data: disabled });
    await panel.showModal(disabled);
    await selectTab('tech');
    expect(reason(root, '工艺说明审核')).toContain('停用');
    staff.denied.add('product:item:craftsApprove');
    await settle();
    expect(button(root, '工艺说明审核')).toBeUndefined();
    await selectTab('measurements');
    staff.hidden.add('measurementsApprovedFlag');
    await settle();
    expect(content(root)).not.toContain('尺寸表待审核');
    expect(button(root, '尺寸表审核')).toBeUndefined();
  });
  it('确认期间阻止切换、关闭和主档保存，撤回组权限立即关闭确认，旧回调失效', async () => {
    const { root, panel, props, selectTab, tab, save } = await start(tech());
    await selectTab('tech');
    await click(root, '工艺说明审核');
    const submit = button(root, '确认工艺说明审核')!;
    expect(await panel.beforeLeave()).toBe(false);
    expect(await props()['before-close']('切换')).toBe(false);
    await selectTab('measurements');
    expect(tab()).toBe('tech');
    panel.close();
    expect(props().open).toBe(true);
    await save();
    expect(api.update).not.toHaveBeenCalled();
    staff.hidden.add('crafts');
    await settle();
    expect(button(root, '确认工艺说明审核')).toBeUndefined();
    await submit.props.onClick();
    expect(api.craftsApprove).not.toHaveBeenCalled();
    expect(await panel.beforeLeave()).toBe(true);
  });
  it('主档、行动态值、独立技术组和工艺路线草稿阻止审核，确认时重新核查', async () => {
    const route = ref(false);
    const otherGroup = ref(false);
    api.routeDirty.mockImplementation(() => route.value);
    api.techVisible.mockReturnValue(true);
    api.techDirty.mockImplementation(() => otherGroup.value);
    const { root, draft, selectTab } = await start(tech());
    await selectTab('measurements');
    design.patch.value = { ext_note: ['修订'] };
    await settle();
    expect(reason(root, '尺寸表审核')).toContain('先保存');
    design.patch.value = {};
    route.value = true;
    await settle();
    expect(reason(root, '尺寸表审核')).toContain('路线');
    route.value = false;
    otherGroup.value = true;
    await settle();
    expect(reason(root, '尺寸表审核')).toContain('用料与包装');
    otherGroup.value = false;
    await settle();
    await click(root, '尺寸表审核');
    const submit = button(root, '确认尺寸表审核')!;
    Object.assign(draft().measurements[0], { rowExtensions: { ext_test: ['20'] } });
    await submit.props.onClick();
    await settle();
    expect(submit.props.disabled).toBe(true);
    expect(api.measurementsApprove).not.toHaveBeenCalled();
    await click(root, '取消');
    expect(draft().measurements[0]).toMatchObject({ rowExtensions: { ext_test: ['20'] } });
  });
  it('审核拒绝保留确认，成功后版本或状态不符时只能重新读取并持续核对', async () => {
    const { root, selectTab, draft } = await start(tech());
    await selectTab('measurements');
    await click(root, '尺寸表审核');
    api.measurementsApprove.mockRejectedValueOnce({ code: 30001 });
    await click(root, '确认尺寸表审核');
    expect(button(root, '确认尺寸表审核')?.props.disabled).toBe(false);
    expect(api.reload).not.toHaveBeenCalled();
    api.detail.mockResolvedValueOnce({ data: tech({ measurementsApprovedFlag: true }) });
    await click(root, '确认尺寸表审核');
    expect(button(root, '确认尺寸表审核')).toBeUndefined();
    expect(reason(root, '尺寸表审核')).toContain('先核对');
    api.detail.mockResolvedValueOnce({ data: tech({ version: 8 }) });
    await click(root, '重新读取');
    expect(draft().version).toBe(7);
    expect(api.success).not.toHaveBeenCalled();
    api.detail.mockResolvedValueOnce({ data: tech({ version: 8, measurementsApprovedFlag: true }) });
    await click(root, '重新读取');
    expect(button(root, '尺寸表反审核')).toBeDefined();
    expect(api.measurementsApprove).toHaveBeenCalledTimes(2);
  });
  it.each([true, false])('主档已审核 %s 时均禁止越过子项锁改动态值，原有其他编辑保留', async (approvedFlag) => {
    const row = tech({ approvedFlag, measurementsApprovedFlag: true });
    const { draft, save, tab } = await start(row);
    draft().name = '修改其他字段';
    Reflect.set(draft().measurements[0], 'rowExtensions', { ext_num: ['1'] });
    await save();
    expect(tab()).toBe('measurements');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('当前只读'));
    expect(api.force).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
    expect(draft().name).toBe('修改其他字段');
    Reflect.deleteProperty(draft().measurements[0], 'rowExtensions');
    api.detail.mockResolvedValueOnce({ data: { ...row, version: 8, name: '修改其他字段' } });
    expect(await save()).toBe(true);
    expect(approvedFlag ? api.force : api.update).toHaveBeenCalledWith({ id: longId, version: 7, name: '修改其他字段' });
  });
});

describe('款号详情主档审核和阶段切换', () => {
  const item = (more: Partial<Item> = {}) => record({ designFlag: false, approvedFlag: false, ...more });
  const button = (root: TestNode, label: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === label);
  const reason = (root: TestNode, label: string) => button(root, label)?.parent?.props['aria-label'];
  const stage = (root: TestNode) => first(root, 'fields').props['stage-name'];
  it('单设计查询默认建设计款，无法转到无权阶段；撤权时详情清空', async () => {
    staff.denied.add('product:item:queryFormalItem');
    staff.denied.add('product:item:editFormalItem');
    const { root, draft, save } = await start();
    expect(stage(root)).toBe('设计款');
    draft().name = '春季款';
    api.detail.mockResolvedValueOnce(result({ name: '春季款', designFlag: true }));
    expect(await save()).toBe(true);
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ initialDesignFlag: true }));
    expect(button(root, '转正式款')).toBeUndefined();
    expect(button(root, '款号审核')).toBeDefined();
    staff.denied.add('product:item:queryDesignItem');
    await settle();
    expect(first(root, 'result').props.title).toContain('权限');
    expect(content(root)).not.toContain('春季款');
  });
  it('没有正式编辑仍可按独立权限审核、转款和允许下单，不能保存正文', async () => {
    staff.denied.add('product:item:editFormalItem');
    const { root, props } = await start(item({ orderAllowedFlag: false }));
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    for (const label of ['转设计款', '款号审核', '允许下单']) expect(button(root, label)?.props.disabled).toBe(false);
    expect(api.update).not.toHaveBeenCalled();
  });
  it('单设计权拒绝载入意外返回的正式款', async () => {
    staff.denied.add('product:item:queryFormalItem');
    const { root } = await start(item());
    expect(first(root, 'result').props.title).toContain('无权查看');
    expect(content(root)).not.toContain('KH01');
    expect(button(root, '款号审核')).toBeUndefined();
  });
  it('隐藏阶段的单设计可改，双查询却无正式编辑时不能猜测阶段', async () => {
    staff.hidden.add('designFlag');
    staff.denied.add('product:item:editFormalItem');
    staff.denied.add('product:item:queryFormalItem');
    const { root, props, panel } = await start(record());
    expect(props()['save-changes'] ?? props().saveChanges).toBeTypeOf('function');
    expect(stage(root)).toBe('');
    staff.denied.delete('product:item:queryFormalItem');
    await settle();
    expect(first(root, 'result').props.title).toContain('权限');
    api.detail.mockResolvedValueOnce(result());
    await panel.showModal(record());
    await settle();
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    expect(content(root)).not.toContain('正式款');
  });
  it.each([true, false])('新建和复制均按打开时入口建档，后续修改不提交阶段值，设计款=%s', async (flag) => {
    const source = flag ? record({ id: '10', code: '正式来源', designFlag: false }) : undefined;
    const { root, draft, props, save, selectTab, tab } = await start(source, !!source, flag);
    const label = flag ? '设计款' : '正式款';
    expect(stage(root)).toBe(label);
    expect(content(first(root, 'strong'))).toBe(label);
    draft().name = '冬季款';
    await selectTab('variants');
    api.detail.mockResolvedValueOnce(result({ name: '冬季款', designFlag: flag }));
    expect(await save()).toBe(true);
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ initialDesignFlag: flag }));
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('designFlag');
    expect(props().open).toBe(true);
    expect(tab()).toBe('variants');
    expect(stage(root)).toBe(label);
    draft().name = '春季款';
    api.detail.mockResolvedValueOnce(result({ name: '春季款', designFlag: flag, version: 8 }));
    expect(await save()).toBe(true);
    for (const key of ['designFlag', 'initialDesignFlag']) expect(api.update.mock.calls[0][0]).not.toHaveProperty(key);
  });
  it('新建回读阶段不符时锁定防重复保存，重读仍核对阶段', async () => {
    const { root, draft, props, save } = await start(undefined, false, true);
    draft().name = '设计款资料';
    api.detail.mockResolvedValueOnce(result({ designFlag: false }));
    expect(await save()).toBe(false);
    await settle();
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    expect(stage(root)).toBe('');
    api.detail.mockResolvedValueOnce(result({ designFlag: false }));
    await click(root, '重新读取');
    expect(stage(root)).toBe('');
    api.detail.mockResolvedValueOnce(result({ designFlag: true }));
    await click(root, '重新读取');
    expect(stage(root)).toBe('设计款');
    expect(api.create).toHaveBeenCalledOnce();
  });
  it('隐藏阶段时不展示和提交，默认值完全由服务端判断', async () => {
    staff.hidden.add('designFlag');
    const { root, draft, save } = await start(undefined, false, true);
    expect(stage(root)).toBe('');
    expect(content(root)).not.toContain('设计款');
    draft().name = '上衣';
    api.detail.mockResolvedValueOnce(result());
    expect(await save()).toBe(true);
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('initialDesignFlag');
  });
  it('只有新增权时沿用建档流程，不提交默认款类，也不取无权详情', async () => {
    staff.denied.add('product:item:query');
    const { root, draft, save, props } = await start(undefined, false, true);
    expect(stage(root)).toBe('');
    draft().name = '上衣';
    expect(await save()).toBe(false);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('initialDesignFlag');
    expect(api.detail).not.toHaveBeenCalled();
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
  });
  it('转款动作权限独立于查询，撤回阶段字段立即清空页面', async () => {
    staff.denied.add('product:item:formalize');
    const { root, draft, save } = await start(undefined, false, true);
    expect(stage(root)).toBe('设计款');
    draft().name = '上衣';
    api.detail.mockResolvedValueOnce(result({ designFlag: true }));
    expect(await save()).toBe(true);
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ initialDesignFlag: true }));
    expect(button(root, '转正式款')).toBeUndefined();
    expect(button(root, '款号审核')).toBeDefined();
    staff.hidden.add('designFlag');
    await settle();
    expect(content(root)).not.toContain('设计款');
    expect(first(root, 'result').props.title).toContain('权限');
  });

  it('未授审核和修改权时仍能独立允许、取消下单，原页签回读标记和时间', async () => {
    staff.hidden.add('approvedFlag');
    staff.hidden.add('designFlag');
    staff.denied.add('product:item:update');
    const { root, props, draft, tab, selectTab } = await start(record({ orderAllowedFlag: false }));
    await selectTab('materials');
    expect(button(root, '款号审核')).toBeUndefined();
    expect(reason(root, '取消下单')).toContain('只能取消');
    await click(root, '允许下单');
    expect(content(root)).toContain('不会创建订单');
    api.detail.mockResolvedValueOnce(result({ version: 8, orderAllowedFlag: true, orderAllowedTime: '2026-12-31 09:15:00' }));
    await click(root, '确认允许下单');
    expect(api.allowOrder).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(tab()).toBe('materials');
    expect(content(root)).toContain('已允许下单');
    expect(first(root, 'summary').props.fields).toEqual([
      { key: 'orderAllowedFlag', title: '允许下单', text: '是' },
      { key: 'orderAllowedTime', title: '允许下单时间', text: '2026-12-31 09:15:00' },
    ]);
    expect(button(root, '允许下单')?.props.disabled).toBe(true);
    await click(root, '取消下单');
    expect(content(root)).toContain('已有订单不受影响');
    api.detail.mockResolvedValueOnce(result({ version: 9, orderAllowedFlag: false, orderAllowedTime: null }));
    await click(root, '确认取消下单');
    expect(api.cancelOrder).toHaveBeenCalledWith({ rows: [{ id: longId, version: 8 }] });
    expect(first(root, 'summary').props.fields.map((entry: { text: string }) => entry.text)).toEqual(['否', '—']);
    expect(draft().version).toBe(9);
    expect(props().open).toBe(true);
    expect(props().dirty).toBe(false);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
  });
  it('下单许可锁定普通保存与动态字段单改，撤销后可以用新版本编辑', async () => {
    staff.hidden.add('orderAllowedTime');
    const { root, props, draft, save } = await start(item({ orderAllowedFlag: false }));
    const originalSave = props()['save-changes'] ?? props().saveChanges;
    await click(root, '允许下单');
    api.detail.mockResolvedValueOnce({ data: item({ version: 8, orderAllowedFlag: true }) });
    await click(root, '确认允许下单');
    expect(first(root, 'alert').props.message).toContain('请先取消下单');
    expect(first(root, 'summary').props.fields).toHaveLength(1);
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    design.patch.value = { ext_part: ['不能绕过锁定'] };
    await originalSave();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
    design.patch.value = {};
    await click(root, '取消下单');
    api.detail.mockResolvedValueOnce({ data: item({ version: 9, orderAllowedFlag: false }) });
    await click(root, '确认取消下单');
    draft().name = '夹克改版';
    api.detail.mockResolvedValueOnce({ data: item({ name: '夹克改版', version: 10, orderAllowedFlag: false }) });
    expect(await save()).toBe(true);
    expect(api.update).toHaveBeenCalledWith({ id: longId, version: 9, name: '夹克改版' });
  });
  it('已审且允许下单的独立启用款，原强改入口仍可仅改动态字段', async () => {
    const { root, save } = await start(item({ approvedFlag: true, orderAllowedFlag: true }));
    expect(button(root, '强制修改已审款号')).toBeDefined();
    design.patch.value = { ext_part: ['只改备注'] };
    api.detail.mockResolvedValueOnce({ data: item({ version: 8, approvedFlag: true, orderAllowedFlag: true }) });
    expect(await save()).toBe(true);
    expect(api.force).toHaveBeenCalledWith({ id: longId, version: 7, extensions: { ext_part: ['只改备注'] } });
    expect(api.update).not.toHaveBeenCalled();
    expect(api.cancelOrder).not.toHaveBeenCalled();
  });
  it('时间查看权不授予标记查看或操作权，单项撤权会中止确认', async () => {
    staff.denied.add('product:item:cancelOrder');
    const { root } = await start(item({ orderAllowedFlag: false }));
    expect(button(root, '取消下单')).toBeUndefined();
    await click(root, '允许下单');
    const confirm = button(root, '确认允许下单')!;
    staff.hidden.add('orderAllowedFlag');
    await settle();
    expect(button(root, '允许下单')).toBeUndefined();
    expect(button(root, '确认允许下单')).toBeUndefined();
    expect(first(root, 'summary').props.fields).toEqual([]);
    expect(content(root)).not.toContain('未允许下单');
    await confirm.props.onClick();
    expect(api.allowOrder).not.toHaveBeenCalled();
  });
  it('取消后授权可见的时间未清空，保持窗口并拦截旧版本重发', async () => {
    const { root, draft } = await start(item({ orderAllowedFlag: true, orderAllowedTime: '2026-12-31 09:15:00' }));
    await click(root, '取消下单');
    api.detail.mockResolvedValueOnce({ data: item({ version: 8, orderAllowedFlag: false, orderAllowedTime: '2026-12-31 09:15:00' }) });
    await click(root, '确认取消下单');
    expect(api.success).not.toHaveBeenCalled();
    expect(reason(root, '取消下单')).toContain('先核对');
    expect(draft().version).toBe(7);
    api.detail.mockResolvedValueOnce({ data: item({ version: 8, orderAllowedFlag: false }) });
    await click(root, '重新读取');
    expect(api.cancelOrder).toHaveBeenCalledOnce();
    expect(draft().version).toBe(8);
  });

  it('独立授权可在只读详情连续审核和反审核，回填新版本、停留页签，不会调用普通保存', async () => {
    staff.denied.add('product:item:update');
    const { root, props, draft, selectTab, tab } = await start(item());
    await selectTab('materials');
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    expect(content(root)).toContain('款号未审核');
    expect(reason(root, '款号反审核')).toContain('已审核款号');
    await click(root, '款号审核');
    expect(content(root)).toContain('KH01 · 夹克');
    api.detail.mockResolvedValueOnce({ data: item({ approvedFlag: true, version: 8 }) });
    await click(root, '确认款号审核');
    expect(api.batchApprove).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(api.reload).toHaveBeenCalledWith(longId);
    expect(tab()).toBe('materials');
    expect(draft().version).toBe(8);
    expect(content(root)).toContain('款号已审核');
    expect(reason(root, '转设计款')).toContain('先反审核');
    await click(root, '款号反审核');
    api.detail.mockResolvedValueOnce({ data: item({ version: 9 }) });
    await click(root, '确认款号反审核');
    expect(api.batchRevoke).toHaveBeenCalledWith({ rows: [{ id: longId, version: 8 }] });
    expect(props().open).toBe(true);
    expect(props().dirty).toBe(false);
    expect(api.resync).toHaveBeenCalledTimes(2);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.force).not.toHaveBeenCalled();
  });
  const formalTime = '2026-12-31 09:00:00';
  const combo = {
    disabledFlag: false, splitBrandFlag: false,
    colors: [{ id: '11', version: 1, code: 'H', name: '红', sortOrder: 1, disabledFlag: false }],
    sizes: [{ id: '12', version: 1, code: 'S', name: '小', sortOrder: 1, disabledFlag: false }],
  };
  const sku = { id: '991', version: 1, itemColorId: '11', itemSizeId: '12', barcode: 'X001', disabledFlag: true };
  const mode = (root: TestNode) => all(root).find(el => el.props['aria-label'] === '转正后的款号');
  const code = (root: TestNode) => all(root).find(el => el.props.placeholder === '填写正式款号');
  const generate = (root: TestNode) => all(root).find(el => el.props['aria-label'] === '同时补齐货品规格');
  it('手填新号仅提交去空格后的款号，查重失败留窗可纠正；原款号补入空设计号并原页回读', async () => {
    staff.denied.add('product:item:generate');
    staff.denied.add('product:item:editFormalItem');
    const { root, draft, selectTab, tab } = await start(item({ ...combo, designFlag: true }));
    await selectTab('variants');
    await click(root, '转正式款');
    expect(mode(root)?.props.value).toBe('keep');
    expect(generate(root)).toBeUndefined();
    mode(root)!.props['onUpdate:value']('manual');
    await settle();
    for (const invalid of ['   ', 'X'.repeat(65)]) {
      code(root)!.props['onUpdate:value'](invalid);
      await settle();
      const confirm = button(root, '确认转正式款')!;
      expect(confirm.props.disabled).toBe(true);
      await confirm.props.onClick();
      expect(api.formalize).not.toHaveBeenCalled();
    }
    code(root)!.props['onUpdate:value'](' OLD ');
    await settle();
    api.formalize.mockRejectedValueOnce({ code: 30001, msg: '款号已存在' });
    await click(root, '确认转正式款');
    expect(content(root)).toContain('款号已存在');
    expect(code(root)?.props.value).toBe(' OLD ');
    expect(draft()).toMatchObject({ version: 7, code: 'KH01' });
    code(root)!.props['onUpdate:value']('  Z2026  ');
    await settle();
    api.detail.mockResolvedValueOnce({ data: item({ ...combo, version: 8, code: 'Z2026', designNo: 'KH01', formalTime }) });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenLastCalledWith({ rows: [{ id: longId, version: 7 }], itemCode: 'Z2026' });
    expect(tab()).toBe('variants');
    expect(draft()).toMatchObject({ version: 8, code: 'Z2026', designNo: 'KH01' });
    expect(stage(root)).toBe('正式款');
    expect(first(root, 'summary').props.fields).toContainEqual({ key: 'formalTime', title: '转正式款时间', text: formalTime });
    expect(api.update).not.toHaveBeenCalled();
  });
  it('转正自动改号与补齐规格只提交一次，保留已有设计号，回读缺时间、错号或规格不足均不放行', async () => {
    const memory = { getItem: vi.fn(), setItem: vi.fn() };
    vi.stubGlobal('localStorage', memory);
    staff.locked.add('designNo');
    const source = { ...combo, designNo: 'D1' };
    const { root, draft } = await start(item({ ...source, designFlag: true }));
    await click(root, '转正式款');
    expect(generate(root)?.props.checked).toBe(true);
    mode(root)!.props['onUpdate:value']('auto');
    await settle();
    const after = item({ ...source, version: 8, code: 'X2', formalTime, skus: [sku] });
    api.detail.mockResolvedValueOnce({ data: { ...after, formalTime: null } });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }], generateSkus: true, autoGenerateItemCode: true });
    for (const change of [{ code: 'KH01' }, { designNo: 'KH01' }, { skus: [] }, { skus: [{ ...sku, itemColorId: '99' }] }, { skus: [{ ...sku, itemBrandId: '8' }] }, { version: 9 }]) {
      api.detail.mockResolvedValueOnce({ data: { ...after, ...change } });
      await click(root, '重新读取');
      expect(button(root, '重新读取')).toBeDefined();
    }
    expect(memory.setItem).not.toHaveBeenCalledWith(expect.stringContaining('formalize-skus'), 'yes');
    api.detail.mockResolvedValueOnce({ data: after });
    await click(root, '重新读取');
    expect(draft()).toMatchObject({ version: 8, code: 'X2', designNo: 'D1' });
    expect(api.formalize).toHaveBeenCalledOnce();
    expect(api.generate).not.toHaveBeenCalled();
  });
  it('缺款色、款码和分品牌条件时能定位对应资料，也可仅转正式款并记住经回读的选择', async () => {
    const memory = { getItem: vi.fn(), setItem: vi.fn() };
    vi.stubGlobal('localStorage', memory);
    const source = { ...combo, splitBrandFlag: true, brands: [], colors: [], sizes: [{ ...combo.sizes[0], disabledFlag: true }] };
    const { root, tab } = await start(item({ ...source, designFlag: true }));
    await click(root, '转正式款');
    for (const text of ['启用至少一个款色', '启用至少一个款码', '关联可用品牌']) expect(content(root)).toContain(text);
    expect(button(root, '确认转正式款')?.props.disabled).toBe(true);
    await click(root, '前往款色与款码');
    expect(tab()).toBe('variants');
    expect(button(root, '确认转正式款')).toBeUndefined();
    await click(root, '转正式款');
    await click(root, '前往关联品牌');
    expect(tab()).toBe('relations');
    expect(api.formalize).not.toHaveBeenCalled();
    await click(root, '转正式款');
    await click(root, '取消补规格，仅转正式款');
    expect(generate(root)?.props.checked).toBe(false);
    api.detail.mockResolvedValueOnce({ data: item({ ...source, version: 8, formalTime }) });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(stage(root)).toBe('正式款');
    expect(memory.setItem).toHaveBeenCalledWith(expect.stringMatching(/formalize-skus:.*:101$/), 'no');
  });
  it('已有未引用规格可退回设计款，保留转正历史，再转正沿用原号且只补缺失组合', async () => {
    const source = { ...combo, skus: [sku], formalTime };
    const { root, draft } = await start(item(source));
    expect(button(root, '转设计款')?.props.disabled).toBe(false);
    await click(root, '转设计款');
    const returned = item({ ...source, designFlag: true, version: 8 });
    api.detail.mockResolvedValueOnce({ data: { ...returned, skus: [] } });
    await click(root, '确认转设计款');
    api.detail.mockResolvedValueOnce({ data: { ...returned, skus: [{ ...sku, barcode: 'CHANGED' }] } });
    await click(root, '重新读取');
    api.detail.mockResolvedValueOnce({ data: returned });
    await click(root, '重新读取');
    expect(api.toDesign).toHaveBeenCalledOnce();
    expect(api.toDesign).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(stage(root)).toBe('设计款');
    await click(root, '转正式款');
    expect(content(root)).toContain('已有货品规格');
    expect(mode(root)).toBeUndefined();
    api.detail.mockResolvedValueOnce({ data: item({ ...source, version: 9 }) });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 8 }], generateSkus: true });
    expect(draft()).toMatchObject({ version: 9, code: 'KH01', skus: [sku] });
    expect(api.generate).not.toHaveBeenCalled();
  });
  it.each(['无修改权', '隐藏设计号', '空白设计号只读', '允许下单'])('%s 仍可原码转正，隐藏时间字段不参与回读', async (kind) => {
    staff.hidden.add('formalTime');
    staff.hidden.add('productBarcode.barcode');
    if (kind === '无修改权') staff.denied.add('product:item:update');
    if (kind === '隐藏设计号') staff.hidden.add('designNo');
    if (kind === '空白设计号只读') staff.locked.add('designNo');
    const source = { ...combo, orderAllowedFlag: kind === '允许下单' };
    const { root } = await start(item({ ...source, designFlag: true }));
    await click(root, '转正式款');
    expect(mode(root)).toBeUndefined();
    expect(generate(root)).toBeUndefined();
    if (source.orderAllowedFlag) expect(content(root)).toContain('请先取消下单');
    api.detail.mockResolvedValueOnce({ data: item({ ...source, version: 8 }) });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(stage(root)).toBe('正式款');
    expect(first(root, 'summary').props.fields).not.toContainEqual(expect.objectContaining({ key: 'formalTime' }));
  });
  it('手填与原款号一致不会请求改号，权限更新后旧确认不可重复提交', async () => {
    const { root } = await start(item({ designFlag: true }));
    await click(root, '转正式款');
    mode(root)!.props['onUpdate:value']('manual');
    await settle();
    code(root)!.props['onUpdate:value'](' KH01 ');
    await settle();
    expect(content(root)).toContain('与原款号相同');
    const prior = button(root, '确认转正式款')!;
    api.formalize.mockRejectedValueOnce({ code: 30001, msg: '请核对' });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    staff.hidden.add('designFlag');
    await settle();
    await prior.props.onClick();
    expect(button(root, '确认转正式款')).toBeUndefined();
    expect(api.formalize).toHaveBeenCalledOnce();
  });
  it('阶段往返只提交款号版本，保留编码，不自动生成规格', async () => {
    const { root, draft, selectTab, tab } = await start(item(), false, true);
    expect(stage(root)).toBe('正式款');
    await selectTab('materials');
    expect(button(root, '转正式款')).toBeUndefined();
    await click(root, '转设计款');
    api.detail.mockResolvedValueOnce({ data: item({ designFlag: true, version: 8 }) });
    await click(root, '确认转设计款');
    expect(api.toDesign).toHaveBeenCalledWith({ rows: [{ id: longId, version: 7 }] });
    expect(api.reload).toHaveBeenLastCalledWith(longId, true);
    expect(stage(root)).toBe('设计款');
    expect(tab()).toBe('materials');
    expect(button(root, '转设计款')).toBeUndefined();
    await click(root, '转正式款');
    expect(content(root)).toContain('另行生成');
    api.detail.mockResolvedValueOnce({ data: item({ version: 9, formalTime: '2026-12-31 09:01:00' }) });
    await click(root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: longId, version: 8 }] });
    expect(api.reload).toHaveBeenLastCalledWith(longId, false);
    expect(stage(root)).toBe('正式款');
    expect(tab()).toBe('materials');
    expect(draft()).toMatchObject({ code: 'KH01', version: 9 });
    expect(api.generate).not.toHaveBeenCalled();
  });
  it('只读详情按服务端阶段显示，未取得阶段时不猜测，复制及套装子款不切换入口', async () => {
    staff.denied.add('product:item:update');
    staff.denied.add('product:item:design');
    const { root, panel, props } = await start(item({ designFlag: true }));
    expect(stage(root)).toBe('设计款');
    expect(button(root, '转正式款')).toBeDefined();
    expect(button(root, '转设计款')).toBeUndefined();
    expect(button(root, '保存')).toBeUndefined();
    expect(props()['save-changes']).toBeUndefined();
    api.detail.mockResolvedValueOnce(result({ designFlag: false }));
    expect(await panel.showModal({ id: longId })).toBe(false);
    await settle();
    expect(stage(root)).toBe('正式款');
    expect(button(root, '转设计款')).toBeUndefined();
    api.detail.mockResolvedValueOnce(result());
    expect(await panel.showModal({ id: longId })).toBeUndefined();
    await settle();
    expect(stage(root)).toBe('');
    expect(button(root, '转正式款')).toBeUndefined();
    expect(button(root, '转设计款')).toBeUndefined();
    api.detail.mockResolvedValueOnce(result({ designFlag: true, ownerSetId: '41' }));
    expect(await panel.showModal({ id: longId, ownerSetId: '41' })).toBeUndefined();
    api.detail.mockResolvedValueOnce(result({ designFlag: true }));
    expect(await panel.showModal({ id: longId }, true)).toBeUndefined();
  });
  it('切换账号时上一账号的详情、待确认操作和迟到读取都不能沿用', async () => {
    const { root, panel, draft } = await start(item());
    await click(root, '转设计款');
    const submit = button(root, '确认转设计款')!;
    staff.id = '102';
    await settle();
    expect(draft().id).toBeUndefined();
    expect(content(root)).not.toContain('KH01');
    await submit.props.onClick();
    expect(api.toDesign).not.toHaveBeenCalled();
    let finish!: (result: unknown) => void;
    api.detail.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = panel.showModal({ id: longId });
    staff.id = '103';
    finish(result({ designFlag: true }));
    expect(await pending).toBeUndefined();
    expect(draft().id).toBeUndefined();
    expect(content(root)).not.toContain('设计款');
  });
  it('主档、动态字段和路线草稿均阻止流转，确认窗口打开后还要重新判断', async () => {
    const routeChanged = ref(false);
    const techChanged = ref(false);
    api.routeDirty.mockImplementation(() => routeChanged.value);
    api.techVisible.mockReturnValue(true);
    api.techDirty.mockImplementation(() => techChanged.value);
    const { root, draft } = await start(item());
    draft().name = '待核对';
    await settle();
    expect(reason(root, '款号审核')).toContain('先保存');
    draft().name = '夹克';
    design.patch.value = { ext_note: ['调整版型'] };
    await settle();
    expect(reason(root, '转设计款')).toContain('先保存');
    design.patch.value = {};
    routeChanged.value = true;
    await settle();
    expect(reason(root, '转设计款')).toContain('款工艺路线');
    routeChanged.value = false;
    techChanged.value = true;
    await settle();
    expect(reason(root, '款号审核')).toContain('用料与包装');
    techChanged.value = false;
    await settle();
    await click(root, '款号审核');
    const confirm = button(root, '确认款号审核')!;
    draft().name = '草稿不能丢';
    await confirm.props.onClick();
    await settle();
    expect(confirm.props.disabled).toBe(true);
    expect(api.batchApprove).not.toHaveBeenCalled();
    expect(draft().name).toBe('草稿不能丢');
  });
  it('阶段、审核字段和操作权限分别控制，撤权即撤下确认窗口与原有资料', async () => {
    staff.hidden.add('designFlag');
    staff.hidden.add('code');
    staff.hidden.add('name');
    staff.denied.add('product:item:batchRevoke');
    const { root } = await start(item());
    expect(button(root, '款号反审核')).toBeUndefined();
    expect(button(root, '转设计款')).toBeUndefined();
    expect(button(root, '转正式款')).toBeUndefined();
    expect(content(root)).not.toContain('正式款');
    await click(root, '款号审核');
    expect(content(root)).not.toContain('KH01');
    expect(content(root)).not.toContain('夹克');
    const confirm = button(root, '确认款号审核')!;
    staff.hidden.add('approvedFlag');
    await settle();
    expect(button(root, '款号审核')).toBeUndefined();
    expect(button(root, '确认款号审核')).toBeUndefined();
    await confirm.props.onClick();
    expect(api.batchApprove).not.toHaveBeenCalled();
  });
  it('业务拒绝保留详情及确认，已写但回读状态不符只能重新读取', async () => {
    const { root, draft } = await start(item());
    api.batchApprove.mockRejectedValueOnce({ code: 30001 });
    await click(root, '款号审核');
    await click(root, '确认款号审核');
    expect(button(root, '确认款号审核')?.props.disabled).toBe(false);
    expect(api.reload).not.toHaveBeenCalled();
    api.detail.mockResolvedValueOnce({ data: item({ version: 8 }) });
    await click(root, '确认款号审核');
    expect(api.success).not.toHaveBeenCalled();
    expect(button(root, '确认款号审核')).toBeUndefined();
    expect(reason(root, '款号审核')).toContain('先核对');
    expect(draft().version).toBe(7);
    api.detail.mockResolvedValueOnce({ data: item({ approvedFlag: true, version: 8 }) });
    await click(root, '重新读取');
    expect(draft().version).toBe(8);
    expect(api.batchApprove).toHaveBeenCalledTimes(2);
  });
  it('套装组成只阻止转设计款，不影响主档审核，网络结果未明时禁止重发', async () => {
    const { root, draft } = await start(item({ setFlag: true, parts: [
      { childItemId: '22', quantity: 1, primaryFlag: true, sortOrder: 1 },
    ] }));
    expect(reason(root, '转设计款')).toContain('套装组成');
    api.batchApprove.mockRejectedValueOnce({ code: 30004 });
    await click(root, '款号审核');
    await click(root, '确认款号审核');
    expect(draft().parts).toHaveLength(1);
    expect(reason(root, '款号审核')).toContain('先核对');
    expect(button(root, '确认款号审核')).toBeUndefined();
    expect(api.batchApprove).toHaveBeenCalledOnce();
  });
  it.each([false, true])('未保存的款号不提供主档状态动作，复制=%s', async (copy) => {
    const { root } = await start(copy ? item() : undefined, copy);
    expect(button(root, '款号审核')).toBeUndefined();
    expect(button(root, '转设计款')).toBeUndefined();
  });
});

describe('款号保存与回填', () => {
  it.each([false, true])('新建或复制后直接编辑新记录，使用服务端发号和子行版本，复制=%s', async (copying) => {
    const { root, panel, props, draft, selectTab, tab, save } = await start(copying ? record({ id: '10', code: '源款' }) : undefined, copying);
    expect(props()['save-label'] ?? props().saveLabel).toBe('保存');
    draft().name = '童装';
    draft().colors.push({ code: 'R', name: '红', sortOrder: 1 });
    await selectTab('variants');
    const firstPane = first(root, 'tabs');
    api.detail.mockResolvedValueOnce(result({ name: '童装', colors: [{ id: '11', version: 4, code: 'R', name: '红', sortOrder: 1 }] }));
    expect(await save()).toBe(true);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.detail).toHaveBeenLastCalledWith(longId, undefined);
    expect(props().open).toBe(true);
    expect(props().dirty).toBe(false);
    expect(props().title).toContain('KH01');
    expect(panel.open).toBe(true);
    expect(tab()).toBe('variants');
    expect(first(root, 'tabs')).toBe(firstPane);
    expect(draft().colors[0]).toMatchObject({ id: '11', version: 4 });
    draft().colors[0].name = '绯红';
    api.detail.mockResolvedValueOnce(result({ name: '童装', version: 9, colors: [{ id: '11', version: 5, code: 'R', name: '绯红', sortOrder: 1 }] }));
    expect(await save()).toBe(true);
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: longId, version: 7, colors: [expect.objectContaining({ id: '11', version: 4, name: '绯红' })] })
    );
    expect(draft().version).toBe(9);
    expect(props().dirty).toBe(false);
    expect(api.resync).toHaveBeenCalledTimes(2);
    expect(api.reload).toHaveBeenCalledTimes(2);
  });
  it('只改动态值时确认框仅列出有改动且可见的本档字段，恢复后清空', async () => {
    const { props } = await start(record());
    const field = (code: string, name: string, active = true): Visible => ({
      field: { code, name, active, kind: 'TEXT', anchor: 'name', searchable: false, inList: false },
      create: true, edit: true, options: [],
    });
    design.fields.value = [field('ext_part', '部位'), field('ext_other', '其他'), field('ext_off', '已停用', false), field('ext_hidden', '隐藏列')];
    design.patch.value = { ext_part: [], ext_off: ['旧值'], ext_hidden: ['隐藏值'], ext_unknown: ['无权值'] };
    await settle();
    expect(props().dirty).toBe(true);
    expect(props()['extra-change-labels'] ?? props().extraChangeLabels).toEqual(['部位']);
    design.patch.value = {};
    await settle();
    expect(props().dirty).toBe(false);
    expect(props()['extra-change-labels'] ?? props().extraChangeLabels).toEqual([]);
  });
  it('已审款强改只提交扩展差异，保留工艺路线草稿与页签实例', async () => {
    const { root, props, save, selectTab, tab } = await start(record({ approvedFlag: true }));
    expect(props()['save-label'] ?? props().saveLabel).toBe('强制修改已审款号');
    await selectTab('route');
    const route = first(root, 'route');
    api.routeDirty.mockReturnValue(true);
    design.patch.value = { ext_part: ['已核对'] };
    api.detail.mockResolvedValueOnce(result({ approvedFlag: true, version: 12, extensions: { ext_part: ['已核对'] } }));
    expect(await save()).toBe(true);
    expect(api.force).toHaveBeenCalledWith({ id: longId, version: 7, extensions: { ext_part: ['已核对'] } });
    expect(props().dirty).toBe(false);
    expect(tab()).toBe('route');
    expect(first(root, 'route')).toBe(route);
    expect(design.values.value).toEqual({ ext_part: ['已核对'] });
    expect(api.success).toHaveBeenCalledWith(expect.stringContaining('工艺路线'));
  });
  it('通过套装打开内建款，保存后停在子款原页签，主动返回才切回来源', async () => {
    const parent = record({
      setFlag: true,
      parts: [{ id: '33', childItemId: '22', ownerSetId: longId, childName: '短袖', quantity: 1, sortOrder: 1, primaryFlag: true }],
    });
    const child = record({ id: '22', ownerSetId: longId, code: 'KH01-A', name: '短袖' });
    const { root, props, draft, selectTab, tab, save } = await start(parent);
    await selectTab('parts');
    api.detail.mockResolvedValueOnce({ data: child });
    await first(root, 'suit').props.onNavigate(child.id, longId, 'materials');
    await settle();
    expect(tab()).toBe('materials');
    draft().name = '短袖改版';
    api.detail.mockResolvedValueOnce({ data: { ...child, name: '短袖改版', version: 9 } });
    expect(await save()).toBe(true);
    expect(api.detail).toHaveBeenCalledTimes(3);
    expect(api.detail).toHaveBeenLastCalledWith('22', longId);
    expect(api.update).toHaveBeenCalledWith({ id: '22', ownerSetId: longId, version: 7, name: '短袖改版' });
    expect(tab()).toBe('materials');
    expect(props().title).toContain('KH01-A');
    api.detail.mockResolvedValueOnce({ data: parent });
    await click(root, '返回套装');
    expect(tab()).toBe('parts');
    expect(draft().id).toBe(longId);
  });
  it('两次子窗保存先后返回，父记录按最新版本回填且子窗不重建', async () => {
    const { root, draft, selectTab, tab } = await start(record());
    await selectTab('skus');
    const nested = first(root, 'sku-form');
    let finish!: (response: unknown) => void;
    api.detail.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    api.detail.mockResolvedValueOnce(result({ version: 13 }));
    const firstRead = nested.props.onReloadList();
    await settle();
    const secondRead = nested.props.onReloadList();
    finish(result({ version: 11 }));
    await Promise.all([firstRead, secondRead]);
    await settle();
    expect(first(root, 'sku-form')).toBe(nested);
    expect(tab()).toBe('skus');
    expect(draft().version).toBe(13);
    expect(api.detail).toHaveBeenCalledTimes(3);
  });
  it('保存成功后详情异常保留可见输入，只允许重新读取，不会重复建档', async () => {
    const { root, props, draft, save } = await start();
    draft().name = '卫衣';
    api.detail.mockRejectedValueOnce(new Error('读取超时'));
    expect(await save()).toBe(false);
    expect(props().open).toBe(true);
    expect(props().dirty).toBe(false);
    expect(first(root, 'alert').props.message).toContain('已保存');
    expect(api.error).not.toHaveBeenCalled();
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    api.detail.mockResolvedValueOnce(result({ name: '卫衣' }));
    await click(root, '重新读取');
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update).not.toHaveBeenCalled();
    expect(draft()).toMatchObject({ id: longId, version: 7, name: '卫衣' });
  });
  it.each(['无编号', '无响应体', '无查看权限', '返回了其他记录', '版本倒退'])('写入成功但%s时，禁止再次提交', async (scenario) => {
    const existing = scenario === '版本倒退';
    const { props, draft, save } = await start(existing ? record() : undefined);
    draft().name = '款号更正';
    if (scenario === '无编号') api.create.mockResolvedValueOnce({ data: undefined });
    else if (scenario === '无响应体') api.create.mockResolvedValueOnce(undefined);
    else if (scenario === '无查看权限') staff.denied.add('product:item:query');
    else api.detail.mockResolvedValueOnce(result(existing ? { version: 4 } : { id: '21' }));
    expect(await save()).toBe(false);
    expect(props().open).toBe(true);
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    if (scenario.startsWith('无')) expect(api.detail).not.toHaveBeenCalled();
  });
  it.each([true, false])('权限被撤回后立即清空草稿，区分写入和回读被拒，已写入=%s', async (saved) => {
    const { root, props, draft, save } = await start(record());
    draft().name = '注意数据权限';
    const endpoint = saved ? api.detail : api.update;
    endpoint.mockRejectedValueOnce({ code: 30005 });
    expect(await save()).toBe(false);
    await settle();
    expect(props().open).toBe(true);
    expect(draft().name).toBeUndefined();
    expect(first(root, 'result').props.title.includes('已保存')).toBe(saved);
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
  });
  it('业务校验失败保留修改，等待期间禁止重复发送，结果未知禁止重发', async () => {
    const { props, draft, save } = await start(record());
    draft().name = '冲锋衣';
    api.update.mockRejectedValueOnce({ code: 30001 });
    expect(await save()).toBe(false);
    expect(props().dirty).toBe(true);
    let fail!: (error: unknown) => void;
    api.update.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      })
    );
    const firstWrite = save();
    await save();
    expect(api.update).toHaveBeenCalledTimes(2);
    fail({});
    expect(await firstWrite).toBe(false);
    expect(props().open).toBe(true);
    expect(draft().name).toBe('冲锋衣');
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
  });
  it('登录资料回读时保留同权限草稿，收回字段权限才清空', async () => {
    const { root, props, draft } = await start(record());
    draft().name = '仍在编辑';
    staff.fieldPermissionMap = new Map([['productItem:name', { canView: true, canEdit: true }]]);
    await settle();
    expect(draft().name).toBe('仍在编辑');
    expect(props().dirty).toBe(true);
    staff.fieldPermissionMap = new Map();
    await settle();
    expect(draft().name).toBeUndefined();
    expect(first(root, 'result').props.title).toContain('权限');
  });
  it('晚到详情不会覆盖撤权后的空面板', async () => {
    const { root, props, draft, save } = await start(record());
    draft().name = '变更前的草稿';
    let finish!: (response: unknown) => void;
    api.detail.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const pending = save();
    await settle();
    staff.permissionVersion++;
    finish(result({ name: '无权数据' }));
    await pending;
    await settle();
    expect(draft().name).toBeUndefined();
    expect(props().open).toBe(true);
    expect(props()['save-changes'] ?? props().saveChanges).toBeUndefined();
    expect(first(root, 'result').props.title).toContain('权限');
  });
});

describe('回拷并保存款号', () => {
  async function browse(more: Partial<Item> = {}) {
    const { root, draft, selectTab, tab } = await start(record(more));
    await selectTab('order');
    api.sampleDetail.mockResolvedValueOnce({
      data: {
        id: '74',
        version: 4,
        status: 'APPROVED',
        styleId: longId,
        materials: [
          { id: '31', materialId: '21', materialName: '牛仔布', quantity: 2 },
          { id: '32', materialId: '22', materialName: '织带', quantity: 1 },
        ],
      },
    });
    await click(root, '回拷样单用料');
    const modal = first(root, 'modal');
    const group = first(modal, 'checkbox-group');
    const submit = async () => {
      await modal.props.onOk();
      await settle();
    };
    group.props['onUpdate:value'](['31']);
    await settle();
    return { modal, group, tab, draft, submit };
  }
  const source: Partial<Item> = {
    designFlag: true, approvedFlag: false, disabledFlag: false, splitBrandFlag: false,
    sizes: [{ id: '12', code: 'S', name: '小', sortOrder: 1, disabledFlag: false }],
    colors: [{ id: '11', code: 'H', name: '红', sortOrder: 1, disabledFlag: false }],
  };
  const saved = { ...source, version: 8, designFlag: false, formalTime: '2026-12-31 09:20:00' };
  const input = { id: longId, version: 7, sampleId: '74', sampleVersion: 4, lineIds: ['31'], clearLoss: false, replaceExisting: false };
  const option = (modal: TestNode, label: string) => all(modal).find(node => node.props['aria-label'] === label);
  async function choose(modal: TestNode, label: string, value = true) {
    option(modal, label)!.props['onUpdate:checked'](value);
    await settle();
  }
  it('设计款回拷默认不转正，取消转正同步清空补规格，两种参数都不发送', async () => {
    const { modal, submit } = await browse(source);
    expect(option(modal, '回拷时转正式款')?.props.checked).toBe(false);
    expect(option(modal, '回拷时补齐货品规格')).toBeUndefined();
    await choose(modal, '回拷时转正式款');
    expect(option(modal, '回拷时补齐货品规格')?.props.checked).toBe(false);
    await choose(modal, '回拷时补齐货品规格');
    await choose(modal, '回拷时转正式款', false);
    api.detail.mockResolvedValueOnce(result({ ...source, version: 8 }));
    await submit();
    expect(api.copySample).toHaveBeenCalledWith(input);
    expect(api.formalize).not.toHaveBeenCalled();
  });
  it('转正及补规格与回拷共一次请求，业务失败保留勾选，成功后按新阶段和版本继续回拷', async () => {
    const { modal, group, submit, tab } = await browse(source);
    await choose(modal, '回拷时转正式款');
    await choose(modal, '回拷时补齐货品规格');
    api.copySample.mockRejectedValueOnce({ code: 30001, msg: '请核对品牌' });
    await submit();
    expect(option(modal, '回拷时补齐货品规格')?.props.checked).toBe(true);
    expect(group.props.value).toEqual(['31']);
    const skus = [{ id: '10', version: 1, itemColorId: '11', itemSizeId: '12' }];
    api.detail.mockResolvedValueOnce(result({ ...saved, skus }));
    await submit();
    expect(api.copySample).toHaveBeenLastCalledWith({ ...input, designToItem: true, generateSkus: true });
    expect(api.reload).toHaveBeenLastCalledWith(longId, false);
    expect(tab()).toBe('order');
    expect(group.props.value).toEqual([]);
    expect(content(modal)).toContain('已处理 1 行');
    expect(option(modal, '回拷时转正式款')).toBeUndefined();
    group.props['onUpdate:value'](['32']);
    await settle();
    api.detail.mockResolvedValueOnce(result({ ...saved, version: 9, skus }));
    await submit();
    expect(api.copySample).toHaveBeenLastCalledWith({ ...input, version: 8, lineIds: ['32'] });
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.generate).not.toHaveBeenCalled();
  });
  it('缺款色缺款码阻止补规格，撤销勾选后仍可仅转正，提醒剩余用料受正式编辑权影响', async () => {
    staff.denied.add('product:item:editFormalItem');
    const { modal, group, submit } = await browse({ ...source, colors: [], sizes: [] });
    await choose(modal, '回拷时转正式款');
    await choose(modal, '回拷时补齐货品规格');
    expect(content(modal)).toContain('启用至少一个款色');
    expect(content(modal)).toContain('启用至少一个款码');
    expect(first(modal, 'alert').props.message).toContain('剩余用料');
    await submit();
    expect(api.copySample).not.toHaveBeenCalled();
    await choose(modal, '回拷时补齐货品规格', false);
    api.detail.mockResolvedValueOnce(result({ ...saved, colors: [], sizes: [] }));
    await submit();
    expect(api.copySample).toHaveBeenCalledWith({ ...input, designToItem: true });
    expect(group.props.disabled).toBe(true);
    expect(content(modal)).toContain('当前权限无法继续回拷');
    await submit();
    expect(api.copySample).toHaveBeenCalledOnce();
  });
  it.each(['formalize', 'queryFormalItem'])('移除 %s 不提供转正选项，原回拷仍可用', async (key) => {
    staff.denied.add('product:item:' + key);
    const { modal, submit } = await browse(source);
    expect(option(modal, '回拷时转正式款')).toBeUndefined();
    api.detail.mockResolvedValueOnce(result({ ...source, version: 8 }));
    await submit();
    expect(api.copySample).toHaveBeenCalledWith(input);
  });
  it('勾选后撤权不能静默降级普通回拷，回读仍为设计款时禁止重发', async () => {
    const { modal, submit } = await browse(source);
    await choose(modal, '回拷时转正式款');
    staff.denied.add('product:item:formalize');
    await settle();
    await submit();
    expect(api.copySample).not.toHaveBeenCalled();
    staff.denied.delete('product:item:formalize');
    await settle();
    api.detail.mockResolvedValueOnce(result({ ...source, version: 8 }));
    await submit();
    expect(first(modal, 'alert').props.message).toContain('已保存');
    await submit();
    expect(api.copySample).toHaveBeenCalledOnce();
  });
  it('保存失败保留选择，成功后留在原弹窗，连续回拷使用最新款号版本并排除已处理行', async () => {
    const { modal, group, tab, draft, submit } = await browse();
    expect(content(group)).toContain('面料 #21');
    expect(content(group)).not.toContain('面料 #31');
    api.copySample.mockRejectedValueOnce({ code: 30001 });
    await submit();
    expect(modal.props.open).toBe(true);
    expect(group.props.value).toEqual(['31']);
    api.copySample.mockResolvedValue({ data: undefined });
    api.detail.mockResolvedValueOnce(result({ version: 12 }));
    await submit();
    expect(modal.props.open).toBe(true);
    expect(tab()).toBe('order');
    expect(draft().version).toBe(12);
    expect(group.props.value).toEqual([]);
    expect(content(group)).toContain('已处理');
    expect(first(group, 'checkbox').props.disabled).toBe(true);
    group.props['onUpdate:value'](['31']);
    await submit();
    expect(api.copySample).toHaveBeenCalledTimes(2);
    group.props['onUpdate:value']([]);
    await settle();
    first(modal, 'checkbox').props.onChange();
    await settle();
    expect(group.props.value).toEqual(['32']);
    api.detail.mockResolvedValueOnce(result({ version: 15 }));
    await submit();
    expect(api.copySample).toHaveBeenLastCalledWith({
      id: longId,
      version: 12,
      sampleId: '74',
      sampleVersion: 4,
      lineIds: ['32'],
      replaceExisting: false,
      clearLoss: false,
    });
    expect(modal.props.open).toBe(true);
    expect(content(modal)).toContain('已处理 2 行');
    expect(draft().version).toBe(15);
    await submit();
    expect(api.copySample).toHaveBeenCalledTimes(3);
    modal.props.onCancel();
    await settle();
    expect(modal.props.open).toBe(false);
  });
  it('回拷成功但回读失败时停留并提示已保存，防止重复提交', async () => {
    const { modal, group, submit } = await browse();
    api.copySample.mockResolvedValueOnce({ data: undefined });
    api.detail.mockRejectedValueOnce(new Error('读取超时'));
    await submit();
    expect(modal.props.open).toBe(true);
    expect(group.props.disabled).toBe(true);
    expect(first(modal, 'alert').props.message).toContain('已保存');
    await submit();
    expect(api.copySample).toHaveBeenCalledOnce();
  });
});

describe('规格对照留在当前弹窗', () => {
  it('套装与子款有相同款内键时，各自投影对应档案。显示的新字段不写入对照草稿', async () => {
    const sku = { id: '81', version: 1, itemColorId: '1', itemSizeId: '2', disabledFlag: true };
    const parent = record({
      setFlag: true, colors: [{ id: '1', colorId: '31', code: 'R', name: '红', sortOrder: 1 }],
      sizes: [{ id: '2', sizeId: '32', code: 'M', name: '中', sortOrder: 1 }],
      skus: [sku], mappings: [],
      parts: [{ id: '11', childItemId: '21', childName: '短袖', quantity: 1, primaryFlag: true, sortOrder: 1 }],
    });
    const { root, selectTab } = await start(parent);
    await selectTab('skus');
    const table = first(root, 'table').props;
    const size = table.columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.size.list');
    expect(size.companyDisplay(table.rows[0])).toBe('尺码 #32');
    table.selection.onChange(['81']);
    await settle();
    api.detail.mockResolvedValueOnce(result({
      id: '21', colors: [{ id: '1', colorId: '41', code: 'R', name: '红', sortOrder: 1 }],
      sizes: [{ id: '2', sizeId: '42', code: 'M', name: '中', sortOrder: 1 }],
      skus: [{ ...sku, id: '91', disabledFlag: false }],
    }));
    await click(root, '套装对照');
    const pane = all(root).find((el) => el.type === 'panel' && el.props.title === '套装规格对照')!;
    const option = first(pane, 'select').props.options[0];
    expect(option.value).toBe('91');
    expect(option.reference).toContain('颜色 #41');
    expect(option.reference).toContain('尺码 #42');
    expect(option.reference).not.toContain('尺码 #32');
    expect(pane.props.dirty).toBe(false);
    expect(pane.props.draft.mappings[0]).toEqual({ partId: '11', childSkuId: '', rowExtensions: {} });
  });
  it('保存后重新取得对照主键和版本，下一次修改只更新该对照', async () => {
    const sku = { id: '81', version: 1, itemColorId: '1', itemSizeId: '2', disabledFlag: true };
    const parent = record({
      setFlag: true,
      skus: [sku],
      mappings: [],
      parts: [{ id: '11', childItemId: '21', childName: '短袖', quantity: 1, primaryFlag: true, sortOrder: 1 }],
    });
    const { root, selectTab, tab } = await start(parent);
    await selectTab('skus');
    first(root, 'table').props.selection.onChange(['81']);
    await settle();
    api.detail.mockResolvedValueOnce(result({ id: '21', skus: ['41', '42'].map((id) => ({ ...sku, id, disabledFlag: false })) }));
    await click(root, '套装对照');
    const mapping = () => all(root).find((el) => el.type === 'panel' && el.props.title === '套装规格对照')!;
    const pane = mapping();
    const saved = (id: string, version: number) => ({ id: '500', version, setSkuId: '81', partId: '11', childSkuId: id });
    first(pane, 'select').props['onUpdate:value']('41');
    await settle();
    api.detail.mockResolvedValueOnce(result({ ...parent, version: 11, mappings: [saved('41', 2)] }));
    await click(pane, '保存');
    expect(mapping()).toBe(pane);
    expect(pane.props.open).toBe(true);
    expect(pane.props.dirty).toBe(false);
    expect(pane.props.draft.mappings[0]).toMatchObject(saved('41', 2));
    expect(tab()).toBe('skus');
    expect(first(root, 'table').props.selection.selectedRowKeys).toEqual(['81']);
    first(pane, 'select').props['onUpdate:value']('42');
    await settle();
    api.detail.mockResolvedValueOnce(result({ ...parent, version: 18, mappings: [saved('42', 4)] }));
    await click(pane, '保存');
    expect(api.map).toHaveBeenLastCalledWith({ id: longId, version: 11 }, '81', [{ id: '500', version: 2, partId: '11', childSkuId: '42' }]);
    expect(pane.props.draft.mappings[0]).toMatchObject(saved('42', 4));
    first(pane, 'select').props['onUpdate:value']('41');
    await settle();
    api.map.mockRejectedValueOnce({ code: 30005 });
    await click(pane, '保存');
    expect(pane.props.open).toBe(true);
    expect(pane.props.draft).toBeUndefined();
    expect(first(pane, 'alert').props.message).toContain('权限');
  });
});
describe('草稿选中行匹配', () => {
  it('明细重排后按原主键或唯一业务组合定位，不把旧选择转到同位置的其他行', () => {
    const before = [{ id: '411', code: '旧编码' }, { code: '新码' }, { id: '399', code: '已删除' }];
    const after = [
      { id: '378', code: '新码' },
      { id: '411', code: '更正编码' },
      { id: '398', code: '已删除' },
    ];
    const locate = savedRows(before, after, (row) => row.code);
    expect(before.map(locate)).toEqual([after[1], after[0], undefined]);
  });
  it('多行用料具有相同组合时不猜测对应关系', () => {
    type Row = { id?: string; code: string };
    const before: Row[] = [{ code: '底布' }, { code: '底布' }];
    const after: Row[] = [
      { id: '1', code: '底布' },
      { id: '2', code: '底布' },
    ];
    expect(savedRows(before, after, (row) => row.code)(before[0])).toBeUndefined();
    expect(savedRows(before.slice(0, 1), after, (row) => row.code)(before[0])).toBeUndefined();
  });
});
