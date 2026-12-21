import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import ConfigList from '../list.vue';
import ConfigForm from '../form.vue';
import { configApi, type ConfigVO } from '/@/api/support/config-api';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userState = vi.hoisted(() => ({
  allow: (_permission: string) => true,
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
  message: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: { render: () => null } }));

const cleanups: (() => void)[] = [];

beforeEach(() => {
  userState.allow = () => true;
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
  app.config.globalProperties.$privilege = (permission: string) => userState.allow(permission);
  for (const name of ['a-form-item', 'a-space', 'a-button', 'a-input', 'a-textarea']) {
    app.component(name, container(name));
  }
  app.component(
    'a-modal',
    defineComponent({
      inheritAttrs: false,
      props: ['open', 'title', 'width'],
      setup:
        (props, { slots, attrs }) =>
        () =>
          props.open
            ? h('a-modal', { ...attrs, title: props.title, width: props.width }, [...(slots.default?.() || []), ...(slots.footer?.() || [])])
            : null,
    })
  );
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
  it('列表展示配置项的编辑入口', async () => {
    const list = [
      { id: '1', configKey: 'site.title' },
      { id: '2', configKey: 'site.slogan' },
    ];
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { list, total: 2 } } as never);
    const root = node('root');
    const app = renderer.createApp(ConfigList);
    app.directive('privilege', () => {});
    app.config.globalProperties.$idRowKey = (row: ConfigVO) => row.id;
    for (const name of [
      'a-form',
      'a-form-item',
      'a-input',
      'a-button-group',
      'a-button',
      'a-card',
      'a-row',
      'a-pagination',
      'SearchOutlined',
      'ReloadOutlined',
      'PlusOutlined',
      'a-space',
      'a-textarea',
    ]) {
      app.component(name, container(name));
    }
    app.component('a-modal', { render: () => null });
    app.component(
      'a-table',
      defineComponent({
        props: ['dataSource'],
        setup:
          (props, { slots }) =>
          () =>
            h(
              'table',
              props.dataSource.map((record: ConfigVO) => h('row', slots.bodyCell?.({ record, column: { dataIndex: 'action' } })))
            ),
      })
    );
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    expect(
      all(root)
        .filter((item) => item.type === 'row')
        .map(content)
    ).toEqual(['编辑', '编辑']);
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
