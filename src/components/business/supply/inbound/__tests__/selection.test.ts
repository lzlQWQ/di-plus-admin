import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import FrameReceipts from '../frame-receipts.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(), postRequest: vi.fn(), warning: vi.fn(), close: vi.fn(), refresh: vi.fn(), validate: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: api.getRequest, postRequest: api.postRequest, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true }),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: api.warning, success: vi.fn() }, Modal: {},
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(), ready: ref(true), problem: ref(''), dirty: ref(false), validate: api.validate,
    design: { schema: ref(), shown: () => true },
    attach: (row: object) => ({ ...row, extensions: { ext_date: ['2026-12-29'] } }),
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots, expose }) => {
      expose({ hasQuery: false, reset: vi.fn() });
      return () => h('grid', attrs, [
        ...slots.action?.() ?? [],
        ...(attrs['data-source'] as object[]).map(record => h('row',
          (attrs.columns as object[]).map(column => h('cell', slots.bodyCell?.({ column, record }) ?? [])))),
      ]);
    },
  }),
}));

const ids = ['9007199254740999', '9007199254741000', '9007199254741001'];
const rootPath = '/admin/supply/Inbound/';
const firstBin = { label: '原仓 · A', value: '9007199254742001' };
const otherBin = { label: firstBin.label, value: '9007199254742002' };
function source(value: string) {
  return { data: [{ value, label: '检验单 · 整框', remaining: '0.0000000001' }] };
}
beforeEach(() => {
  api.validate.mockReturnValue(true);
  api.getRequest.mockImplementation((url: string, params: { parent?: string; keyword: string }) => {
    if (url === rootPath + 'options/sourceId') {
      const id = ids[['001', '002', '003'].indexOf(params.keyword)];
      return id ? source(id) : { data: [] };
    }
    return { data: [params.parent === ids[2] ? otherBin : firstBin] };
  });
});
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.resetAllMocks();
});

async function mount(remarkWritable = false) {
  const root = node('root');
  const app = renderer.createApp(FrameReceipts, { allowed: true, remarkWritable, onClose: api.close, onReloadList: api.refresh });
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-input', defineComponent({
    setup: (_, { attrs, expose }) => {
      expose({ focus: vi.fn() });
      return () => h('input', attrs);
    },
  }));
  for (const tag of ['button', 'form', 'form-item', 'space', 'date-picker', 'select', 'alert', 'spin', 'typography-text'])
    app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const controls = (type: string) => all(root).filter(item => item.type === type).map(item => item.props);
  const scan = async (text: string) => {
    controls('input')[0]['onUpdate:value'](text);
    await controls('input')[0].onPressEnter();
    await settle();
  };
  const choose = async (index: number, value: string) => {
    controls('select')[index].onChange(value);
    await settle();
  };
  const rows = () => controls('grid')[0]['data-source'];
  return { root, controls, scan, choose, rows };
}

describe('采购入库 · 多框扫码', () => {
  it('精确原码、十位小数量、库位按来源选取，不能跨仓套用同名库位', async () => {
    const { root, controls, scan, choose, rows } = await mount();
    controls('date-picker')[0]['onUpdate:value']('2026-12-29');
    await scan(' 001 ');
    await choose(0, firstBin.value);
    await scan('001');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('重复'));
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(api.getRequest).toHaveBeenCalledWith(rootPath + 'options/sourceId', { keyword: '001', inboundMode: 'FRAME' });
    await scan('002');
    await scan('003');
    expect(rows()[1].binId).toBeUndefined();
    controls('grid')[0].rowSelection.onChange(['002', '003']);
    await settle();
    await click(root, '沿用首框库位（1）');
    expect(rows()[1].binId).toBe(firstBin.value);
    expect(rows()[2].binId).toBeUndefined();
    expect(api.getRequest).toHaveBeenCalledWith(rootPath + 'options/binId', { parent: ids[2], keyword: undefined });
    await choose(2, firstBin.value);
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    await choose(2, otherBin.value);
    api.postRequest.mockResolvedValue({ data: ['10', '11', '12'] });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledWith(rootPath + 'frame-receipts', {
      rows: ids.map((sourceId, i) => ({
        values: {
          bizDate: '2026-12-29', inboundMode: 'FRAME', sourceId, binId: i === 2 ? otherBin.value : firstBin.value,
          materialBarcode: ['001', '002', '003'][i], quantity: '0.0000000001',
        },
        extensions: { ext_date: ['2026-12-29'] },
      })),
    });
    expect(api.refresh).toHaveBeenCalledOnce();
    expect(api.close).not.toHaveBeenCalled();
    expect(controls('record-panel')[0].dirty).toBe(false);
    const saved = controls('select').find(item => item['aria-label'] === '选择已保存的单据');
    expect(saved?.options.map((item: { value: string }) => item.value)).toEqual(['10', '11', '12']);
    expect(rows()).toHaveLength(3);
  });

  it('连续扫码响应倒序仍按原顺序排列，动态字段缺失阻止全批提交，超时刷新不重发', async () => {
    const { root, scan, choose, rows, controls } = await mount(true);
    controls('input')[1]['onUpdate:value'](' 同批到仓 ');
    let finish!: (value: ReturnType<typeof source>) => void;
    api.getRequest.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const opening = scan('002');
    await scan('001');
    finish(source(ids[1]));
    await opening;
    expect(rows().map((row: { sourceId: string }) => row.sourceId)).toEqual([ids[1], ids[0]]);
    await choose(0, firstBin.value);
    expect(rows()[1].binId).toBeUndefined();
    controls('grid')[0].rowSelection.onChange(['001']);
    await settle();
    await click(root, '沿用首框库位（1）');
    api.validate.mockReturnValueOnce(false);
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    api.postRequest.mockRejectedValueOnce({ data: { code: 30004 } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0][1].rows.map((row: { values: { remark: string } }) => row.values.remark)).toEqual(['同批到仓', '同批到仓']);
    expect(api.close).not.toHaveBeenCalled();
    expect(controls('alert').some(item => String(item.message).includes('保存结果未确认'))).toBe(true);
    expect(controls('record-panel')[0]['save-changes']).toBeUndefined();
    expect(api.refresh).toHaveBeenCalledOnce();
  });
  it('上限 30 框，超过时不再请求候选或静默丢弃框码', async () => {
    const { controls, scan, rows } = await mount();
    for (let i = 0; i < 30; i++) await scan('F' + i);
    await scan('F30');
    expect(rows()).toHaveLength(30);
    expect(api.getRequest).toHaveBeenCalledTimes(30);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('30'));
    expect(controls('input')[0].value).toBe('F30');
  });

  it('无合格来源和重复检验单不能加入提交，框码可以移除后更正', async () => {
    const { root, controls, scan, choose, rows } = await mount();
    await scan('001');
    await choose(0, firstBin.value);
    await scan('000');
    api.getRequest.mockResolvedValueOnce(source(ids[0]));
    await scan('002');
    expect(rows()[1].error).toContain('无可入库');
    expect(rows()[2].error).toContain('重复');
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    controls('grid')[0].rowSelection.onChange(['000', '002']);
    await settle();
    await click(root, '移除所选');
    expect(rows()).toHaveLength(1);
    api.postRequest.mockResolvedValue({ data: ['123'] });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
  });
});
