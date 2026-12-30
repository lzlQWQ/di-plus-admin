import { createStaticVNode, h, ref, Teleport } from 'vue';
import { expect, it } from 'vitest';
import { content, node, renderer, rendererWithTargets, settle } from '/@/test-utils/renderer';

it('传送目标按挂载隔离，切换禁用时复用节点，卸载后清除目标里的内容', async () => {
  const root = node('root');
  const body = node('body');
  const disabled = ref(true);
  const app = rendererWithTargets(new Map([['body', body]])).createApp({
    render: () => h(Teleport, { to: 'body', disabled: disabled.value }, [h('span', '款图')]),
  });
  app.mount(root);
  try {
    const image = root.children.find(child => child.type === 'span');
    expect(content(root)).toBe('款图');
    expect(content(body)).toBe('');
    disabled.value = false;
    await settle();
    expect(content(root)).toBe('');
    expect(content(body)).toBe('款图');
    expect(body.children.find(child => child.type === 'span')).toBe(image);
  } finally {
    app.unmount();
  }
  expect(body.children).toHaveLength(0);
});

it('客户端静态片段按锚点插入并整段移除，保留结构、文字和属性', async () => {
  const root = node('root');
  const visible = ref(false);
  const app = renderer.createApp({
    render: () => h('section', [
      h('b', { key: 'start' }, '前'),
      ...(visible.value ? [createStaticVNode('<span data-name="stage">工序<strong>甲 &amp; 乙</strong></span><i>说明</i>', 2)] : []),
      h('b', { key: 'end' }, '后'),
    ]),
  });
  app.mount(root);
  try {
    expect(content(root)).toBe('前后');
    visible.value = true;
    await settle();
    const section = root.children[0];
    expect(section.children.map(child => child.type)).toEqual(['b', 'span', 'i', 'b']);
    expect(section.children[1].props['data-name']).toBe('stage');
    expect(section.children[1].children[1].type).toBe('strong');
    expect(section.children[1].children[1].parent).toBe(section.children[1]);
    expect(content(root)).toBe('前工序甲 & 乙说明后');
    visible.value = false;
    await settle();
    expect(section.children.map(child => child.type)).toEqual(['b', 'b']);
    expect(content(root)).toBe('前后');
  } finally {
    app.unmount();
  }
});
