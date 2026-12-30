import { describe, expect, it, vi } from 'vitest';
import { all, container, node, renderer } from '/@/test-utils/renderer';
import DictSelect from '/@/components/support/dict-select/index.vue';

const dict = vi.hoisted(() => [
  { id: '9007199254740993701', dataLabel: '个', dataValue: 'EA', disabledFlag: false },
  { id: '9007199254740993702', dataLabel: '已停用单位', dataValue: 'old', disabledFlag: true },
  { id: '9007199254740993703', dataLabel: '隐藏单位', dataValue: 'hidden', disabledFlag: false },
]);
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => dict }) }));

function mount(options?: typeof dict) {
  const app = renderer.createApp(DictSelect, {
    options, dictCode: 'materialUnit', useId: true, hiddenOption: [dict[2].id],
  });
  app.component('a-select', container('select'));
  app.component('a-select-option', container('option'));
  app.component('a-button', container('button'));
  const root = node('root');
  app.mount(root);
  const select = all(root).find((n) => n.type === 'select')!.props;
  const items = all(root).filter((n) => n.type === 'option').map((n) => n.props);
  app.unmount();
  return { select, items };
}

describe('字典按名称搜索', () => {
  it('允许按中文名称查找单位，隐藏项和停用项不参与匹配', () => {
    const { select, items } = mount();
    expect(select['show-search']).toBeDefined();
    expect(items).toHaveLength(1);
    expect(items[0].value).toBe(dict[0].id);
    expect(select['filter-option'](' 个 ', items[0])).toBe(true);
    expect(select['filter-option'](dict[0].id, items[0])).toBe(false);
  });

  it('业务候选只匹配授权项，不回退字典', () => {
    expect(mount([]).items).toHaveLength(0);
    const { select, items } = mount([{ ...dict[0], dataLabel: 'DEMO 卷' }]);
    expect(select['filter-option']('demo', items[0])).toBe(true);
    expect(select['filter-option']('个', items[0])).toBe(false);
  });
});
