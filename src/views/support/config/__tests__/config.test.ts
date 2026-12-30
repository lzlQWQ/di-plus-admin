import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { idRowKey } from '/@/types/id';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import { message } from 'ant-design-vue';
import ConfigList from '../list.vue';
import ConfigForm from '../form.vue';
import PageSettings from '../components/page-settings.vue';
import SecuritySettings from '../../level3protect/config/index.vue';
import { applyPageSettings, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import { configApi, type ConfigVO } from '/@/api/support/config-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userState = vi.hoisted(() => ({
  allow: (_permission: string): boolean => true,
  leave: true as boolean,
  baseline: vi.fn(),
  restored: vi.fn(),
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
    warn: vi.fn(),
    warning: vi.fn(),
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
        expose({ requestClose: close, resetChanges: userState.baseline, captureScroll: () => userState.restored });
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
ensureClientRender(SecuritySettings, '../../level3protect/config/index.vue');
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
  for (const name of ['a-alert', 'a-descriptions', 'a-descriptions-item', 'a-form-item', 'a-space', 'a-button', 'a-input', 'a-textarea']) {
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
          expose({ validate: vi.fn().mockResolvedValue(undefined), clearValidate: vi.fn() });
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

    // 保存时改名导致原筛选不再命中，列表刷新不能顺带关掉正在编辑的详情。
    rows()[0].props.onDblclick({});
    await settle();
    Object.assign(panel().props.draft, { configKey: 'site.renamed', configName: '改名', configValue: '新值' });
    vi.mocked(getRequest)
      .mockResolvedValueOnce({ data: { ...panel().props.draft } } as never)
      .mockResolvedValueOnce({ data: { list: [], total: 0 } } as never);
    await panel().props.saveChanges();
    await settle();
    expect(putRequest).toHaveBeenCalledWith('/admin/support/config', expect.objectContaining({ id: '2', configKey: 'site.renamed' }));
    expect(rows()).toHaveLength(0);
    expect(panel().props.draft.configKey).toBe('site.renamed');
    await click(root, '取消');
    expect(panel()).toBeUndefined();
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

  it('配置表单取消在前，新建保存后按返回的主键继续修改同一项，服务器规范值成为新基线', async () => {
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
    const detail = { id: '90071992547409999', configKey: 'site.slogan', configName: '平台标语', configValue: 'DiPlus通用底座', remark: '已规范备注' };
    vi.mocked(postRequest).mockResolvedValueOnce({ data: detail.id } as never);
    vi.mocked(getRequest)
      .mockResolvedValueOnce({ data: detail } as never)
      .mockResolvedValueOnce({ data: { ...detail, configValue: '全新平台标语' } } as never);
    await settle();

    await click(root, '保存');
    expect(postRequest).toHaveBeenCalledWith('/admin/support/config', {
      configKey: 'site.slogan',
      configName: '平台标语',
      configValue: 'DiPlus通用底座',
      remark: '测试备注',
    });
    expect(onReloadList).toHaveBeenCalledTimes(1);

    expect(all(root).find((item) => item.type === 'panel')?.props.title).toBe('配置项详情');
    expect(model()).toEqual(detail);
    expect(getRequest).toHaveBeenCalledWith('/admin/support/config/site.slogan');
    expect(userState.baseline).toHaveBeenCalledTimes(1);
    model().configValue = '全新平台标语';
    await click(root, '保存');

    expect(putRequest).toHaveBeenCalledWith('/admin/support/config', {
      id: '90071992547409999',
      configKey: 'site.slogan',
      configName: '平台标语',
      configValue: '全新平台标语',
      remark: '已规范备注',
    });
    expect(model().configValue).toBe('全新平台标语');
    expect(userState.baseline).toHaveBeenCalledTimes(2);
    expect(userState.restored).toHaveBeenCalledTimes(2);
    expect(postRequest).toHaveBeenCalledTimes(1);
    expect(onReloadList).toHaveBeenLastCalledWith(detail.id);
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
    vi.mocked(putRequest).mockRejectedValueOnce({ data: { code: 30001, msg: '校验未通过' } });
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { id: '234', configKey: 'site.title', configName: '标题', configValue: '保存后的值' } } as never);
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
    expect(model().configValue).toBe('保存后的值');
    expect(userState.baseline).toHaveBeenCalledTimes(1);
    await click(root, '取消');
    expect(all(root).some((item) => item.type === 'panel')).toBe(false);
  });

  it.each(['无主键', '无查询权', '回读失败', '目标不匹配', '结果未明'])('保存后%s时保留面板并禁止再发新增', async (mode) => {
    if (mode === '无主键') vi.mocked(postRequest).mockResolvedValueOnce({ data: null } as never);
    if (mode === '无查询权') userState.allow = (key) => key === 'support:config:add';
    if (mode === '回读失败') vi.mocked(getRequest).mockRejectedValueOnce(new Error('connection failed'));
    if (mode === '目标不匹配') vi.mocked(getRequest).mockResolvedValueOnce({ data: { id: '998', configKey: 'demo', configValue: '其他记录' } } as never);
    if (mode === '结果未明') vi.mocked(postRequest).mockRejectedValueOnce(new Error('timeout'));
    const { root, instance, model, onReloadList } = await mountConfigForm();
    instance.showModal();
    await settle();
    Object.assign(model(), { configName: '测试', configKey: 'demo', configValue: '演练' });
    const save = all(root).find((item) => item.type === 'panel')!.props.saveChanges;
    await save();
    await settle();
    await save();
    expect(postRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).not.toHaveBeenCalled();
    expect(all(root).find((item) => item.type === 'panel')!.props.saveChanges).toBeUndefined();
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain(mode === '结果未明' ? '未知' : '已保存');
    expect(message.warning).toHaveBeenCalledTimes(mode === '结果未明' ? 0 : 1);
    if (mode !== '结果未明') expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(model().configValue).not.toBe('其他记录');
    if (mode === '无查询权') expect(model().configValue).toBe('');
    if (mode === '无主键' || mode === '无查询权') expect(getRequest).not.toHaveBeenCalled();
    expect(onReloadList).toHaveBeenCalledTimes(mode === '结果未明' ? 0 : 1);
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

  it('首次保存分页设置后继续编辑同一项，默认页大小与二次保存均以服务端回读为准', async () => {
    const previous = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
    cleanups.push(() => applyPageSettings(previous));
    const id = '90071992547409937';
    const row = { id, configKey: 'page_settings', configName: '列表分页设置' };
    vi.mocked(postRequest).mockResolvedValueOnce({ data: id } as never);
    vi.mocked(getRequest)
      .mockResolvedValueOnce({ data: null } as never)
      .mockResolvedValueOnce({ data: { ...row, configValue: '{"options":[11,23],"defaultSize":11}' } } as never)
      .mockResolvedValueOnce({ data: { ...row, configValue: '{"options":[11,23],"defaultSize":23}' } } as never);
    const root = node('root');
    const onSaved = vi.fn();
    const app = renderer.createApp(PageSettings, { onSaved });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of ['a-form', 'a-form-item', 'a-button', 'a-select', 'a-alert']) app.component(name, container(name));
    const modal = app.mount(root) as unknown as { show(): Promise<void> };
    cleanups.push(() => app.unmount());
    await modal.show();
    await settle();
    const panel = () => all(root).find((item) => item.type === 'panel')!;
    Object.assign(panel().props.draft, { options: ['23', '11'], defaultSize: 23 });
    await settle();
    await click(root, '保存');
    expect(panel().props.draft).toEqual({ options: ['11', '23'], defaultSize: 11 });
    expect(PAGE_SIZE).toBe(11);
    expect(panel().props.dirty).toBe(false);
    panel().props.draft.defaultSize = 23;
    await settle();
    await click(root, '保存');
    expect(postRequest).toHaveBeenCalledOnce();
    expect(putRequest).toHaveBeenCalledWith('/admin/support/config', expect.objectContaining({ id, configKey: row.configKey }));
    expect(panel().props.draft.defaultSize).toBe(23);
    expect(panel().props.dirty).toBe(false);
    expect(onSaved).toHaveBeenCalledTimes(2);
    expect(userState.baseline).toHaveBeenCalledTimes(2);
  });

  it('安全配置保留详情，二次提交携带最新服务端值，回读异常后禁写且不丢失保存说明', async () => {
    const current = {
      loginFailMaxTimes: 5, loginFailLockMinutes: 30, loginActiveTimeoutMinutes: 30,
      passwordComplexityEnabled: true, regularChangePasswordMonths: 3, regularChangePasswordNotAllowRepeatTimes: 3,
      twoFactorLoginEnabled: false, fileDetectFlag: true, maxUploadFileSizeMb: 50,
    };
    vi.mocked(getRequest)
      .mockResolvedValueOnce({ data: JSON.stringify(current) } as never)
      .mockResolvedValueOnce({ data: JSON.stringify({ ...current, loginFailMaxTimes: 4, maxUploadFileSizeMb: 70 }) } as never)
      .mockRejectedValueOnce(new Error('readback failed'));
    const root = node('root');
    const app = renderer.createApp(SecuritySettings);
    app.provide(ssrContextKey, { modules: new Set() });
    // 与真实卡片一致，将操作区和内容区放入独立容器，避免两个 v-if 分支共用 key。
    app.component('a-card', defineComponent({
      setup(_, { slots }) {
        return () => h('card', [h('header', slots.extra?.()), h('body', slots.default?.())]);
      },
    }));
    for (const name of ['a-space', 'a-button', 'a-descriptions', 'a-descriptions-item', 'a-empty', 'a-form-item', 'a-alert', 'a-switch', 'a-input-number']) {
      app.component(name, container(name));
    }
    app.component('a-form', defineComponent({
      setup(_, { slots, expose }) {
        expose({ validate: vi.fn().mockResolvedValue(undefined) });
        return () => h('form', slots.default?.());
      },
    }));
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    await click(root, '详情');
    const panel = () => all(root).find((item) => item.type === 'panel')!;
    panel().props.draft.loginFailMaxTimes = 4;
    await settle();
    await click(root, '保存配置');
    expect(panel().props.draft.maxUploadFileSizeMb).toBe(70);
    expect(userState.baseline).toHaveBeenCalledOnce();
    panel().props.draft.loginFailMaxTimes = 6;
    await settle();
    await click(root, '保存配置');
    expect(putRequest).toHaveBeenLastCalledWith('/admin/support/protect/level3protect/config', expect.objectContaining({
      maxUploadFileSizeMb: 70, loginFailMaxTimes: 6,
    }));
    expect(panel().props.saveChanges).toBeUndefined();
    expect(all(panel()).find((item) => item.type === 'a-alert')?.props.message).toContain('已保存');
    expect(userState.baseline).toHaveBeenCalledOnce();
    expect(putRequest).toHaveBeenCalledTimes(2);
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
