import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import * as Vue from 'vue';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { renderer, node, content, container, click, settle } from '/@/test-utils/renderer';
import ArchivedFinance from '/@/views/business/srm/profile/components/archived-finance.vue';
import type { Application } from '/@/api/business/srm/profile/profile-model';

const mock = vi.hoisted(() => ({
  denied: new Set<string>(),
  config: vi.fn(),
  supplier: vi.fn(),
  factory: vi.fn(),
  categories: vi.fn(),
  types: vi.fn(),
  active: true,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (name: string) => !mock.denied.has(name),
    canViewField: (resource: string, field: string) => !mock.denied.has(resource + '.' + field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => mock.active, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: {
    captureError: (e: unknown) => {
      throw e;
    },
  },
}));
vi.mock('/@/api/business/partner/supplier/supplier-api', () => ({ supplierApi: { queryConfiguration: mock.config } }));
vi.mock('/@/api/business/partner/factory/factory-api', () => ({ factoryApi: { queryConfiguration: mock.config } }));
vi.mock('/@/api/business/partner/category/category-api', () => ({ categoryApi: { queryTree: mock.categories, queryTypes: mock.types } }));
vi.mock('/@/views/business/partner/supplier/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ openDetail: mock.supplier });
      return () => h('supplier');
    },
  }),
}));
vi.mock('/@/views/business/partner/factory/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ showDetail: mock.factory });
      return () => h('factory');
    },
  }),
}));

// Vitest 使用 SSR 构建，给本地渲染器提供浏览器模板。
const view = ArchivedFinance as { render?: unknown };
if (!view.render) {
  const filename = fileURLToPath(new URL('../components/archived-finance.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: 'finance' });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: 'finance',
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  view.render = new Function('Vue', template.code)(Vue);
}

function mount(overrides: Partial<Application> = {}) {
  const application: Application = {
    id: '8',
    version: 1,
    archiveId: '90071992547409931',
    action: 'ADMIT',
    status: 'APPROVED',
    archiveType: 1,
    ...overrides,
  };
  const app = renderer.createApp(ArchivedFinance, { application });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.component('a-button', container('button'));
  const root = node('root');
  app.mount(root);
  return { app, root };
}

describe('准入与变更归档后的财务入口', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.config.mockResolvedValue({ data: { useIntl: true } });
    mock.denied.clear();
    mock.active = true;
  });
  it('进入原供应商档案对应页签，不在申请内保存财务字段', async () => {
    const { app, root } = mount();
    expect(mock.config).not.toHaveBeenCalled();
    await click(root, '收款账户');
    expect(mock.supplier).toHaveBeenCalledWith('90071992547409931', 'accounts');
    await click(root, '付款方式');
    expect(mock.supplier).toHaveBeenCalledWith('90071992547409931', 'payTypes');
    expect(mock.factory).not.toHaveBeenCalled();
    app.unmount();
  });
  it('加工厂变更进入原档案，禁止读取无权类型', async () => {
    mock.denied.add('partner:factoryType:query');
    const { app, root } = mount({ archiveType: 2, action: 'CHANGE' });
    await click(root, '加工厂财务资料');
    expect(mock.factory).toHaveBeenCalledWith('90071992547409931');
    expect(mock.types).not.toHaveBeenCalled();
    app.unmount();
  });
  it.each(['partner:supplier:query', 'partner:supplier:detail', 'srmProfileChange.action', 'srmProfileChange.status', 'srmProfile.archiveType'])(
    '缺少 %s 不开原档案入口',
    (key) => {
      mock.denied.add(key);
      const { app, root } = mount();
      expect(content(root)).toBe('');
      app.unmount();
    }
  );
  it('未归档或无来源不可办理', () => {
    const overrides: Partial<Application>[] = [{ archiveId: undefined }, { action: 'DISABLE' }, { status: 'PENDING' }];
    for (const row of overrides) {
      const { app, root } = mount(row);
      expect(content(root)).toBe('');
      app.unmount();
    }
  });
  it('收款和付款分权，换会话后迟到响应不能打开详情', async () => {
    mock.denied.add('partner:supplier:accountQuery');
    mock.denied.add('partner:supplierCategory:query');
    const { app, root } = mount();
    expect(content(root)).not.toContain('收款账户');
    const task = click(root, '付款方式');
    mock.active = false;
    await task;
    await settle();
    expect(mock.categories).not.toHaveBeenCalled();
    expect(mock.supplier).not.toHaveBeenCalled();
    app.unmount();
  });
});
