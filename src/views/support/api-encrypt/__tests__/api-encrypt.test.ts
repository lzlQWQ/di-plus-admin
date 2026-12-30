import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import Page from '../api-encrypt-index.vue';

const api = vi.hoisted(() => ({
  testRequestEncrypt: vi.fn(),
  testResponseEncrypt: vi.fn(),
  testDecryptAndEncrypt: vi.fn(),
  testArray: vi.fn(),
}));
const report = vi.hoisted(() => vi.fn());
const user = reactive({
  allowed: true,
  sessionGeneration: 1,
  hasPermission: (name: string): boolean => user.allowed && name === 'support:apiEncrypt:manage',
});
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/api/support/api-encrypt-api', () => ({ encryptApi: api }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => user.sessionGeneration,
  isCurrentSession: (generation: number) => generation === user.sessionGeneration,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: report } }));
vi.mock('/@/lib/encrypt', () => ({ encryptData: () => '请求示例' }));

let root: TestNode;
let app: ReturnType<typeof renderer.createApp>;
const find = (parent: TestNode, type: string) => all(parent).filter((n) => n.type === type);
const cards = () => find(root, 'card');
const lines = (card: TestNode) => find(card, 'dd').map(content);
const submit = (card: TestNode) => find(card, 'form')[0].props.onSubmit({ preventDefault: vi.fn() });
const busy = (card: TestNode) => find(card, 'button')[0].props.loading;
async function fill(card: TestNode, field: 'input' | 'input-number', value: unknown) {
  const update = find(card, field)[0].props['onUpdate:value'];
  for (const handler of Array.isArray(update) ? update : [update]) handler(value);
  await settle();
}

beforeEach(() => {
  user.allowed = true;
  user.sessionGeneration = 1;
  report.mockClear();
  for (const send of Object.values(api)) send.mockReset().mockResolvedValue({ data: '回显示例', encryptData: '返回示例' });
  root = node('root');
  app = renderer.createApp(Page);
  for (const tag of ['alert', 'card', 'form', 'form-item', 'input', 'input-number', 'button']) app.component('a-' + tag, container(tag));
  app.directive('privilege', {});
  app.mount(root);
});
afterEach(() => app.unmount());

describe('接口加解密演示', () => {
  it('四种演示各走原有入口，清空一项不影响其他结果', async () => {
    expect(cards()).toHaveLength(4);
    for (const card of cards()) await submit(card);
    await settle();
    for (const send of Object.values(api)) expect(send).toHaveBeenCalledOnce();
    expect(api.testArray.mock.calls[0][0]).toHaveLength(3);
    expect(cards().map((card) => lines(card).length)).toEqual([3, 3, 4, 4]);
    await click(cards()[2], '清空结果');
    expect(cards().map((card) => lines(card).length)).toEqual([3, 3, 0, 4]);
  });

  it('输入变化立即清除旧回显，空姓名或不合规年龄不提交，恢复示例后可以继续', async () => {
    const card = cards()[0];
    await submit(card);
    await settle();
    expect(lines(card)).toHaveLength(3);
    await fill(card, 'input', '   ');
    expect(lines(card)).toHaveLength(0);
    await submit(card);
    await settle();
    expect(find(card, 'form-item')[0].props.help).toBe('请填写姓名');
    await click(card, '恢复示例');
    for (const age of [null, 0, -1, 1.5, 2147483648]) {
      await fill(card, 'input-number', age);
      await submit(card);
      await settle();
      expect(find(card, 'form-item')[1].props.help).toBe('请填写正整数年龄');
    }
    expect(api.testRequestEncrypt).toHaveBeenCalledOnce();
    await click(card, '恢复示例');
    await submit(card);
    await settle();
    expect(lines(card)).toHaveLength(3);
    expect(api.testRequestEncrypt).toHaveBeenCalledTimes(2);
  });

  it('一次仅发一个请求，失败后释放按钮并保留手动重试入口', async () => {
    const card = cards()[1];
    let reject!: (error: Error) => void;
    api.testResponseEncrypt.mockReturnValueOnce(new Promise((_, fail) => (reject = fail)));
    const pending = submit(card);
    await submit(card);
    await settle();
    expect(busy(card)).toBe(true);
    expect(api.testResponseEncrypt).toHaveBeenCalledOnce();
    reject(new Error('测试失败'));
    await pending;
    await settle();
    expect(report).toHaveBeenCalledOnce();
    expect(busy(card)).toBe(false);
    expect(lines(card)).toHaveLength(0);
    expect(find(card, 'alert')).toHaveLength(1);
    await submit(card);
    await settle();
    expect(lines(card)).toHaveLength(3);
    expect(find(card, 'alert')).toHaveLength(0);
  });

  it('换会话后丢弃旧结果和旧请求，撤权后不可再次触发', async () => {
    const old = cards()[0];
    await submit(old);
    await settle();
    expect(lines(old)).toHaveLength(3);
    let resolve!: (value: object) => void;
    api.testArray.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    const pending = submit(cards()[3]);
    user.sessionGeneration++;
    await settle();
    resolve({ data: '旧会话返回' });
    await pending;
    await settle();
    expect(find(root, 'dd')).toHaveLength(0);
    const retained = find(cards()[0], 'form')[0].props.onSubmit;
    user.allowed = false;
    await settle();
    expect(cards()).toHaveLength(0);
    await retained({ preventDefault: vi.fn() });
    expect(api.testRequestEncrypt).toHaveBeenCalledOnce();
  });
});
