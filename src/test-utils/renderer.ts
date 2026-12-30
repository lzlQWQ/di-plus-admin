import { createRenderer, defineComponent, h, nextTick, type RendererOptions } from 'vue';
import { Namespaces, NodeTypes, parse, type TemplateChildNode } from '@vue/compiler-dom';
import { expect } from 'vitest';

export interface TestNode {
  type: string;
  text: string;
  props: Record<string, any>;
  style?: Record<string, string>;
  children: TestNode[];
  parent: TestNode | null;
}
export function node(type: string, text = ''): TestNode {
  return { type, text, props: {}, children: [], parent: null };
}
function element(type: string): TestNode {
  // v-show 会保留元素并切换 style.display，文字与注释节点不需要此属性。
  return { ...node(type), style: { display: '' } };
}
function insert(target: TestNode, parent: TestNode, anchor: TestNode | null = null) {
  target.parent?.children.splice(target.parent.children.indexOf(target), 1);
  parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, target);
  target.parent = parent;
}
function staticNode(child: TemplateChildNode): TestNode {
  if (child.type === NodeTypes.TEXT) return node('text', child.content);
  if (child.type === NodeTypes.COMMENT) return node('comment', child.content);
  if (child.type !== NodeTypes.ELEMENT) throw new Error('静态模板中出现动态节点');
  const result = element(child.tag);
  for (const attr of child.props) {
    if (attr.type !== NodeTypes.ATTRIBUTE) throw new Error('静态模板中出现动态属性');
    result.props[attr.name] = attr.value?.content ?? '';
  }
  for (const nested of child.children) insert(staticNode(nested), result);
  return result;
}
const host: RendererOptions<TestNode, TestNode> = {
  createElement: element,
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
  insert,
  insertStaticContent(html, parent, anchor, namespace) {
    // 客户端模板可把连续静态节点合为一次插入，必须保留每个元素、属性和兄弟关系。
    const ns = namespace === 'svg' ? Namespaces.SVG : namespace === 'mathml' ? Namespaces.MATH_ML : Namespaces.HTML;
    const parsed = parse(html, { ns, comments: true, whitespace: 'preserve' });
    const children = parsed.children.map(staticNode);
    if (!children.length) throw new Error('静态模板缺少可插入的节点');
    for (const child of children) insert(child, parent, anchor);
    return [children[0], children[children.length - 1]];
  },
  remove(target) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    target.parent = null;
  },
};
export const renderer = createRenderer(host);

// Teleport 的目标按用例隔离，找不到的选择器仍由 Vue 报告。
export function rendererWithTargets(targets: ReadonlyMap<string, TestNode>) {
  return createRenderer<TestNode, TestNode>({ ...host, querySelector: (selector) => targets.get(selector) ?? null });
}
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
