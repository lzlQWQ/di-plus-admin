import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';

const queryList = vi.hoisted(() => vi.fn());
const references = vi.hoisted(() => vi.fn());
const dynamicResources = new Set<string>();
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => ({ getRequest: references }));
vi.mock('/@/api/business/srm/directory/directory-api', () => ({ directoryApi: { queryList } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const fabric: DirectoryVO = {
  id: '9007199254740993031',
  version: 1,
  mainName: '面料',
  firstName: '网布',
  name: '网纱',
  enabled: true,
  code: 'FAB-0001',
  materialCategoryIds: ['77'],
};
const trim: DirectoryVO = { ...fabric, id: '2', mainName: '辅料' };
const factory: DirectoryVO = { ...fabric, id: '3', mainName: '加工厂' };
let cleanup: () => void;
afterEach(() => {
  cleanup?.();
  denied.clear();
  queryList.mockReset();
  references.mockReset();
  dynamicResources.clear();
});

async function mount(props: object = {}) {
  const change = vi.fn();
  const update = vi.fn();
  const app = renderer.createApp(CategorySelect, { ...props, onChange: change, 'onUpdate:value': update });
  app.component('a-tree-select', container('tree'));
  app.component('a-button', container('button'));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const tree = () => all(root).find((item) => item.type === 'tree')!.props;
  return { tree, change, update, root };
}

describe('跨页面选择供货分类', () => {
  it('仅批读当前可选末级，超长 ID、树标签、选择事件与动态值相互独立', async () => {
    dynamicResources.add('srmDirectory');
    queryList.mockResolvedValue({ data: [fabric, trim, factory, { ...fabric, id: '4', enabled: false }] });
    references.mockImplementation(async (_path: string, { ids }: { ids: string }) => ({
      data: {
        columns: [{ code: 'ext_mark', label: '标识' }],
        rows: ids.split(',').map((id) => ({ id, values: { ext_mark: '已授权' + id } })),
      },
    }));
    const { tree, update, change, root } = await mount({ mainName: '原料厂', multiple: true, value: [fabric.id, factory.id] });
    await settle();
    expect(references).toHaveBeenCalledWith('/admin/pageFields/srmDirectory/references', { ids: fabric.id, view: 'list' });
    expect(content(root)).toContain('已授权' + fabric.id);
    expect(JSON.stringify(tree()['tree-data'])).not.toContain('已授权');
    tree().onDropdownVisibleChange(true);
    await settle();
    await settle();
    expect(references).toHaveBeenLastCalledWith('/admin/pageFields/srmDirectory/references', { ids: '2,' + fabric.id, view: 'list' });
    tree().onChange([trim.id, fabric.id]);
    expect(update).toHaveBeenCalledWith([trim.id, fabric.id]);
    expect(JSON.stringify(change.mock.calls)).not.toContain('已授权');
    denied.add('srmDirectory.ext_mark');
    await settle();
    expect(content(root)).not.toContain('已授权');
  });
  it('目标引用无权时不会查询树或已选项的动态字段', async () => {
    dynamicResources.add('srmDirectory');
    queryList.mockResolvedValue({ data: [fabric] });
    const { tree } = await mount({ value: fabric.id, referenceEnabled: false });
    tree().onDropdownVisibleChange(true);
    await settle();
    expect(references).not.toHaveBeenCalled();
    expect(tree().value).toBe(fabric.id);
  });
  it('面辅料同时选中时，小树使用实际行高滚动，大树保留虚拟滚动', async () => {
    const other = { ...fabric, id: '9', firstName: '梭织面料', name: '全棉斜纹' };
    queryList.mockResolvedValueOnce({ data: [fabric, trim, other] });
    const { tree } = await mount({ mainName: '原料厂', multiple: true, value: [fabric.id, trim.id] });
    expect(tree().value).toEqual([fabric.id, trim.id]);
    expect(tree().virtual).toBe(false);
    cleanup();
    queryList.mockResolvedValueOnce({ data: Array.from({ length: 200 }, (_, i) => ({ ...fabric, id: `row-${i}`, name: `面料${i}` })) });
    const large = await mount({ mainName: '原料厂', multiple: true });
    expect(large.tree().virtual).toBe(true);
  });

  it('只接受当前身份下的规范二级 ID，拒绝父项、加工厂、停用项和排除项', async () => {
    queryList.mockResolvedValue({ data: [fabric, trim, factory, { ...fabric, id: '4', enabled: false }] });
    const { tree, change, update } = await mount({ mainName: '原料厂', multiple: true, excludeIds: [trim.id], value: [fabric.id, trim.id] });
    expect(queryList).toHaveBeenCalledWith({ enabled: true });
    expect(tree().value).toEqual([fabric.id]);
    const nodes = tree()['tree-data'];
    expect(nodes).toHaveLength(1);
    expect(nodes[0].selectable).toBe(false);
    for (const rejected of [nodes[0].key, trim.id, factory.id, '4']) tree().onChange([rejected]);
    expect(change).not.toHaveBeenCalled();
    tree().onChange([fabric.id]);
    expect(update).toHaveBeenCalledWith([fabric.id]);
    expect(change).toHaveBeenCalledWith([fabric.id], [fabric]);
    tree().onChange(undefined);
    expect(change).toHaveBeenLastCalledWith([], []);
  });
  it('缺少任一必需权限时不加载，旧键不回显，撤权后不能继续选择', async () => {
    denied.add('srmDirectory.enabled');
    queryList.mockResolvedValue({ data: [fabric] });
    const { tree, change } = await mount({ value: fabric.id });
    expect(queryList).not.toHaveBeenCalled();
    expect(tree().value).toBeUndefined();
    denied.clear();
    await settle();
    expect(tree().value).toBe(fabric.id);
    denied.add('srm:directory:query');
    await settle();
    expect(tree().disabled).toBe(true);
    expect(tree().value).toBeUndefined();
    tree().onChange(fabric.id);
    expect(change).not.toHaveBeenCalled();
  });
  it('筛选可选停用项，但不回显无权编码和节点', async () => {
    denied.add('srmDirectory.code');
    denied.add('material:category:query');
    queryList.mockResolvedValue({ data: [{ ...fabric, enabled: false }] });
    const { tree, change } = await mount({ includeDisabled: true });
    expect(JSON.stringify(tree()['tree-data'])).not.toContain(fabric.code);
    tree().onChange(fabric.id);
    expect(change).toHaveBeenCalledWith(fabric.id, [expect.objectContaining({ id: fabric.id, code: undefined, materialCategoryIds: undefined })]);
  });
  it('旧查询迟到不得覆盖撤权后重新加载的结果', async () => {
    let finish!: (value: { data: DirectoryVO[] }) => void;
    queryList
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValue({ data: [trim] });
    const { tree, change } = await mount();
    denied.add('srmDirectory.name');
    await settle();
    denied.clear();
    await settle();
    finish({ data: [fabric] });
    await settle();
    tree().onChange(fabric.id);
    expect(change).not.toHaveBeenCalled();
    tree().onChange(trim.id);
    expect(change).toHaveBeenCalledWith(trim.id, [trim]);
  });
});
