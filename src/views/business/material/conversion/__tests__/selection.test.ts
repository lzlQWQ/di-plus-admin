import { reactive, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ConversionList from '../list.vue';

const search = vi.fn();
const query = reactive<{ disabledFlag?: boolean }>({});
const readable = ref(true);
const row = { purchaseUnitId: '9223372036854775700', processUnitId: '66', disabledFlag: false, name: '不应带入名称' };
const list = reactive<{ single?: typeof row; selected: string[] }>({ selected: [] });
vi.mock('/@/components/business/product/catalog', () => ({
  useCatalogTable: () => ({
    query,
    list,
    search,
    user: { hasPermission: () => true },
    locked: ref(false),
    failed: ref(false),
    view: (key: string) => key !== 'processUnitId' || readable.value,
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('../form.vue', () => ({ default: () => null }));

it('物料带入默认查启用规则，仅允许单选且可见的单位，不复制规则名称或其他字段', async () => {
  const onPick = vi.fn();
  const app = renderer.createApp(ConversionList, { pickForItem: true, onPick });
  for (const tag of ['form', 'row', 'form-item', 'input', 'space', 'button', 'card', 'pagination', 'alert', 'tag', 'result']) {
    app.component('a-' + tag, container(tag));
  }
  for (const icon of ['SearchOutlined', 'ReloadOutlined', 'PlusOutlined']) app.component(icon, () => null);
  const root = node('root');
  const label = '带入采购和工艺单位';
  const action = () => all(root).find((item) => item.type === 'button' && content(item).trim() === label)!.props;
  try {
    app.mount(root);
    await settle();
    expect(search).toHaveBeenCalledOnce();
    expect(query.disabledFlag).toBe(false);
    expect(content(root)).not.toContain('新建');
    expect(action().disabled).toBe(true);
    list.single = { ...row, disabledFlag: true };
    await settle();
    expect(action().disabled).toBe(true);
    action().onClick();
    list.single = row;
    readable.value = false;
    await settle();
    expect(action().disabled).toBe(true);
    action().onClick();
    expect(onPick).not.toHaveBeenCalled();
    readable.value = true;
    await settle();
    await click(root, label);
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ purchaseUnitId: row.purchaseUnitId, processUnitId: row.processUnitId });
  } finally {
    app.unmount();
  }
});
