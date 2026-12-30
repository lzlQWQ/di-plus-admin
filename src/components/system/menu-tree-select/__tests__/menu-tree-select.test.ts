import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import MenuTreeSelect from '../index.vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import HelpForm from '/@/views/support/help-doc/management/components/help-doc-form-drawer.vue';

const { queryList, queryDetail, update } = vi.hoisted(() => ({ queryList: vi.fn(), queryDetail: vi.fn(), update: vi.fn() }));
vi.mock('/@/api/system/menu-api', () => ({ menuApi: { queryList } }));
vi.mock('/@/api/support/help-doc-api', () => ({ helpDocApi: { queryDetail, update } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup(_, { slots }) {
        return () => h('panel', [slots.default?.(), slots.footer?.({ close: vi.fn() })]);
      },
    }),
  };
});
vi.mock('/@/components/framework/wangeditor/index.vue', () => ({
  default: { render: () => null, methods: { getHtml: () => '内容', getText: () => '内容' } },
}));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: () => null }));
vi.mock('/@/views/support/help-doc/management/components/help-doc-catalog-tree-select.vue', () => ({ default: () => null }));

function clientRender(component: Record<string, any>, filename: string) {
  if (component.render) return;
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const { code } = compileTemplate({
    source: descriptor.template!.content,
    id: filename,
    filename,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', code)(Vue);
}
clientRender(HelpForm, 'src/views/support/help-doc/management/components/help-doc-form-drawer.vue');
clientRender(MenuTreeSelect, 'src/components/system/menu-tree-select/index.vue');

const original = [
  { relationId: '101', relationName: '原名称' },
  { relationId: '2137828258840838146', relationName: '历史关联' },
];

async function mount() {
  update.mockClear();
  queryDetail.mockResolvedValue({ data: { id: '7', relationList: original } });
  let resolve!: (value: unknown) => void;
  queryList.mockReturnValueOnce(new Promise((done) => (resolve = done)));
  const root = node('root');
  const app = renderer.createApp(HelpForm);
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.config.globalProperties.$privilege = () => true;
  for (const type of ['button', 'input', 'input-number', 'tree-select', 'radio-group', 'radio-button', 'form-item', 'descriptions', 'descriptions-item', 'space', 'alert']) {
    app.component('a-' + type, container(type));
  }
  app.component('a-form', Vue.defineComponent({
    setup(_, { slots, expose }) {
      expose({ clearValidate: vi.fn(), validateFields: vi.fn() });
      return () => Vue.h('form', slots.default?.());
    },
  }));
  const vm = app.mount(root) as InstanceType<typeof HelpForm>;
  await vm.showModal({ id: '7' });
  await settle();
  return { root, resolve, select: () => all(root).find((item) => item.type === 'tree-select')!.props };
}

describe('帮助文档关联菜单', () => {
  it('加载时不把未解析的主键交给树，提前保存也保留原关联', async () => {
    const { root, select } = await mount();
    expect(select()).toMatchObject({ loading: true, disabled: true, value: [] });
    await click(root, '保存');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ relationList: original }));
  });

  it('只回显树中可用的菜单，替换可见选项时不删除历史关联', async () => {
    const { root, resolve, select } = await mount();
    resolve({ data: [{ id: '101', menuName: '订单', menuType: 2 }, { id: '102', menuName: '采购', menuType: 2 }] });
    await settle();
    expect(select().value).toEqual(['101']);
    select().onChange(['102']);
    await settle();
    expect(select().value).toEqual(['102']);
    await click(root, '保存');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ relationList: [{ relationId: '102', relationName: '采购' }, original[1]] }));
  });
});
