import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { ScriptTarget, transpileModule } from 'typescript';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, container } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({
  recommend: vi.fn(),
  options: vi.fn(),
  page: vi.fn(),
  denied: new Set<string>(),
  warning: vi.fn(),
  info: vi.fn(),
}));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => api }));
vi.mock('/@/api/business/basic/warehouse-rule/warehouse-rule-api', () => ({ recommendWarehouse: api.recommend }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, info: api.info }, Modal: { confirm: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
    hasPermission: (permission: string) => !api.denied.has(permission),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({ useInlineFields: () => ({ load: vi.fn(), dirty: { value: false } }) }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? slots.default?.() : []),
  }),
}));

const component = List as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../list.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  const { outputText } = transpileModule(template.code, { compilerOptions: { target: ScriptTarget.ES2022 } });
  component.render = new Function('Vue', outputText)(VueRuntime);
}

let unmount: () => void;
async function mount() {
  const app = renderer.createApp(List, { kind: 'Receipt' });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-tag',
    'a-tabs',
    'a-tab-pane',
    'a-input',
    'a-pagination',
    'a-form',
    'a-form-item',
    'a-select',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ])
    app.component(tag, container(tag));
  const root = node('root');
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  await click(root, '新建');
  function select(name: string) {
    return all(root).find((el) => el.type === 'a-select' && el.props.placeholder === '选择' + name)?.props;
  }
  async function change(name: string, id?: string) {
    const input = select(name)!;
    input['onUpdate:value'](id);
    input.onChange(id);
    await settle();
  }
  return { select, change };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.options.mockResolvedValue({ data: [] });
  api.page.mockResolvedValue({ data: { list: [], total: 0 } });
});
afterEach(() => unmount?.());
describe('采购收货仓库联动', () => {
  it('先选采购行，仓库候选与推荐按同一来源校验，未手选时更换来源撤回旧推荐', async () => {
    const { select, change } = await mount();
    expect(select('仓库')?.disabled).toBe(true);
    api.recommend.mockResolvedValueOnce({ id: '9007199254740993', label: '面料仓' });
    await change('采购明细', 'line1');
    expect(select('仓库')?.value).toBe('9007199254740993');
    expect(api.recommend).toHaveBeenCalledWith('supply', 'Receipt', { field: 'warehouseId', purchaseId: 'line1' });
    await select('仓库')!.onDropdownVisibleChange(true);
    expect(api.options).toHaveBeenCalledWith('warehouseId', { keyword: undefined, parent: 'line1' });
    await change('采购明细', 'line2');
    expect(select('仓库')?.value).toBeUndefined();
  });
  it('手动选择后的迟到响应不能覆盖，换行有核对提示', async () => {
    const { select, change } = await mount();
    let resolve!: (value: unknown) => void;
    api.recommend.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    await change('采购明细', 'line1');
    await change('仓库', 'manual');
    resolve({ id: 'old', label: '旧推荐' });
    await settle();
    await change('采购明细', 'line2');
    expect(select('仓库')?.value).toBe('manual');
    expect(api.info).toHaveBeenCalledWith(expect.stringContaining('核对'));
    expect(api.recommend).toHaveBeenCalledOnce();
  });
  it('缺少仓库来源权时阻止开单，不请求推荐', async () => {
    api.denied.add('basicWarehouse.name');
    const { select } = await mount();
    expect(select('仓库')).toBeUndefined();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('缺少必填项'));
    expect(api.recommend).not.toHaveBeenCalled();
  });
});
