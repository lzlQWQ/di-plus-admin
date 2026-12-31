import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import CraftPicker from '/@/views/business/srm/directory/components/craft-picker.vue';
import SetParts from '/@/views/business/product/item/components/set-parts.vue';
import type { Draft } from '/@/api/business/product/item/item-model';

const api = vi.hoisted(() => ({ crafts: vi.fn(), items: vi.fn(), warning: vi.fn(), report: vi.fn(), current: true }));
vi.mock('/@/api/business/product/craft/craft-api', () => ({ productCraftApi: { queryPage: api.crafts } }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { page: api.items } }));
vi.mock('/@/lib/axios', async () => {
  const blocked = await import('/@/test-utils/no-http');
  return {
    ...blocked,
    getRequest: (path: string, params?: { view: string; ids?: string }) => {
      // 只为本例的来源行返回空扩展投影，其他网络请求仍由 no-http 拦截。
      if (params && ['list', 'detail'].includes(params.view) &&
        (path === '/admin/pageFields/productCraft/references' ||
          (path === '/admin/pageFields/productItem/references' &&
            (!params.ids || params.ids.split(',').every((id) => id === one || id === two))))) {
        return Promise.resolve({ data: { columns: [], rows: [] } });
      }
      return blocked.getRequest();
    },
  };
});
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning }, theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: container('photo') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: container('fields') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots }) => () =>
      attrs.open ? h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: attrs.onClose }) ?? [])]) : null,
  }),
}));

const user = reactive({
  permissionsReady: true,
  permissionVersion: 1,
  hidden: new Set<string>(),
  canViewField: (_: string, key: string) => !user.hidden.has(key),
  canEditField: () => true,
  hasPermission: (code: string) => ['product:craft:query', 'product:item:query', 'product:item:queryFormalItem'].includes(code),
});
const one = '99999999999999991';
const two = '99999999999999992';
const row = (id: string) => ({ id, version: 3, code: 'CODE-' + id, name: '名称' + id });
const itemRow = (id: string) => ({ ...row(id), designFlag: false });
const itemResult = (...ids: string[]) => ({ data: { list: ids.map(itemRow), total: 260 } });
const result = (...ids: string[]) => ({ data: { list: ids.map(row), total: 260 } });
let unmount: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  api.current = true;
  user.hidden.clear();
  user.permissionsReady = true;
  api.crafts.mockImplementation(async ({ pageNum }) => result(pageNum === 2 ? two : one));
  api.items.mockImplementation(async ({ pageNum }) => itemResult(pageNum === 2 ? two : one));
});
afterEach(() => unmount?.());

async function mount(kind: 'craft' | 'parts', excluded: string[] = []) {
  const root = node('root');
  const append = vi.fn();
  const craft = ref<InstanceType<typeof CraftPicker>>();
  const draft = reactive({ id: 'self', setFlag: true, parts: [] } as unknown as Draft);
  const app = renderer.createApp(defineComponent({
    setup: () => () => kind === 'craft'
      ? h(CraftPicker, { ref: craft, excluded, onAppend: append })
      : h(SetParts, { modelValue: draft, readonly: false }),
  }));
  for (const name of ['form', 'form-item', 'row', 'col', 'input', 'space', 'button', 'table', 'pagination', 'tag', 'card', 'alert',
    'empty', 'input-number', 'radio', 'checkbox']) app.component('a-' + name, container(name));
  unmount = () => app.unmount();
  app.mount(root);
  if (kind === 'craft') craft.value!.showModal();
  else await click(root, '引用独立款');
  await settle();
  const find = (name: string) => all(root).find((el) => el.type === name)!.props;
  const selection = () => find('table').rowSelection;
  async function check(...keys: string[]) {
    selection().onChange(keys);
    await settle();
  }
  async function page(num: number) {
    find('pagination').onChange(num, find('pagination')['page-size']);
    await settle();
  }
  return { root, append, draft, find, selection, check, page, craft };
}

it('工艺：跨页选择、退回、取消本页全选与核对移除均按原始长主键，复查后只追加剩余项', async () => {
  const { root, check, page, selection, append, find } = await mount('craft');
  await check(one);
  await page(2);
  await check(two);
  await page(1);
  expect(selection().selectedRowKeys).toEqual([one]);
  await check();
  expect(content(root)).toContain('查看已选（1）');
  await check(one);
  await click(root, '核对已选（2）');
  expect(append).not.toHaveBeenCalled();
  expect(find('table').dataSource.map((item: { id: string }) => item.id)).toEqual([two, one]);
  expect(all(root).some((el) => el.type === 'pagination')).toBe(false);
  await check(two);
  await click(root, '追加所选（1）');
  expect(append).toHaveBeenCalledExactlyOnceWith([row(two)]);
  expect(api.crafts).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2 }));
});

it('工艺：已关联项禁选，禁止超出 200 项，未发送的搜索词不改变复查范围', async () => {
  const excluded = ['old', ...Array.from({ length: 198 }, (_, i) => 'old-' + i)];
  api.crafts.mockResolvedValue(result('old', one, two));
  const { check, selection, find, root, append } = await mount('craft', excluded);
  expect(selection().getCheckboxProps(row('old')).disabled).toBe(true);
  await check('old', one, two);
  expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('200'));
  expect(selection().selectedRowKeys).toEqual([]);
  await check(one);
  find('input')['onUpdate:value']('新条件');
  await click(root, '追加所选（1）');
  expect(api.crafts.mock.lastCall?.[0]).not.toHaveProperty('name');
  expect(append).toHaveBeenCalledExactlyOnceWith([row(one)]);
});

