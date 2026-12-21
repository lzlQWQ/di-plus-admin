import { createRenderer, defineComponent, h, nextTick } from 'vue';
import { expect } from 'vitest';

export interface TestNode {
  type: string;
  text: string;
  props: Record<string, any>;
  children: TestNode[];
  parent: TestNode | null;
}
export function node(type: string, text = ''): TestNode {
  return { type, text, props: {}, children: [], parent: null };
}
export const renderer = createRenderer<TestNode, TestNode>({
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
  patchProp: (target, key, _old, value) => {
    target.props[key] = value;
  },
  parentNode: (target) => target.parent,
  nextSibling: (target) => target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
  insert(target, parent, anchor = null) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, target);
    target.parent = parent;
  },
  remove(target) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    target.parent = null;
  },
});
export function all(root: TestNode): TestNode[] {
  return [root, ...root.children.flatMap(all)];
}
export function content(target: TestNode): string {
  return target.type === 'comment' ? '' : target.text + target.children.map(content).join('');
}
export async function settle() {
  for (let i = 0; i < 8; i++) await nextTick();
}
export function container(name: string) {
  return defineComponent({
    inheritAttrs: false,
    setup:
      (_props, { slots, attrs }) =>
      () =>
        h(name, attrs, [...(slots.default?.() || []), ...(slots.action?.() || []), ...(slots.extra?.() || []), ...(slots.footer?.() || [])]),
  });
}
export async function click(root: TestNode, label: string) {
  const button = all(root).find((item) => item.props.onClick && content(item).trim() === label);
  expect(button, `应显示“${label}”按钮`).toBeDefined();
  expect(button!.props.disabled).not.toBe(true);
  await button!.props.onClick();
  await settle();
}
