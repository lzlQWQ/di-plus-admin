import { h, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import Quantity from '../quantity.vue';
import { auxiliaryModes } from '../auxiliary-modes';

const api = vi.hoisted(() => ({ queryDetail: vi.fn(), calculate: vi.fn(), inboundSource: vi.fn(), issueSource: vi.fn() }));
vi.mock('/@/api/business/material/conversion/conversion-api', () => ({ materialConversionApi: api }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: api, materialAccessoryApi: api }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('unit') }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true, canViewField: () => true }) }));
vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({ getDictData: () => [{ id: '80', dataLabel: '公斤' }, { id: '110', dataLabel: '码' }] }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() } }));

it('入库按真实来源和原档案版本换算，换源后不能将旧响应带入新单', async () => {
  const source = ref('130');
  const apply = vi.fn();
  const app = renderer.createApp({ render: () => h(Quantity, { sourceId: source.value, supply: 'Inbound', disabled: false, onApply: apply }) });
  for (const tag of ['button', 'modal', 'space', 'select']) app.component('a-' + tag, container(tag));
  const root = node('root');
  const form = (name: string) => all(root).find((row) => row.type === name)!.props;
  api.inboundSource.mockResolvedValue({ data: { materialId: '9001', materialType: 'fabric', unit: '公斤' } });
  api.queryDetail.mockResolvedValue({ data: { id: '9001', version: 4, purchaseUnitId: '80', units: [{ unitId: '110' }] } });
  try {
    app.mount(root);
    await click(root, '换算数量');
    expect(api.inboundSource).toHaveBeenCalledWith('130', undefined);
    expect(api.queryDetail).toHaveBeenCalledWith('9001');
    form('number')['onUpdate:value']('10');
    form('select')['onUpdate:value']('NET_YARD');
    api.calculate.mockResolvedValueOnce({ data: '3.91885714' });
    await form('modal').onOk();
    expect(api.calculate).toHaveBeenCalledWith({
      id: '9001', version: 4, quantity: '10', fromUnitId: '110', toUnitId: '80', rollMode: 'NET_YARD',
    });
    expect(apply).toHaveBeenCalledExactlyOnceWith('3.91885714');
    await settle();
    await click(root, '换算数量');
    form('number')['onUpdate:value']('11');
    let resolve!: (response: { data: string }) => void;
    api.calculate.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const request = form('modal').onOk();
    source.value = '140';
    await settle();
    resolve({ data: '4.31074286' });
    await request;
    expect(apply).toHaveBeenCalledOnce();
  } finally {
    app.unmount();
  }
});

it('码米空差与按卷扣重独立，隐藏参数后不再提供对应公式', () => {
  const allow = () => true;
  expect(auxiliaryModes('码', '米', allow).map((option) => option.value)).toEqual(['YARD_FACTOR', 'YARD_PERCENT']);
  expect(auxiliaryModes('码', '米', (key) => key !== 'spaceDiff')).toEqual([]);
  expect(auxiliaryModes('公斤', '码', (key) => key !== 'paperPot').map((option) => option.value)).toEqual(['GRAM_PER_YARD', 'INCH_YARD_KG']);
  expect(auxiliaryModes('kg', 'yd', (key) => key !== 'fabricWidth').map((option) => option.value)).toEqual(['GRAM_PER_YARD']);
  expect(auxiliaryModes('千克', '碼', (key) => key !== 'gramWeight')).toEqual([]);
  expect(auxiliaryModes('lbs', 'yds', (key) => key !== 'fabricWidth').map((option) => option.value)).toEqual(['GRAM_PER_YARD']);
  expect(auxiliaryModes('kg', '厘米', allow)).toEqual([]);
});
