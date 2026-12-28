import { expect, it, vi } from 'vitest';
import { ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, container } from '/@/test-utils/renderer';
import Picker from '/@/components/business/cooperation/components/ProcessingBomPicker.vue';

const page = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: page, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/components/business/cooperation/components/processing-archive', () => ({ resolveMaterials: vi.fn() }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() }, theme: { useToken: () => ({ token: VueRuntime.ref({}) }) } }));

const component = Picker as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../components/ProcessingBomPicker.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)({ ...VueRuntime, vShow: {} });
}

it('表头筛选排序、翻页及切换汇总都由服务端执行，每次仅请求一个结果页', async () => {
  const app = renderer.createApp(Picker, { write: () => true });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['modal', 'space', 'button', 'alert', 'input-search', 'radio-group', 'radio-button', 'pagination'])
    app.component('a-' + name, container(name));
  const root = node('root');
  const find = (name: string) => all(root).find((el) => el.type === name)!.props;
  page.mockResolvedValue({ data: { list: [], total: 301 } });
  const path = '/admin/order/material-plan/page';
  try {
    app.mount(root);
    await settle();
    expect(page).toHaveBeenCalledExactlyOnceWith(path, expect.objectContaining({ processingMode: 'LINES', pageNum: 1 }));
    find('pagination').onChange(2, find('pagination')['page-size']);
    await settle();
    expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ pageNum: 2 }));
    const headers = { headerFilters: [{ field: 'po', value: 'PO-A' }], headerSort: { field: 'plannedQty', asc: false } };
    Object.assign(find('table').query, headers);
    find('table').onQueryChange();
    await settle();
    expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ ...headers, pageNum: 1 }));
    find('radio-group')['onUpdate:value'](true);
    await settle();
    expect(page).toHaveBeenCalledTimes(4);
    expect(page).toHaveBeenLastCalledWith(path, expect.objectContaining({ ...headers, processingMode: 'BOM', pageNum: 1 }));
    expect(find('pagination').total).toBe(301);
  } finally {
    app.unmount();
  }
});
