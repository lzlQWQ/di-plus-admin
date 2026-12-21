import { createRenderer, h, nextTick, reactive, type VNode } from 'vue';
import { describe, expect, it } from 'vitest';
import EnumTag from '../index.vue';
import enumPlugin from '/@/plugins/enum-plugin';
import registry from '/@/constants';

interface TestNode {
  type: string;
  text: string;
  props: Record<string, unknown>;
  children: TestNode[];
  parent: TestNode | null;
}

function node(type: string, text = ''): TestNode {
  return { type, text, props: {}, children: [], parent: null };
}

// 用 Vue 的内存渲染器检查真实组件更新，不依赖浏览器环境。
const renderer = createRenderer<TestNode, TestNode>({
  createElement: (type) => node(type),
  createText: (text) => node('text', text),
  createComment: (text) => node('comment', text),
  setText: (target, text) => {
    target.text = text;
  },
  setElementText: (target, text) => {
    target.text = text;
    target.children = [];
  },
  patchProp: (target, key, _previous, value) => {
    target.props[key] = value;
  },
  parentNode: (target) => target.parent,
  nextSibling: (target) => target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
  insert(target, parent, anchor = null) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1);
    const index = anchor ? parent.children.indexOf(anchor) : parent.children.length;
    parent.children.splice(index, 0, target);
    target.parent = parent;
  },
  remove(target) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    target.parent = null;
  },
});

function mount(initial: { enumName: string; value?: string | number | boolean | null }) {
  const props = reactive(initial);
  const root = node('root');
  const app = renderer.createApp({ render: () => h(EnumTag, props) });
  app.use(enumPlugin, registry);
  app.component('a-tag', {
    props: ['color'],
    setup:
      (tagProps: { color?: string }, { slots }: { slots: { default?: () => VNode[] } }) =>
      () =>
        h('tag', { color: tagProps.color }, slots.default?.()),
  });
  app.mount(root);
  return { props, root, unmount: () => app.unmount() };
}

function content(target: TestNode): string {
  return target.type === 'comment' ? '' : target.text + target.children.map(content).join('');
}

describe('枚举标签', () => {
  it.each([
    [1, '启用', 'success'],
    [0, '禁用', 'error'],
  ])('通用状态 %s 按枚举配置展示名称和颜色', (value, desc, color) => {
    const view = mount({ enumName: 'ENABLE_STATUS_ENUM', value });
    expect(content(view.root)).toBe(desc);
    expect(view.root.children.find((item) => item.type === 'tag')?.props.color).toBe(color);
    view.unmount();
  });

  it('未配置颜色的枚举使用默认标签', () => {
    const view = mount({ enumName: 'USER_TYPE_ENUM', value: 1 });
    expect(content(view.root)).toBe('管理端');
    expect(view.root.children.find((item) => item.type === 'tag')?.props.color).toBeUndefined();
    view.unmount();
  });

  it.each([null, undefined, 2, '1'])('空值和未匹配值 %s 展示占位符，保留原始值类型', (value) => {
    const view = mount({ enumName: 'ENABLE_STATUS_ENUM', value });
    expect(content(view.root)).toBe('—');
    expect(view.root.children.some((item) => item.type === 'tag')).toBe(false);
    view.unmount();
  });

  it('值或枚举名称变化后同步更新标签，并可从空值恢复', async () => {
    const view = mount({ enumName: 'ENABLE_STATUS_ENUM', value: 1 });
    view.props.value = 0;
    await nextTick();
    expect(content(view.root)).toBe('禁用');
    expect(view.root.children.find((item) => item.type === 'tag')?.props.color).toBe('error');
    view.props.value = null;
    await nextTick();
    expect(content(view.root)).toBe('—');
    view.props.enumName = 'GENDER_ENUM';
    view.props.value = 1;
    await nextTick();
    expect(content(view.root)).toBe('男');
    expect(view.root.children.find((item) => item.type === 'tag')?.props.color).toBe('blue');
    view.unmount();
  });
});
