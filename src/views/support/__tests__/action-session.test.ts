import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import localKey from '/@/constants/local-storage-key-const';
import { advanceSession, bindTabSession, unbindTabSession } from '/@/lib/session-response';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import SerialForm from '../serial-number/form.vue';
import ReloadForm from '../reload/form.vue';

const api = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  validate: vi.fn(),
  confirm: vi.fn(({ onOk }: { onOk: () => void }) => onOk()),
  generate: vi.fn(),
  execute: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  report: vi.fn(),
  show: vi.fn(),
  hide: vi.fn(),
}));
vi.mock('/@/utils/local-util', () => ({ localRead: (key: string) => api.storage.get(key) }));
vi.mock('/@/api/support/serial-number-api', () => ({ serialNumberApi: { generate: api.generate } }));
vi.mock('/@/api/support/reload-api', () => ({ reloadApi: { execute: api.execute } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: api.show, hide: api.hide } }));
vi.mock('ant-design-vue', () => ({ message: { success: api.success, error: api.error }, Modal: { confirm: api.confirm } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup(_props, { attrs, slots, expose }) {
        const close = () => (attrs.onCancel as () => void)();
        expose({ requestClose: () => { close(); return true; } });
        return () => attrs.open ? h('panel', { ...attrs }, [...slots.default!(), ...slots.footer!({ close })]) : null;
      },
    }),
  };
});

function login(name: string) {
  api.storage.set(localKey.USER_TOKEN, name);
  api.storage.set(localKey.LOGIN_STAMP, name + '-stamp');
  advanceSession();
  bindTabSession(name, name + '-stamp');
}

function pause() {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => { resume = resolve; });
  return { wait, resume };
}

let unmount: (() => void) | undefined;
beforeEach(() => {
  login('first');
  api.validate.mockReset().mockResolvedValue(undefined);
  api.generate.mockReset().mockResolvedValue({ data: ['N1', 'N2'] });
  api.execute.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  unbindTabSession();
  api.storage.clear();
});

type Action = '单号' | '热加载';

async function open(kind: Action) {
  const serial = kind === '单号';
  const root = node('root');
  const app = renderer.createApp(serial ? SerialForm : ReloadForm, { onRefresh: api.refresh });
  app.config.globalProperties.$privilege = () => true;
  for (const name of ['a-form-item', 'a-input', 'a-input-number', 'a-textarea', 'a-alert', 'a-space', 'a-button']) {
    app.component(name, container(name));
  }
  app.component('a-form', defineComponent({
    inheritAttrs: false,
    setup(_props, { attrs, slots, expose }) {
      expose({ validate: api.validate });
      return () => h('form', { ...attrs }, slots.default!());
    },
  }));
  const vm = app.mount(root) as unknown as { showModal: (data: unknown) => Promise<void> };
  unmount = () => app.unmount();
  await vm.showModal(serial ? { id: '1', businessName: '示例', format: 'N', ruleType: 'DAY', lastNumber: 0 } : 'demo');
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type);
  const primary = () => all(root).find((el) => el.type === 'a-button' && el.props.type === 'primary')!;
  const edit = (value: number) => {
    const input = serial ? find('a-input-number') : all(root).find((el) => el.props.placeholder === '请输入参数');
    input!.props['onUpdate:value'](serial ? value : String(value));
  };
  if (!serial) all(root).find((el) => el.props.placeholder === '请输入运行标识')!.props['onUpdate:value']('sample');
  edit(2);
  await settle();
  expect(primary().props.disabled).toBe(false);
  const submit = primary().props.onClick as () => Promise<void>;
  return { find, primary, edit, submit, request: serial ? api.generate : api.execute };
}

