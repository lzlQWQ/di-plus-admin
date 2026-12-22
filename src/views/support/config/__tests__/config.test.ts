import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { idRowKey } from '/@/types/id';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import ConfigList from '../list.vue';
import ConfigForm from '../form.vue';
import PageSettings from '../components/page-settings.vue';
import { configApi, type ConfigVO } from '/@/api/support/config-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userState = vi.hoisted(() => ({
  allow: (_permission: string): boolean => true,
  leave: true as boolean,
}));

vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn().mockResolvedValue({ data: '1001' }),
  putRequest: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (permission: string) => userState.allow(permission),
  }),
}));

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('/@/components/framework/loading', () => ({
  Loading: {
    show: vi.fn(),
    hide: vi.fn(),
  },
}));

vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: { render: () => null } }));

vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      props: ['open', 'title', 'draft', 'saveChanges'],
      emits: ['cancel', 'close', 'update:open'],
      setup(props, { slots, emit, expose }) {
        const close = () => {
          if (!userState.leave) return false;
          emit('update:open', false);
          emit('cancel');
          emit('close');
          return true;
        };
        expose({ requestClose: close });
        return () =>
          props.open
            ? h('panel', { title: props.title, draft: props.draft, saveChanges: props.saveChanges }, [
                ...(slots.default?.() || []),
                ...(slots.footer?.({ close }) || []),
              ])
            : null;
      },
    }),
  };
});

// 部分工作树路径被 Vitest 路由到 SSR，使用真实模板补齐内存渲染器所需的客户端渲染函数。
function ensureClientRender(component: Record<string, any>, relativePath: string) {
  if (component.render || !component.ssrRender) return;
  const filename = fileURLToPath(new URL(relativePath, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: relativePath });
  const { code, errors } = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: relativePath,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  expect(errors).toEqual([]);
  component.render = new Function('Vue', code)(VueRuntime);
}
ensureClientRender(ConfigList, '../list.vue');
ensureClientRender(ConfigForm, '../form.vue');
ensureClientRender(PageSettings, '../components/page-settings.vue');
const cleanups: (() => void)[] = [];