it('工艺：来源版本变化时阻止整批追加，保留其余项，权限版本变化后清空并关闭', async () => {
  const { check, page, root, append, craft, selection } = await mount('craft');
  await check(one);
  await page(2);
  await check(two);
  await click(root, '核对已选（2）');
  api.crafts.mockImplementation(async ({ pageNum }) => pageNum === 2 ? result(two) : { data: { list: [{ ...row(one), version: 4 }] } });
  await click(root, '追加所选（2）');
  expect(append).not.toHaveBeenCalled();
  expect(selection().selectedRowKeys).toEqual([two]);
  user.permissionVersion++;
  await settle();
  expect(all(root).some((el) => el.type === 'panel')).toBe(false);
  craft.value!.showModal();
  await settle();
  expect(selection().selectedRowKeys).toEqual([]);
});

it('工艺：复核失败可原样重试，单击未勾选的行不能替换已选，重复确认不并发写入', async () => {
  api.crafts.mockResolvedValue(result(one, two));
  const { root, find, selection, check, append } = await mount('craft');
  await check(one);
  find('table').customRow(row(two)).onClick({ detail: 1 });
  await settle();
  api.crafts.mockRejectedValueOnce(new Error('测试读取失败'));
  await click(root, '追加所选（1）');
  expect(append).not.toHaveBeenCalled();
  expect(api.report).toHaveBeenCalledOnce();
  expect(selection().selectedRowKeys).toEqual([one]);
  const button = all(root).find((el) => el.type === 'button' && content(el).includes('追加所选'))!;
  await Promise.all([button.props.onClick(), button.props.onClick()]);
  expect(api.crafts).toHaveBeenCalledTimes(3);
  expect(append).toHaveBeenCalledExactlyOnceWith([row(one)]);
});

it('工艺：无勾选时仅可追加当前页的当前行，退出原登录会话时丢弃迟到的结果', async () => {
  const { root, find, page, append } = await mount('craft');
  find('table').customRow(row(one)).onClick({ detail: 1 });
  await settle();
  await page(2);
  expect(all(root).find((el) => el.type === 'button' && content(el).includes('追加当前行'))!.props.disabled).toBe(true);
  find('table').customRow(row(two)).onClick({ detail: 1 });
  await settle();
  api.crafts.mockImplementationOnce(async () => {
    api.current = false;
    return result(two);
  });
  await click(root, '追加当前行');
  expect(append).not.toHaveBeenCalled();
});

it('独立款：筛选和重置保留跨条件已选，按旧查询重新核实，一次添加并只设一个主件，不带隐藏款号', async () => {
  user.hidden.add('code');
  api.items.mockImplementation(async ({ keyword }) => itemResult(keyword ? two : one));
  const { find, root, check, draft } = await mount('parts');
  await check(one);
  find('input')['onUpdate:value']('款名');
  find('form').onFinish();
  await settle();
  await check(two);
  await click(root, '重置');
  await click(root, '核对已选（2）');
  expect(find('table').columns.map((col: { dataIndex: string }) => col.dataIndex)).not.toContain('code');
  await click(root, '选用（2）');
  expect(api.items.mock.calls.slice(-2).map(([params]) => params.keyword)).toEqual(expect.arrayContaining(['款名', undefined]));
  expect(api.items.mock.calls.every(([q]) => q.setFlag === false && q.disabledFlag === false)).toBe(true);
  expect(draft.parts).toMatchObject([
    { childItemId: one, childCode: undefined, primaryFlag: true, quantity: 1, sortOrder: 1 },
    { childItemId: two, childCode: undefined, primaryFlag: false, quantity: 1, sortOrder: 2 },
  ]);
});

it('独立款：排除自身、套装、内建款、停用款和重复引用，关闭时不接收迟到的确认结果', async () => {
  api.items.mockResolvedValue({ data: {
    list: [itemRow('self'), { ...itemRow('nested'), setFlag: true }, { ...itemRow('child'), ownerSetId: 'set' },
      { ...itemRow('off'), disabledFlag: true }, itemRow(one), itemRow(two)], total: 6,
  } });
  const { find, check, root, draft, selection } = await mount('parts');
  draft.parts.push({ childItemId: one, quantity: 1, primaryFlag: true, sortOrder: 1 });
  await settle();
  expect(find('table').dataSource).toEqual([itemRow(one), itemRow(two)]);
  expect(selection().getCheckboxProps(itemRow(one)).disabled).toBe(true);
  await check(one, two);
  expect(selection().selectedRowKeys).toEqual([two]);
  let finish!: () => void;
  api.items.mockReturnValueOnce(new Promise((resolve) => { finish = () => resolve(itemResult(two)); }));
  const pending = click(root, '选用（1）');
  await settle();
  expect(find('table').loading).toBe(true);
  await click(root, '取消');
  finish();
  await pending;
  expect(draft.parts).toHaveLength(1);
});

it('独立款：只授正式款时剔除设计款和阶段缺失行，权限失效立即撤下入口和旧勾选', async () => {
  api.items.mockResolvedValue({ data: {
    list: [itemRow(one), { ...itemRow(two), designFlag: true }, row('9007199254740993')], total: 3,
  } });
  const { root, find, check, selection, draft } = await mount('parts');
  expect(find('table').dataSource).toEqual([itemRow(one)]);
  await check(one, two);
  expect(selection().selectedRowKeys).toEqual([one]);
  user.permissionsReady = false;
  await settle();
  expect(content(root)).not.toContain('引用独立款');
  expect(all(root).some((el) => el.type === 'panel')).toBe(false);
  expect(draft.parts).toEqual([]);
  user.permissionsReady = true;
  await settle();
  await click(root, '引用独立款');
  expect(selection().selectedRowKeys).toEqual([]);
});