describe.each(['单号', '热加载'] as const)('%s 操作与打开面板时的会话绑定', (kind) => {
  it('新账号也有相同权限，旧表单校验结束后仍不能代为提交', async () => {
    const { submit, request } = await open(kind);
    const gate = pause();
    api.validate.mockReturnValueOnce(gate.wait);
    const pending = submit();
    expect(api.validate).toHaveBeenCalledOnce();
    login('second');
    gate.resume();
    await pending;
    await submit();
    expect(api.validate).toHaveBeenCalledOnce();
    expect(api.confirm).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(api.show).not.toHaveBeenCalled();
  });

  it.each(['成功', '超时'])('提交后换号，旧请求迟到的%s不影响新账号', async (result) => {
    const { submit, request, find } = await open(kind);
    const gate = pause();
    request.mockImplementationOnce(async () => {
      await gate.wait;
      if (result === '超时') throw new Error('timeout');
      return { data: ['OLD'] };
    });
    const pending = submit();
    await settle();
    expect(request).toHaveBeenCalledOnce();
    login('second');
    gate.resume();
    await pending;
    await settle();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.error).not.toHaveBeenCalled();
    expect(api.report).not.toHaveBeenCalled();
    expect(api.refresh).not.toHaveBeenCalled();
    expect(api.hide).toHaveBeenCalledOnce();
    expect(find('panel')).toBeDefined();
    expect(find('a-alert')).toBeUndefined();
    if (kind === '单号') expect(find('a-textarea')!.props.value).toBe('');
  });

  it.each(['timeout', 30004, 30038])('结果未知（%s）时禁止从原按钮或离开确认重复提交', async (reason) => {
    const { submit, request, find, primary } = await open(kind);
    const leaveSave = find('panel')!.props['save-changes'];
    if (kind === '热加载') expect(leaveSave).toBeTypeOf('function');
    request.mockRejectedValueOnce(reason === 'timeout' ? new Error('timeout') : { data: { code: reason } });
    await Promise.all([submit(), submit()]);
    await settle();
    expect(find('a-alert')!.props.message).toContain('待核对');
    expect(primary().props.disabled).toBe(true);
    expect(find('form')!.props.disabled).toBe(true);
    expect(find('panel')!.props['save-changes']).toBeUndefined();
    await submit();
    await leaveSave?.();
    expect(request).toHaveBeenCalledOnce();
    expect(api.validate).toHaveBeenCalledOnce();
    expect(api.report).toHaveBeenCalledOnce();
    expect(api.refresh).toHaveBeenCalledTimes(kind === '热加载' ? 1 : 0);
    expect(api.success).not.toHaveBeenCalled();
  });

  it('明确拒绝时保留草稿，允许改正后重新提交一次', async () => {
    const { submit, request, find, primary, edit } = await open(kind);
    const field = kind === '单号' ? 'count' : 'args';
    request.mockRejectedValueOnce({ data: { code: 30001 } });
    await submit();
    await settle();
    expect(api.report).toHaveBeenCalledOnce();
    expect(api.refresh).not.toHaveBeenCalled();
    expect(find('form')!.props.model[field]).toBe(kind === '单号' ? 2 : '2');
    expect(primary().props.disabled).toBe(false);
    expect(find('form')!.props.disabled).toBe(false);
    edit(3);
    const sent = vi.fn();
    request.mockImplementationOnce(async (body) => {
      sent(body[field]);
      return { data: ['N1', 'N2', 'N3'] };
    });
    await submit();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(sent).toHaveBeenCalledWith(kind === '单号' ? 3 : '3');
    expect(api.success).toHaveBeenCalledOnce();
    if (kind === '单号') {
      expect(find('a-textarea')!.props.value).toBe('N1, N2, N3');
      expect(find('panel')!.props.dirty).toBe(false);
    } else {
      expect(api.refresh).toHaveBeenCalledOnce();
      expect(find('panel')).toBeUndefined();
    }
  });
});

it('热加载在二次确认期间换号，旧确认按钮不能继续执行', async () => {
  const { submit } = await open('热加载');
  api.confirm.mockImplementationOnce(() => undefined);
  const pending = submit();
  await settle();
  expect(api.confirm).toHaveBeenCalledOnce();
  login('second');
  api.confirm.mock.calls[0][0].onOk();
  await pending;
  expect(api.execute).not.toHaveBeenCalled();
  expect(api.show).not.toHaveBeenCalled();
  expect(api.refresh).not.toHaveBeenCalled();
});

it('单号表单卸载后重新进入，旧成功响应不能提示或标记新表已确认', async () => {
  const { request, submit } = await open('单号');
  const gate = pause();
  request.mockImplementationOnce(async () => {
    await gate.wait;
    return { data: ['OLD'] };
  });
  const pending = submit();
  await settle();
  expect(request).toHaveBeenCalledOnce();
  unmount!();
  unmount = undefined;
  const { edit, find } = await open('单号');
  edit(5);
  gate.resume();
  await pending;
  await settle();
  expect(find('a-textarea')!.props.value).toBe('');
  expect(find('panel')!.props.dirty).toBe(true);
  expect(api.refresh).not.toHaveBeenCalled();
  expect(api.success).not.toHaveBeenCalled();
});
