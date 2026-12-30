import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetupContext } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { platform } from '/@/api/system/open-api';
import { hooksApi } from '../webhook/hooks';
import Apps from './list.vue';
import Hooks from '../webhook/list.vue';

vi.mock('ant-design-vue', async (importOriginal) => ({ ...(await importOriginal<typeof import('ant-design-vue')>()), message: { success: vi.fn(), warning: vi.fn() } }));
const state = vi.hoisted(() => ({
  permissions: new Set<string>(),
  edits: new Set<string>(),
  allowLeave: false,
  close: vi.fn(),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => state.permissions.has(key),
    canEditField: (_: string, key: string) => state.edits.has(key),
    canViewField: (_: string, key: string) => ['name', 'rpm', 'successDays', 'level', 'routes'].includes(key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/support/table-operator/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('grid') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: {
    inheritAttrs: false,
    emits: ['close'],
    setup(_: unknown, { expose, emit, slots }: SetupContext) {
      const requestClose = () => {
        state.close();
        if (state.allowLeave) emit('close');
        return state.allowLeave;
      };
      expose({ requestClose });
      return () => [slots.default?.(), slots.footer?.({ close: requestClose })];
    },
  },
}));
vi.mock('./components/endpoint-list.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('endpoints') }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('./components/doc-code.vue', () => ({ default: {} }));
vi.mock('../webhook/delivery-log.vue', () => ({ default: {} }));
vi.mock('../webhook/mapping-tree.vue', () => ({ default: {} }));
vi.mock('/@/components/business/design/modules', () => ({ modules: { productItem: { permission: 'product:item' } } }));
vi.mock('/@/api/system/open-api', () => ({
  platform: {
    list: vi.fn(async () => ({
      data: ['应用甲', '应用乙'].map((name, i) => ({ id: ['1001', '1002'][i], name, version: 3, rpm: 20, successDays: 3, level: 'READ' })),
    })),
    update: vi.fn(),
    change: vi.fn(),
    grants: vi.fn(async () => ({ data: { routes: ['GET /openapi/item', 'PUT /openapi/item'], delegates: ['101'] } })),
    assign: vi.fn(),
    logs: vi.fn(),
  },
  appLabels: { name: '应用', rpm: '上限', successDays: '留存天数' },
  actions: {},
}));
vi.mock('../webhook/hooks', async (importOriginal) => {
  const item = { id: '991', resource: 'productItem', name: '款号通知', version: 1, disabled: true };
  return {
    ...(await importOriginal<typeof import('../webhook/hooks')>()),
    archives: [{ value: 'productItem', label: '款号' }],
    hooksApi: {
      list: vi.fn(async () => ({ items: [item], sources: [], view: ['name', 'category'], edit: ['name'], add: [] })),
      detail: vi.fn(async () => ({ ...item, category: '研发', mapping: [] })),
      status: vi.fn(),
      save: vi.fn(),
    },
    example: () => ({}),
    template: () => [],
  };
});

async function mount(screen: typeof Apps | typeof Hooks) {
  const root = node('root');
  const app = renderer.createApp(screen);
  for (const tag of [
    'a-alert', 'a-tabs', 'a-tab-pane', 'a-button', 'a-input', 'a-select', 'a-input-number', 'a-radio-group', 'a-radio-button',
    'a-space', 'a-tag', 'a-modal', 'a-spin', 'a-form', 'a-form-item', 'a-descriptions', 'a-descriptions-item', 'a-typography-text',
    'a-drawer', 'a-auto-complete', 'a-input-search', 'a-badge', 'a-popconfirm', 'a-input-password', 'a-empty', 'a-pagination',
  ]) app.component(tag, container(tag));
  app.mount(root);
  await settle();
  const nodes = (type: string) => all(root).filter((el) => el.type === type);
  const grid = nodes('grid')[0].props;
  const rows = grid['data-source'];
  grid.onRowsChange(rows);
  await settle();
  const row = (index: number) => grid['custom-row'](rows[index], index);
  return { root, app, nodes, row };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.allowLeave = false;
  state.permissions = new Set(['open:app:query', 'system:webhook:query', 'product:item:query']);
  state.edits.clear();
});

describe('开放应用和 Webhook 统一详情入口', () => {
  it('接入指南区分专用账号和可代办操作，并说明动态引用的独立授权', async () => {
    state.permissions.add('open:app:catalog');
    const { root, app, nodes } = await mount(Apps);
    try {
      nodes('a-tabs')[0].props['onUpdate:activeKey']('docs');
      await settle();
      const choose = nodes('a-radio-group').find((el) => el.props['aria-label'] === '接入指南')!.props['onUpdate:value'];
      choose('auth');
      await settle();
      expect(content(root)).toContain('档案互通的接收与回执查询仅限应用自己的账号调用');
      expect(content(root)).toContain('403 ENDPOINT_DENIED');
      expect(content(root)).toContain('403 DELEGATE_DENIED');
      choose('help');
      await settle();
      expect(content(root)).toContain('GET /openapi/pageFields/{kind}/references');
      expect(content(root)).toContain('只授权字段定义无法读取引用值');
      expect(platform.assign).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });

  it('编辑应用后保留本次应用，第二次提交采用回读版本；回读失败不能盲目重发', async () => {
    state.permissions.add('open:app:update');
    state.edits.add('rpm');
    const { root, app, row, nodes } = await mount(Apps);
    try {
      row(0).onDblclick({});
      await settle();
      nodes('a-input-number')[0].props['onUpdate:value'](42);
      await settle();
      vi.mocked(platform.list).mockResolvedValueOnce({ data: [{ id: '1001', version: 4, name: '应用甲', rpm: 42, successDays: 3 }] } as never);
      await click(root, '保存');
      expect(platform.update).toHaveBeenCalledWith('1001', { version: 3, rpm: 42 });
      expect(nodes('a-input-number')[0].props.value).toBe(42);
      expect(nodes('a-button').find((el) => content(el) === '保存')?.props.disabled).toBe(true);
      nodes('a-input-number')[0].props['onUpdate:value'](75);
      await settle();
      vi.mocked(platform.list).mockRejectedValueOnce(new Error('detail unavailable'));
      await click(root, '保存');
      expect(platform.update).toHaveBeenLastCalledWith('1001', { version: 4, rpm: 75 });
      expect(nodes('a-alert').some((el) => el.props.message?.includes('已保存'))).toBe(true);
      expect(nodes('a-button').map(content)).not.toContain('保存');
      expect(state.close).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
  it('Webhook 仅刷新当前配置，新版本作为下次保存的依据', async () => {
    state.permissions.add('system:webhook:update');
    const { app, root, row, nodes } = await mount(Hooks);
    try {
      row(0).onDblclick({});
      await settle();
      const rename = async (from: string, name: string, version: number) => {
        nodes('a-input').find((el) => el.props.value === from)!.props['onUpdate:value'](name);
        await settle();
        vi.mocked(hooksApi.save).mockResolvedValueOnce('991');
        vi.mocked(hooksApi.detail).mockResolvedValueOnce({ id: '991', name, category: '研发', version: version + 1, resource: 'productItem', disabled: true, mapping: [] });
        await click(root, '保存');
        expect(hooksApi.save).toHaveBeenLastCalledWith('991', expect.objectContaining({ name, version }));
        expect(nodes('a-button').find((el) => content(el) === '保存')?.props.disabled).toBe(true);
      };
      await rename('款号通知', '新名称', 1);
      await rename('新名称', '再修改', 2);
      expect(hooksApi.status).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
  it('双击应用进入有权字段，切换应用须先通过离开检查，不触发密钥、日志或授权', async () => {
    state.permissions.add('open:app:update');
    state.edits.add('rpm');
    const { root, app, row, nodes } = await mount(Apps);
    try {
      row(0).onDblclick({});
      await settle();
      expect(content(root)).toContain('应用甲');
      expect(nodes('a-input-number').map((el) => el.props.disabled)).toEqual([false, true]);
      row(1).onClick({ detail: 1 });
      await settle();
      expect(state.close).toHaveBeenCalledOnce();
      expect(content(root)).toContain('应用甲');
      state.allowLeave = true;
      row(1).onClick({ detail: 1 });
      await settle();
      expect(content(root)).toContain('应用乙');
      expect(content(root)).not.toContain('应用甲');
      for (const request of [platform.grants, platform.change, platform.logs, platform.update]) expect(request).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
  it('Enter 可读应用，查看者不显示保存，行内控件不打开详情', async () => {
    const { root, app, row, nodes } = await mount(Apps);
    try {
      row(1).onDblclick({ target: { closest: () => true } });
      await settle();
      expect(nodes('a-input-number')).toHaveLength(0);
      row(1).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
      await settle();
      expect(content(root)).toContain('应用乙');
      expect(nodes('a-input-number').map((el) => el.props.disabled)).toEqual([true, true]);
      expect(nodes('a-button').map(content)).not.toContain('保存');
    } finally {
      app.unmount();
    }
  });
  it('授权另走显式入口。缺少接口目录权不可保存清单，且不泄露可代办人员', async () => {
    state.permissions.add('open:app:grant');
    state.edits.add('routes');
    const { root, app, row, nodes } = await mount(Apps);
    try {
      row(0).onClick({ detail: 1 });
      await settle();
      await click(root, '授权');
      expect(platform.grants).toHaveBeenCalledWith('1001');
      expect(nodes('a-alert').some((el) => el.props.message.includes('1 个非 GET'))).toBe(true);
      expect(nodes('a-tab-pane').some((el) => el.props.tab.includes('代办人员'))).toBe(false);
      expect(nodes('a-button').map(content)).not.toContain('保存');
      expect(platform.assign).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
  it.each([true, false])('回调详情只在有修改权时可编辑，查看不触发投递或启停，修改权 %s', async (edit) => {
    if (edit) state.permissions.add('system:webhook:update');
    const { root, app, row, nodes } = await mount(Hooks);
    try {
      if (edit) row(0).onDblclick({});
      else {
        row(0).onClick({ detail: 1 });
        await settle();
        await click(root, '详情');
      }
      await settle();
      expect(hooksApi.detail).toHaveBeenCalledWith('991');
      const name = nodes('a-input').find((el) => el.props.value === '款号通知');
      expect(name?.props.disabled).toBe(!edit);
      expect(nodes('a-auto-complete')[0].props.disabled).toBe(true);
      const save = nodes('a-button').find((el) => content(el) === '保存');
      if (edit) expect(save?.props.disabled).toBe(true);
      else expect(save).toBeUndefined();
      expect(hooksApi.status).not.toHaveBeenCalled();
      expect(hooksApi.save).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
});
