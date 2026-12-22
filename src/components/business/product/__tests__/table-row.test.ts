import { describe, expect, it, vi } from 'vitest';
import { nextTick, shallowRef } from 'vue';
import { useProductRow } from '../table-row';

vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: { colorBgContainer: '#fff', colorTextBase: '#000', colorPrimary: '#1677ff' } } }) },
}));

describe('产品表格行状态', () => {
  it('按可见序号交替，按字符串 ID 标记当前行，翻页后清除', async () => {
    const first = { id: '2135266565061345281' };
    const second = { id: '2135266565061345282' };
    const data = shallowRef([first, second]);
    const attrs = useProductRow(() => data.value);
    expect(attrs(first, 0).class).toContainEqual({ 'product-row-even': false });
    expect(attrs(second, 1).class).toContainEqual({ 'product-row-even': true });
    attrs(first).onClick();
    expect(attrs(second)['aria-current']).toBeUndefined();
    data.value = [second, { ...first }];
    await nextTick();
    expect(attrs(data.value[1], 1)['aria-current']).toBe(true);
    data.value = [second];
    await nextTick();
    expect(attrs(first)['aria-current']).toBeUndefined();
  });

  it('各表独立定位，无 ID 的新行按对象区分，输入聚焦可切换当前行', () => {
    const one = {};
    const two = {};
    const data = [one, two];
    const colors = useProductRow(() => data);
    const sizes = useProductRow(() => data);
    colors(one).onClick();
    expect(sizes(one)['aria-current']).toBeUndefined();
    colors(two).onFocusin();
    expect(colors(one)['aria-current']).toBeUndefined();
    expect(colors(two)['aria-current']).toBe(true);
  });
});
