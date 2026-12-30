import { h, reactive, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { MaterialConversionInput } from '/@/api/business/material/conversion/conversion-model';
import ConversionChange from '../components/conversion-change.vue';

const warning = vi.hoisted(() => vi.fn());
vi.mock('ant-design-vue', () => ({ message: { warning } }));
vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: () => ['公斤', '克', '米'].map((dataLabel) => ({ id: 'unit-' + dataLabel, dataLabel })),
  }),
}));

function mount(current: MaterialConversionInput) {
  const draft = reactive(current);
  const apply = vi.fn((change: MaterialConversionInput) => Object.assign(draft, change));
  const dialog = ref<InstanceType<typeof ConversionChange>>();
  const app = renderer.createApp({ render: () => h(ConversionChange, { ref: dialog, current: draft, onApply: apply }) });
  for (const tag of ['modal', 'button', 'space']) app.component('a-' + tag, container(tag));
  const root = node('root');
  app.mount(root);
  const propose = async (change: MaterialConversionInput) => {
    dialog.value!.propose(change);
    await settle();
  };
  return { app, root, draft, apply, propose };
}

it('整组确认按克重换算，取消保留手填名称、单位、数量和备注', async () => {
  const original = {
    name: '手工换算',
    purchaseUnitId: 'unit-公斤',
    processUnitId: 'unit-克',
    byWeight: false,
    purchaseQty: '1',
    processQty: '1000.0',
    remark: '保留',
  };
  const patch = {
    name: '公斤转米（按克重）',
    purchaseUnitId: 'unit-公斤',
    processUnitId: 'unit-米',
    byWeight: true,
    purchaseQty: undefined,
    processQty: undefined,
  };
  const { app, root, draft, apply, propose } = mount({ ...original });
  try {
    await propose(patch);
    expect(apply).not.toHaveBeenCalled();
    expect(content(root)).toContain('手工换算公斤转米（按克重）');
    expect(content(root)).toContain('工艺单位克米');
    expect(content(root)).not.toContain('采购单位');
    expect(content(root)).toContain('固定换算按克重幅宽');
    expect(content(root)).toContain('工艺数量1000清空');
    await click(root, '取消');
    expect(draft).toEqual(original);
    expect(apply).not.toHaveBeenCalled();
    await propose(patch);
    await click(root, '确认替换');
    expect(apply).toHaveBeenCalledOnce();
    expect(draft).toEqual({ ...original, ...patch });
  } finally {
    app.unmount();
  }
});

it('物料单位对可取消或重新选择，预览期间任一单位变化都不能覆盖', async () => {
  const { app, root, draft, apply, propose } = mount({ purchaseUnitId: 'unit-公斤', processUnitId: 'unit-克' });
  const pair = { purchaseUnitId: 'unit-公斤', processUnitId: 'unit-米' };
  try {
    await propose(pair);
    all(root)
      .find((item) => item.type === 'modal')!
      .props.onCancel();
    await settle();
    expect(draft.processUnitId).toBe('unit-克');
    await propose(pair);
    draft.purchaseUnitId = 'unit-米';
    await click(root, '确认替换');
    expect(apply).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith('换算资料已变化，请重新选择');
    draft.purchaseUnitId = 'unit-公斤';
    await propose(pair);
    await click(root, '确认替换');
    expect(draft).toEqual(pair);
  } finally {
    app.unmount();
  }
});

it('只补空缺时不弹确认，同值数量保留原文，零值清空必须先确认', async () => {
  const { app, root, draft, propose } = mount({ purchaseQty: '1.000', processQty: '0' });
  try {
    await propose({ name: '固定', purchaseQty: '1', processQty: '0.00' });
    expect(draft).toEqual({ name: '固定', purchaseQty: '1.000', processQty: '0' });
    expect(content(root)).toBe('');
    await propose({ byWeight: true, purchaseQty: undefined, processQty: undefined });
    expect(content(root)).toContain('工艺数量0清空');
    await click(root, '取消');
    expect(draft.processQty).toBe('0');
  } finally {
    app.unmount();
  }
});
