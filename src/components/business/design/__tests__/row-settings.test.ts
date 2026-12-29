import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '../page-design';
import { provideRowSheet, type DetailRow } from '../row-columns';
import RowSettings from '../row-settings.vue';

const state = vi.hoisted(() => ({ confirm: vi.fn(), warn: vi.fn(), upload: vi.fn(), success: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ postRequest: state.upload }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));
vi.mock('ant-design-vue', () => ({ Modal: { confirm: state.confirm }, message: { warning: state.warn, success: state.success } }));
vi.mock('@ant-design/icons-vue', () => ({ TableOutlined: () => null }));
vi.mock('../design-tools.vue', () => ({ default: { render: () => null } }));

const component = RowSettings as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../row-settings.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(Vue);
}

let unmount: () => void;
afterEach(() => unmount?.());
function mount(group = 'lines', resource = 'productionOrder') {
  const root = node('root');
  const draft = Vue.reactive({ id: '1', lines: [{ id: '2' }, { id: '3' }] as DetailRow[] });
  const fields = Vue.ref(['ext_a', 'ext_b'].map(code => ({
    field: { code, anchor: 'rows.' + group, active: true }, edit: true, create: false,
  })));
  const app = renderer.createApp({
    setup() {
      Vue.provide(designKey, {
        resource,
        schema: Vue.computed(() => ({ fields: fields.value, revision: 1 })),
        rights: Vue.ref({ rows: false, required: false }),
      } as unknown as ReturnType<typeof provideDesign>);
      provideRowSheet(() => draft, () => true);
      return () => Vue.h(RowSettings, { group, poGroups: group === 'poRows' ? [draft.lines] : undefined });
    },
  });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-dropdown', 'a-menu', 'a-menu-item']) app.component(name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  function importSheet() {
    const input = all(root).find(item => item.type === 'input')!;
    Object.assign(input, { files: [new Blob(['sheet'])] });
    return input.props.onChange();
  }
  return { fields, draft, importSheet };
}

const result = { data: { '2': { ext_a: ['蓝色'] } } };
describe('明细表格工作簿', () => {
  it('凭证分录使用记账接口，页面财务路由不代替业务接口', async () => {
    const view = mount('lines', 'financeVoucher');
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.upload.mock.lastCall?.[0]).toBe('/admin/accounting/voucher/1/row-fields/import?section=lines');
  });

  it('导入期间已编辑当前草稿，晚到的预览不得覆盖', async () => {
    const view = mount();
    state.upload.mockResolvedValueOnce(result);
    const pending = view.importSheet();
    view.draft.lines[0].rowExtensions = { ext_a: ['红色'] };
    await pending;
    expect(state.confirm).not.toHaveBeenCalled();
    expect(view.draft.lines[0].rowExtensions).toEqual({ ext_a: ['红色'] });
  });

  it.each(['撤销一个字段', '替换等值行', '切换单据'])('确认时重新检查草稿和字段权限，%s整份作废', async change => {
    const view = mount();
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.confirm).toHaveBeenCalledOnce();
    const prior = view.draft.lines[0];
    if (change === '撤销一个字段') view.fields.value[0].edit = false;
    if (change === '替换等值行') view.draft.lines[0] = { id: '2' };
    if (change === '切换单据') view.draft.id = '9';
    await settle();
    state.confirm.mock.lastCall![0].onOk();
    expect(state.warn).toHaveBeenCalled();
    expect(prior.rowExtensions).toBeUndefined();
    expect(view.draft.lines[0].rowExtensions).toBeUndefined();
  });

  it('PO 分码同步到整组，独立保存各行的值，重复确认不会二次填入', async () => {
    const view = mount('poRows');
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    const confirm = state.confirm.mock.lastCall![0].onOk;
    confirm();
    confirm();
    expect(state.success).toHaveBeenCalledOnce();
    expect(view.draft.lines[0].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[1].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[0].rowExtensions?.ext_a).not.toBe(view.draft.lines[1].rowExtensions?.ext_a);
  });
});
