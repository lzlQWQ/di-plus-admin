import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import PackingSizeBrowser from '../components/packing-size-browser.vue';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { info: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

let unmount: () => void;
afterEach(() => unmount?.());
const choices = [
  { code: 'S', name: '小码', state: '可选' },
  { code: 'M', name: '中码', state: '可选' },
  { code: 'XL', name: '加大', state: '已有箱规' },
];
async function mount(items = choices, remaining = 199, sourceCode?: string) {
  const root = node('root');
  const onConfirm = vi.fn(),
    onCancel = vi.fn();
  const app = renderer.createApp(PackingSizeBrowser, { caption: '国内 · 小箱', choices: items, remaining, sourceCode, onConfirm, onCancel });
  for (const name of ['modal', 'input', 'button', 'space', 'pagination']) app.component('a-' + name, container(name));
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () =>
          h(
            'table',
            attrs,
            (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])
          ),
    })
  );
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((n) => n.type === type)!.props;
  const header = (field: string) => all(root).find((n) => n.type === 'header' && n.props.field === field)!.props;
  const selection = () => find('table')['row-selection'];
  const confirm = () => all(root).find((n) => n.type === 'button' && content(n).startsWith('确认展开'))!.props;
  async function search(value: string) {
    find('input')['onUpdate:value'](value);
    await settle();
  }
  return { root, onCancel, onConfirm, find, confirm, selection, search, header };
}
describe('箱规展开款码浏览框', () => {
  it('初始空选，单击定位不会误选，双击或回车只切换勾选，取消不回传', async () => {
    const { root, selection, confirm, onConfirm, onCancel, find } = await mount();
    expect(selection().selectedRowKeys).toEqual([]);
    const row = find('table')['custom-row'](choices[1]);
    row.onClick({ detail: 1 });
    await settle();
    expect(confirm().disabled).toBe(true);
    confirm().onClick();
    row.onDblclick({});
    await settle();
    expect(selection().selectedRowKeys).toEqual(['M']);
    expect(content(root)).toContain('全码原行将改为 M，另新增 0 条箱规');
    row.onKeydown({ key: 'Enter', preventDefault() {} });
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    await click(root, '取消');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('筛选只保留命中项，清空条件与重置均不恢复隐藏勾选，按原始顺序确认', async () => {
    const { root, header, selection, search, find, onConfirm } = await mount();
    expect(selection().getCheckboxProps(choices[2]).disabled).toBe(true);
    selection().onChange(['XL', 'M', 'S', '不存在']);
    await settle();
    expect(selection().selectedRowKeys).toEqual(['M', 'S']);
    await search(' m ');
    expect(find('table').dataSource).toEqual([choices[1]]);
    expect(selection().selectedRowKeys).toEqual(['M']);
    await search('');
    expect(selection().selectedRowKeys).toEqual(['M']);
    header('name').onFilter('小');
    await settle();
    expect(find('table').dataSource).toEqual([choices[0]]);
    await click(root, '重置');
    expect(selection().selectedRowKeys).toEqual([]);
    header('code').onSort();
    await settle();
    expect(find('table').dataSource[0].code).toBe('M');
    await click(root, '全选当前结果（2）');
    await click(root, '确认展开（2）');
    expect(onConfirm).toHaveBeenCalledWith(['S', 'M']);
  });
  it('已有来源码与已有组合禁选，清空后仍保留来源行', async () => {
    const items = [{ ...choices[0], state: '来源行' }, choices[1], choices[2]];
    const { root, selection, confirm, find } = await mount(items, 1, 'S');
    expect(selection().getCheckboxProps(items[0]).disabled).toBe(true);
    find('table')['custom-row'](items[0]).onDblclick({});
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    await click(root, '全选当前结果（1）');
    expect(selection().selectedRowKeys).toEqual(['M']);
    expect(confirm().disabled).toBe(false);
    await click(root, '清空选择');
    expect(content(root)).toContain('保留原行款码 S');
  });
  it('已满 200 条且指定码时提前提示，不允许勾选', async () => {
    const items = [{ ...choices[0], state: '来源行' }, choices[1], choices[2]];
    const { root, selection, confirm, onConfirm } = await mount(items, 0, 'S');
    expect(content(root)).toContain('已满 200 条');
    expect(selection().getCheckboxProps(items[1]).disabled).toBe(true);
    selection().onChange(['M']);
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    expect(confirm().disabled).toBe(true);
    confirm().onClick();
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('全码行不占新增额度，超限时可缩小选择后确认', async () => {
    const { root, selection, confirm, onConfirm } = await mount(choices, 0);
    await click(root, '全选当前结果（2）');
    expect(confirm().disabled).toBe(true);
    expect(content(root)).toContain('最多可选 1 项');
    selection().onChange(['M']);
    await settle();
    await click(root, '确认展开（1）');
    expect(onConfirm).toHaveBeenCalledWith(['M']);
  });
  it('跨页保留勾选，可全选筛选后的所有页，空结果不会带回隐藏项', async () => {
    const matching = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({ code: String(i), name: '常规', state: '可选' }));
    const { root, selection, find, search, confirm } = await mount([...matching, ...choices]);
    await search('常规');
    expect(find('table').dataSource).toHaveLength(PAGE_SIZE);
    selection().onChange(['0']);
    find('pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(selection().selectedRowKeys).toEqual(['0']);
    expect(find('table').dataSource).toEqual([matching[PAGE_SIZE]]);
    await click(root, '全选当前结果（' + matching.length + '）');
    expect(selection().selectedRowKeys).toEqual(matching.map((s) => s.code));
    await search('无匹配');
    expect(find('table').dataSource).toEqual([]);
    expect(confirm().disabled).toBe(true);
    await click(root, '重置');
    expect(selection().selectedRowKeys).toEqual([]);
    expect(find('pagination').current).toBe(1);
  });
});