beforeEach(() => {
  userState.allow = () => true;
  userState.leave = true;
  vi.mocked(getRequest).mockReset();
  vi.mocked(postRequest)
    .mockReset()
    .mockResolvedValue({ data: '1001' } as any);
  vi.mocked(putRequest)
    .mockReset()
    .mockResolvedValue({ data: null } as any);
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mountConfigForm(onReloadList = vi.fn()) {
  const root = node('root');
  const app = renderer.createApp(ConfigForm, { onReloadList });
  app.provide(ssrContextKey, { modules: new Set() });
  app.config.globalProperties.$privilege = (permission: string) => userState.allow(permission);
  for (const name of ['a-descriptions', 'a-descriptions-item', 'a-form-item', 'a-space', 'a-button', 'a-input', 'a-textarea']) {
    app.component(name, container(name));
  }
  app.component(
    'a-form',
    defineComponent({
      props: ['model', 'rules'],
      setup(props, { slots, expose }) {
        const validate = vi.fn().mockImplementation(async () => {
          const configValueRule = props.rules?.configValue?.[0];
          if (configValueRule?.validator) {
            await configValueRule.validator(configValueRule, props.model?.configValue);
          }
        });
        expose({
          validate,
          validateFields: vi.fn().mockResolvedValue(undefined),
          clearValidate: vi.fn(),
        });
        return () => h('form', { model: props.model }, slots.default?.());
      },
    })
  );
  const instance = app.mount(root) as unknown as { showModal(row?: ConfigVO): void };
  cleanups.push(() => app.unmount());
  return {
    root,
    instance,
    onReloadList,
    model: () => all(root).find((item) => item.type === 'form')!.props.model,
  };
}

describe('系统配置接口与表单', () => {
  it('两条配置均可从详情编辑，勾选独立于双击和连续切换，未同意关闭时保留修改', async () => {
    const list = [
      { id: '1', configKey: 'site.title' },
      { id: '2', configKey: 'site.slogan' },
    ];
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { list, total: 2 } } as never);
    const root = node('root');
    const app = renderer.createApp(ConfigList);
    app.provide(ssrContextKey, { modules: new Set() });
    app.directive('privilege', () => {});
    app.config.globalProperties.$idRowKey = idRowKey;
    for (const name of [
      'a-form-item',
      'a-input',
      'a-button-group',
      'a-button',
      'a-card',
      'a-row',
      'a-select',
      'a-alert',
      'a-pagination',
      'SearchOutlined',
      'ReloadOutlined',
      'PlusOutlined',
      'a-space',
      'a-textarea',
    ]) {
      app.component(name, container(name));
    }
    app.config.globalProperties.$privilege = userState.allow;
    app.component(
      'a-form',
      defineComponent({
        setup(_, { attrs, slots, expose }) {
          expose({ clearValidate: vi.fn() });
          return () => h('a-form', attrs, slots.default?.());
        },
      })
    );
    app.component('a-descriptions', container('descriptions'));
    app.component('a-descriptions-item', container('description'));
    app.component('a-empty', container('empty'));
    app.component(
      'a-table',
      defineComponent({
        props: ['dataSource', 'columns', 'customRow', 'rowSelection'],
        setup(props, { slots }) {
          return () =>
            h(
              'table',
              {
                columns: props.columns,
                selection: props.rowSelection,
                header: slots.headerCell?.({ column: props.columns.find((column: { dataIndex: string }) => column.dataIndex === 'configKey') })[0]
                  .props,
              },
              props.dataSource.map((row: ConfigVO, index: number) => h('row', props.customRow(row, index), row.configKey))
            );
        },
      })
    );
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const rows = () => all(root).filter((item) => item.type === 'row');
    const table = () => all(root).find((item) => item.type === 'table')!;
    const detail = () => all(root).find((item) => item.type === 'a-button' && content(item).trim() === '详情')!;
    const select = async (index: number) => {
      rows()[index].props.onClick({ detail: 1 });
      await settle();
    };
    expect(table().props.columns.some((column: { dataIndex: string }) => column.dataIndex === 'action')).toBe(false);
    expect(rows().map(content)).toEqual(['site.title', 'site.slogan']);
    expect(all(root).some((item) => item.type === 'a-button' && content(item).trim() === '编辑')).toBe(false);
    expect(detail().props.disabled).toBe(true);
    for (const [i, record] of list.entries()) {
      await select(i);
      expect(rows()[i].props['aria-current']).toBe(true);
      await click(root, '详情');
      expect(all(root).find((item) => item.type === 'a-form' && item.props.model?.id)?.props.model.configKey).toBe(record.configKey);
      await click(root, '取消');
    }
    table().props.selection.onChange(['1']);
    await settle();
    expect(rows()[1].props['aria-current']).toBe(true);
    await click(root, '详情');
    expect(all(root).find((item) => item.type === 'a-form' && item.props.model?.id)?.props.model.id).toBe('1');
    await click(root, '取消');
    table().props.selection.onChange(['1', '2']);
    await settle();
    expect(detail().props.disabled).toBe(true);
    rows()[1].props.onDblclick({});
    await settle();
    const panel = () => all(root).find((item) => item.type === 'panel')!;
    expect(panel().props.draft.configKey).toBe('site.slogan');
    expect(panel().props.saveChanges).toBeTypeOf('function');
    userState.leave = false;
    panel().props.draft.configValue = '保留我的修改';
    await select(0);
    expect(rows()[1].props['aria-current']).toBe(true);
    expect(panel().props.draft.configValue).toBe('保留我的修改');
    await click(root, '新建');
    expect(panel().props.draft.configValue).toBe('保留我的修改');
    userState.leave = true;
    await select(0);
    expect(panel().props.draft.configKey).toBe('site.title');
    expect(panel().props.draft.configValue).toBe('');
    expect(table().props.selection.selectedRowKeys).toEqual(['1', '2']);

    // 操作真实表头，验证列宽不查询，筛选和排序提交服务端且重置页码。
    const page = all(root).find((item) => item.type === 'a-pagination')!;
    const response = { data: { list: [{ id: '2', configKey: 'site.slogan' }], total: 1 } };
    vi.mocked(getRequest).mockResolvedValue(response as never);
    table().props.header.onResize(265);
    await settle();
    expect(table().props.columns.find((column: { dataIndex: string }) => column.dataIndex === 'configKey').width).toBe(265);
    expect(getRequest).toHaveBeenCalledTimes(1);
    page.props['onUpdate:current'](3);
    table().props.header.onFilter('slogan');
    await settle();
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/support/config/page',
      expect.objectContaining({ pageNum: 1, headerFilters: [{ field: 'configKey', value: 'slogan' }] })
    );
    expect(rows().map(content)).toEqual(['site.slogan']);
    expect(table().props.selection.selectedRowKeys).toEqual([]);
    expect(panel()).toBeUndefined();
    table().props.header.onSort();
    await settle();
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/support/config/page',
      expect.objectContaining({ pageNum: 1, headerSort: { field: 'configKey', asc: true }, headerFilters: [{ field: 'configKey', value: 'slogan' }] })
    );
    await click(root, '重置');
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/support/config/page',
      expect.objectContaining({ pageNum: 1, headerSort: undefined, headerFilters: [] })
    );
    expect(postRequest).not.toHaveBeenCalled();
    expect(putRequest).not.toHaveBeenCalled();
  });

  it('configApi 正确映射新增、修改与按键详情接口', async () => {
    vi.mocked(getRequest).mockResolvedValue({ data: { id: '1', configKey: 'site.title' } } as any);

    await configApi.create({
      configKey: 'site.title',
      configName: '站点名称',
      configValue: 'DiPlus管理平台',
      remark: '备注',
    });
    expect(postRequest).toHaveBeenCalledWith('/admin/support/config', {
      configKey: 'site.title',
      configName: '站点名称',
      configValue: 'DiPlus管理平台',
      remark: '备注',
    });

    await configApi.update({
      id: '9007199254740993',
      configKey: 'site.title',
      configName: '站点名称',
      configValue: 'DiPlus管理平台2',
      remark: '',
    });
    expect(putRequest).toHaveBeenCalledWith('/admin/support/config', {
      id: '9007199254740993',
      configKey: 'site.title',
      configName: '站点名称',
      configValue: 'DiPlus管理平台2',
      remark: '',
    });

    await configApi.queryByKey('site.title');
    expect(getRequest).toHaveBeenCalledWith('/admin/support/config/site.title');
  });

  it('配置表单按钮左对齐取消在前保存在后，并调用 create 与 update 完成保存', async () => {
    const { root, instance, model, onReloadList } = await mountConfigForm();

    instance.showModal();
    await settle();

    const footerDiv = all(root).find((item) => {
      if (item.type !== 'div') {
        return false;
      }
      const style = item.props.style;
      if (typeof style === 'string') {
        return style.replace(/\s+/g, '').toLowerCase().includes('text-align:left');
      }
      return style?.textAlign === 'left' || style?.['text-align'] === 'left';
    });
    expect(footerDiv).toBeDefined();
    const footerLabels = all(footerDiv!)
      .filter((item) => item.type === 'a-button')
      .map((item) => content(item).trim());
    expect(footerLabels).toEqual(['取消', '保存']);

    model().configKey = 'site.slogan';
    model().configName = '平台标语';
    model().configValue = 'DiPlus通用底座';
    model().remark = '测试备注';
    await settle();

    await click(root, '保存');
    expect(postRequest).toHaveBeenCalledWith('/admin/support/config', {
      configKey: 'site.slogan',
      configName: '平台标语',
      configValue: 'DiPlus通用底座',
      remark: '测试备注',
    });
    expect(onReloadList).toHaveBeenCalledTimes(1);

    instance.showModal({
      id: '90071992547409999',
      configKey: 'site.slogan',
      configName: '平台标语',
      configValue: 'DiPlus通用底座',
      remark: '旧备注',
    });
    await settle();
    model().configValue = '全新平台标语';
    await click(root, '保存');

    expect(putRequest).toHaveBeenCalledWith('/admin/support/config', {
      id: '90071992547409999',
      configKey: 'site.slogan',
      configName: '平台标语',
      configValue: '全新平台标语',
      remark: '旧备注',
    });
  });

  it('只有查询权限时仍可查看值，全部控件禁用且不提供保存回调', async () => {
    userState.allow = (permission) => permission === 'support:config:query';
    const { root, instance, model } = await mountConfigForm();
    instance.showModal({ id: '123', configKey: 'site.title', configName: '标题', configValue: '系统首页' });
    await settle();
    expect(model().configValue).toBe('系统首页');
    expect(all(root).find((item) => item.type === 'form')!.props.disabled).toBe(true);
    expect(all(root).find((item) => item.type === 'panel')!.props.saveChanges).toBeUndefined();
    expect(all(root).some((item) => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    expect(putRequest).not.toHaveBeenCalled();
  });

  it('保存失败时保留修改和目标，用户可以修正后再次提交', async () => {
    vi.mocked(putRequest).mockRejectedValueOnce(new Error('保存失败'));
    const { root, instance, model, onReloadList } = await mountConfigForm();
    instance.showModal({ id: '234', configKey: 'site.title', configName: '标题', configValue: '旧值' });
    await settle();
    model().configValue = '新值';
    await all(root)
      .find((item) => item.type === 'panel')!
      .props.saveChanges();
    expect(onReloadList).not.toHaveBeenCalled();
    expect(model().id).toBe('234');
    expect(model().configValue).toBe('新值');
    await click(root, '保存');
    expect(putRequest).toHaveBeenCalledTimes(2);
    expect(onReloadList).toHaveBeenCalledTimes(1);
    expect(all(root).some((item) => item.type === 'panel')).toBe(false);
  });

  it('已有分页设置仅授新增权限仍可查看，禁止以新增替代修改', async () => {
    userState.allow = (permission) => permission === 'support:config:query' || permission === 'support:config:add';
    vi.mocked(getRequest).mockResolvedValueOnce({
      data: { id: '101', configKey: 'page_settings', configValue: '{"options":[20,50],"defaultSize":20}' },
    } as never);
    const root = node('root');
    const app = renderer.createApp(PageSettings);
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of ['a-form', 'a-form-item', 'a-button', 'a-select', 'a-alert']) app.component(name, container(name));
    const modal = app.mount(root) as unknown as { show(): Promise<void> };
    cleanups.push(() => app.unmount());
    await modal.show();
    await settle();
    const panel = all(root).find((item) => item.type === 'panel')!;
    expect(panel.props.draft).toEqual({ options: ['20', '50'], defaultSize: 20 });
    expect(panel.props.saveChanges).toBeUndefined();
    expect(
      all(root)
        .filter((item) => item.type === 'a-select')
        .map((item) => item.props.disabled)
    ).toEqual([true, true]);
    await click(root, '关闭');
    expect(all(root).some((item) => item.type === 'panel')).toBe(false);
    expect(postRequest).not.toHaveBeenCalled();
    expect(putRequest).not.toHaveBeenCalled();
  });

  it('参数值超过60000字符时不提交', async () => {
    const { root, instance, model } = await mountConfigForm();
    instance.showModal();
    await settle();
    model().configKey = 'site.title';
    model().configName = '站点名称';
    model().configValue = 'a'.repeat(60001);
    await click(root, '保存');
    await settle();
    expect(postRequest).not.toHaveBeenCalled();
  });
});
