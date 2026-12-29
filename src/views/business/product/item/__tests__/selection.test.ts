import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import StyleMaterials from '../components/style-materials.vue';

const api = vi.hoisted(() => ({ queryPage: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true, canViewField: () => true, canEditField: () => true }) }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: api, materialAccessoryApi: api }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { success: vi.fn() } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: container('fields') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: container('archive') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

let unmount: () => void;
afterEach(() => unmount?.());

function mount() {
  const root = node('root');
  const model = reactive(
    ['2.2', '2.11'].map((quantity, i) => ({
      id: String(i + 1),
      materialId: String(i + 1),
      quantity,
      sourceVersion: 1,
      primaryFlag: true,
      rowExtensions: { ext_create: ['A'], ext_read: ['B'] },
      snapshot: { name: '布' + i },
    }))
  );
  const app = renderer.createApp(StyleMaterials, { modelValue: model, readonly: false, colors: [], sizes: [] });
  app.provide(designKey, {
    rowFields: ref(
      ['ext_create', 'ext_read'].map((code) => ({
        field: { code, anchor: 'rows.materials', active: true },
        create: code === 'ext_create',
      }))
    ),
  } as unknown as ReturnType<typeof provideDesign>);
  for (const name of [
    'space',
    'button',
    'modal',
    'select',
    'input-number',
    'alert',
    'empty',
    'segmented',
    'card',
    'tag',
    'checkbox',
    'descriptions',
    'descriptions-item',
    'input',
    'input-search',
    'spin',
    'list',
    'list-item',
    'list-item-meta',
    'pagination',
  ])
    app.component('a-' + name, container(name));
  app.component(
    'a-table',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          h(
            'table',
            attrs,
            (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])
          ),
    })
  );
  app.mount(root);
  unmount = () => app.unmount();
  const find = (type: string) => all(root).find((n) => n.type === type)!.props;
  return { root, model, find };
}

describe('款号用料复制与选择', () => {
  it('复制仅继承可新增的动态值，编辑副本不修改源行', async () => {
    const { root, model } = mount();
    await click(root, '复制用料行');
    expect(model[1].rowExtensions).toEqual({ ext_create: ['A'] });
    expect(model[1].primaryFlag).toBe(false);
    model[1].rowExtensions.ext_create[0] = '已修改';
    expect(model[0].rowExtensions.ext_create).toEqual(['A']);
  });
  it('含损耗用量按实际小数比较，试算排序保留源单顺序', async () => {
    const { root, model, find } = mount();
    await click(root, '用料清单试算');
    expect(find('operator')['table-id']).toBe(31405);
    all(root)
      .find((n) => n.type === 'header' && n.props.field === 'gross')!
      .props.onSort();
    await settle();
    expect(find('table').dataSource.map((row: { gross: string }) => row.gross)).toEqual(['2.11', '2.2']);
    expect(model.map((row) => row.quantity)).toEqual(['2.2', '2.11']);
  });
  it('翻页沿用上次已查询关键词，更改条数返回首页', async () => {
    const { root, find } = mount();
    api.queryPage.mockResolvedValue({ data: { total: 40, list: [] } });
    await click(root, '引用面料');
    const search = find('input-search');
    search['onUpdate:value']('棉');
    await search.onSearch();
    search['onUpdate:value']('未查询');
    await find('pagination').onChange(2, 10);
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '棉', pageNum: 2 }));
    await find('pagination').onChange(2, 20);
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '棉', pageNum: 1, pageSize: 20 }));
  });
});
