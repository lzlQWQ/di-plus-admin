import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { allocationRequest, allocationOptions } from '/@/components/business/stock/allocation-options';
import { archiveOptions, confirmArchive, describeArchive } from '/@/components/business/archive-options';
import EntryField from '/@/components/business/stock/components/entry-field.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), session: 1 }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => api.session,
  isCurrentSession: (stamp: number) => stamp === api.session,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: () => ({ loading: ref(false), failed: ref(false), columns: ref([]) }),
}));
const denied = reactive(new Set<string>());
const user = {
  permissionsReady: true,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key + '.write'),
};
const fixture = { value: '9123456789012345678', label: '0017 · 演练资料' };
const dispose: Array<() => void> = [];
beforeEach(() => {
  denied.clear();
  api.getRequest.mockReset().mockResolvedValue({ data: [fixture] });
});
afterEach(() => {
  dispose.splice(0).forEach(fn => fn());
  expect(api.postRequest).not.toHaveBeenCalled();
  expect(api.putRequest).not.toHaveBeenCalled();
});

function mount(field: 'customerId' | 'warehouseId', filter = false) {
  const state = reactive({ readonly: false, show: true, row: {} });
  const host = node('root');
  const onChange = vi.fn();
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(EntryField, { kind: 'allocate', row: state.row, field, label: '资料', onChange, readonly: state.readonly,
      showReference: state.show, allocationMode: filter ? undefined : 'create', warehouseFilter: filter }),
  }));
  app.config.warnHandler = () => {};
  for (const name of ['a-select', 'a-modal', 'a-button', 'a-input', 'a-pagination', 'a-alert']) app.component(name, container(name));
  app.mount(host);
  dispose.push(() => app.unmount());
  const find = (type: string) => all(host).find(t => t.type === type)?.props;
  const control = () => all(host).find(t => t.props.class === 'browse-control')?.props;
  const open = async () => {
    control()!.onDblclickCapture({ target: {}, stopPropagation: vi.fn(), preventDefault: vi.fn() });
    await settle();
  };
  const enter = async (term: string) => {
    const target = find('a-input')!;
    target['onUpdate:value'](term);
    await settle();
    await target.onKeydown({ key: 'Enter', keyCode: 13, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    await settle();
  };
  const choose = () => {
    const table = find('table')!;
    table['custom-row'](table['data-source'][0]).onDblclick({ target: {}, stopPropagation: vi.fn(), preventDefault: vi.fn() });
  };
  return { state, onChange, control, open, find, enter, choose };
}

describe('配货表头客户与操作仓浏览', () => {
  it.each(['customerId', 'warehouseId'] as const)('%s 双击与编码查找保留长主键，唯一精确匹配先复查再带入', async field => {
    const ui = mount(field);
    expect(api.getRequest).not.toHaveBeenCalled();
    await ui.open();
    expect(ui.find('a-select')!.disabled).toBe(true);
    await ui.enter('001');
    expect(ui.onChange).not.toHaveBeenCalled();
    await ui.enter('0017');
    expect(api.getRequest).toHaveBeenCalledTimes(4);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/options/' + field, expect.objectContaining({ keyword: '0017' }));
    expect(ui.onChange).toHaveBeenCalledExactlyOnceWith(fixture.value, fixture);
    expect(ui.find('a-modal')).toBeUndefined();
    expect(ui.find('a-select')!.disabled).toBe(false);
  });
  it('客户无编码权时不按标签前缀自动带入，保留双击确认', async () => {
    denied.add('customer.code');
    const ui = mount('customerId');
    await ui.open();
    await ui.enter('0017');
    expect(ui.onChange).not.toHaveBeenCalled();
    ui.choose();
    await settle();
    expect(ui.onChange).toHaveBeenCalledExactlyOnceWith(fixture.value, fixture);
  });
  it('表头原下拉保持操作仓范围，列表筛选仍只用 warehouseFilter，取消浏览不改变原值', async () => {
    const list = mount('warehouseId', true);
    expect(list.control()).toBeUndefined();
    list.find('a-select')!.onDropdownVisibleChange(true);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/options/warehouseFilter', expect.anything());
    const form = mount('warehouseId');
    await form.open();
    form.find('a-modal')!.onCancel();
    await settle();
    expect(form.onChange).not.toHaveBeenCalled();
    form.find('a-select')!.onDropdownVisibleChange(true);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/options/warehouseId', expect.anything());
    form.find('a-select')!.onChange(fixture.value);
    expect(form.onChange).toHaveBeenCalledExactlyOnceWith(fixture.value, fixture);
  });
  it.each(['stock:allocate:add', 'stockAllocateCreate.warehouseId.write', 'basic:warehouse:query', 'basicWarehouse.code',
    'basicWarehouse.name', 'stockAllocate.warehouseId'])('撤销 %s 后旧请求不得访问接口', async deniedKey => {
    const request = allocationRequest('allocate', 'warehouseId', 'create')!;
    expect(describeArchive(request).source).toBe('basicWarehouse');
    denied.add(deniedKey);
    expect(allocationRequest('allocate', 'warehouseId', 'create')).toBeUndefined();
    expect(await allocationOptions(request)).toEqual([]);
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('新建与修改权分开，其他单据、列表仓筛选和批次不得复用', () => {
    denied.add('stockAllocate.customerId.write');
    expect(allocationRequest('allocate', 'customerId', 'edit')).toBeUndefined();
    expect(allocationRequest('allocate', 'customerId', 'create')).toBeDefined();
    expect(allocationRequest('sale', 'warehouseId', 'edit')).toBeUndefined();
    expect(allocationRequest('allocate', 'warehouseFilter', 'create')).toBeUndefined();
    expect(allocationRequest('allocate', 'lotId', 'create')).toBeUndefined();
  });
  it.each(['lock', 'source', 'code', 'hide', 'draft', 'session'] as const)('二次复查中发生 %s，不接受迟到结果', async reason => {
    const ui = mount('customerId');
    await ui.open();
    let finish!: (value: unknown) => void;
    api.getRequest.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    ui.choose();
    await settle();
    if (reason === 'lock') ui.state.readonly = true;
    if (reason === 'source') denied.add('customer:archive:query');
    if (reason === 'code') denied.add('customer.code');
    if (reason === 'hide') ui.state.show = false;
    if (reason === 'draft') ui.state.row = {};
    if (reason === 'session') api.session++;
    await settle();
    finish({ data: [fixture] });
    await settle();
    expect(ui.onChange).not.toHaveBeenCalled();
    if (reason !== 'session') expect(ui.find('a-modal')).toBeUndefined();
  });
  it('内置来源授权与主键一起复核，停用、重名换键、版本变化及重复主键均拒绝', async () => {
    const request = allocationRequest('allocate', 'customerId', 'edit')!;
    const query = [request, '0017', 1, 10, user.canViewField] as const;
    api.getRequest.mockResolvedValueOnce({ data: [{ ...fixture, version: 1 }] });
    const row = (await archiveOptions(...query)).rows[0];
    for (const data of [[{ ...fixture, version: 1, disabledFlag: true }], [{ ...fixture, version: 1, status: 0 }],
      [{ ...fixture, version: 1, value: '8' }], [{ ...fixture, version: 2 }], [{ ...fixture, version: 1 }, { ...fixture, version: 1 }]]) {
      api.getRequest.mockResolvedValueOnce({ data });
      expect(await confirmArchive(request, row, '0017', 1, 10, user.canViewField)).toBeUndefined();
    }
  });
});
