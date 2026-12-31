import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { createRenderer, defineComponent, h, nextTick, reactive, ref, ssrContextKey } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changedKeys, confirmChanges, markChanges, snapshot } from '../changes';
import RecordPanel from '../index.vue';
import { canDock, panelWidth, resizeIntent } from '../width';

const modal = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock('ant-design-vue', () => ({
  Button: 'button',
  Modal: modal,
  theme: {
    useToken: () => ({
      token: {
        value: {
          colorBgContainer: '#fff',
          colorText: '#000',
          colorBorderSecondary: '#f0f0f0',
          colorTextQuaternary: '#ccc',
          colorError: '#ff4d4f',
          colorPrimary: '#1677ff',
        },
      },
    }),
  },
}));
vi.mock('@ant-design/icons-vue', () => ({
  CloseOutlined: 'close-icon',
  DownOutlined: 'down-icon',
  UpOutlined: 'up-icon',
  FullscreenExitOutlined: 'fullscreen-exit-icon',
  FullscreenOutlined: 'fullscreen-icon',
}));

const testDir = dirname(fileURLToPath(import.meta.url));
function ensureClientRender(component: Record<string, any>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(VueRuntime);
  }
  return component;
}
ensureClientRender(RecordPanel as Record<string, any>, '../index.vue');

interface MockFieldSpec {
  changeField?: string;
  labelText?: string;
  labelFor?: string;
  controlId?: string;
  cells?: string[];
}

function createFieldElement(spec: MockFieldSpec) {
  const attributes = new Map<string, string>();
  const toggleAttribute = vi.fn((name: string, force?: boolean) => {
    const next = force ?? !attributes.has(name);
    if (next) attributes.set(name, '');
    else attributes.delete(name);
    return next;
  });
  const labelNode = spec.labelText || spec.labelFor ? { htmlFor: spec.labelFor || '', textContent: spec.labelText || '' } : null;
  const controlNode = spec.controlId ? { id: spec.controlId } : null;
  const cellNodes = (spec.cells || []).map((cell) => ({ dataset: { recordCell: cell } }));
  return {
    dataset: spec.changeField ? { changeField: spec.changeField } : {},
    toggleAttribute,
    hasAttribute: (name: string) => attributes.has(name),
    querySelector: (selector: string) => {
      if (selector === '.ant-form-item-label label') return labelNode;
      if (selector === '[id]') return controlNode;
      return null;
    },
    querySelectorAll: (selector: string) => (selector === '[data-record-cell]' ? cellNodes : []),
  };
}

interface PanelTestNode {
  type: string;
  text: string;
  props: Record<string, any>;
  children: PanelTestNode[];
  parent: PanelTestNode | null;
  style: Record<string, string>;
  inert?: boolean;
  getAttribute: (name: string) => string | null;
  focus: ReturnType<typeof vi.fn>;
  contains: () => boolean;
  querySelector: ReturnType<typeof vi.fn>;
  querySelectorAll: ReturnType<typeof vi.fn>;
}

function createPanelNode(type: string, text = ''): PanelTestNode {
  const item: PanelTestNode = {
    type,
    text,
    props: {},
    children: [],
    parent: null,
    style: {},
    getAttribute: (name: string) => {
      const val = item.props[name];
      return val === undefined || val === null ? null : String(val);
    },
    focus: vi.fn(),
    contains: () => false,
    querySelector: vi.fn(() => null),
    querySelectorAll: vi.fn(() => []),
  };
  return item;
}

function flatten(root: PanelTestNode): PanelTestNode[] {
  return [root, ...root.children.flatMap(flatten)];
}

function textContent(target: PanelTestNode): string {
  return target.type === 'comment' ? '' : target.text + target.children.map(textContent).join('');
}

function classList(node: PanelTestNode): string[] {
  const raw = node.props.class;
  if (typeof raw === 'string') return raw.split(/\s+/).filter(Boolean);
  if (Array.isArray(raw)) {
    return raw.flatMap((entry) => {
      if (typeof entry === 'string') return entry.split(/\s+/).filter(Boolean);
      if (entry && typeof entry === 'object') {
        return Object.entries(entry)
          .filter(([, enabled]) => !!enabled)
          .map(([name]) => name);
      }
      return [];
    });
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, enabled]) => !!enabled)
      .map(([name]) => name);
  }
  return [];
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.unstubAllGlobals();
});

function mountRecordPanel(initial: {
  draft: Record<string, any>;
  layout?: { clientWidth: number };
  dialogWidth?: number;
  changeLabels?: Record<string, string>;
  extraChangeLabels?: string[];
  saveChanges?: () => unknown;
  onOk?: () => void;
}) {
  const body = createPanelNode('body');
  const host = createPanelNode('div');
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  vi.stubGlobal('window', {
    innerWidth: 1200,
    addEventListener: vi.fn((type: string, fn: (...args: any[]) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: (...args: any[]) => void) => {
      listeners.get(type)?.delete(fn);
    }),
  });
  vi.stubGlobal('document', {
    getElementById: vi.fn(() => null),
    querySelectorAll: vi.fn(() => []),
    activeElement: null,
    body,
    querySelector: vi.fn((selector: string) => (selector === '.admin-layout-content' && initial.layout ? { parentElement: initial.layout } : null)),
  });

  const panelRenderer = createRenderer<PanelTestNode, PanelTestNode>({
    createElement: (type) => createPanelNode(type),
    createText: (text) => createPanelNode('text', text),
    createComment: (text) => createPanelNode('comment', text),
    setText: (target, text) => {
      target.text = text;
    },
    setElementText: (target, text) => {
      target.text = text;
      target.children = [];
    },
    patchProp: (target, key, _old, value) => {
      if (key === 'style' && value && typeof value === 'object') {
        target.style = { ...value };
      }
      target.props[key] = value;
    },
    parentNode: (target) => target.parent,
    nextSibling: (target) => target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
    insert(target, parent, anchor = null) {
      if (target.parent) {
        const prev = target.parent.children.indexOf(target);
        if (prev >= 0) target.parent.children.splice(prev, 1);
      }
      const index = anchor ? parent.children.indexOf(anchor) : parent.children.length;
      parent.children.splice(index >= 0 ? index : parent.children.length, 0, target);
      target.parent = parent;
    },
    remove(target) {
      if (!target.parent) return;
      const idx = target.parent.children.indexOf(target);
      if (idx >= 0) target.parent.children.splice(idx, 1);
      target.parent = null;
    },
    querySelector: () => body,
  });

  const open = ref(true);
  const draft = reactive(initial.draft);
  const panelRef = ref<{ requestClose: () => Promise<boolean>; resetChanges: () => void; dirty: boolean }>();
  const closed = vi.fn();

  const Wrapper = defineComponent({
    setup() {
      return () =>
        h(
          RecordPanel,
          {
            ref: panelRef,
            open: open.value,
            title: '测试记录',
            dialogWidth: initial.dialogWidth,
            draft,
            showOk: !!initial.onOk,
            onOk: initial.onOk,
            changeLabels: initial.changeLabels,
            extraChangeLabels: initial.extraChangeLabels,
            saveChanges: initial.saveChanges,
            'onUpdate:open': (val: boolean) => {
              open.value = val;
            },
            onClose: closed,
          },
          { default: () => h('div', { class: 'form-content' }, '表单正文') }
        );
    },
  });

  const app = panelRenderer.createApp(Wrapper);
  app.provide(ssrContextKey, { modules: new Set() });
  app.component(
    'a-button',
    defineComponent({
      inheritAttrs: false,
      setup: (_props, { slots, attrs }) => () => h('button', attrs, slots.default?.()),
    })
  );
  app.component(
    'a-space',
    defineComponent({
      inheritAttrs: false,
      setup: (_props, { slots, attrs }) => () => h('div', attrs, slots.default?.()),
    })
  );
  app.mount(host);
  cleanups.push(() => app.unmount());

  return { body, open, draft, panelRef, closed, listeners };
}

async function mountSearch(autocomplete = true) {
  const form = mountRecordPanel({ draft: { unit: '米' } });
  await nextTick();
  const panel = flatten(form.body).find((el) => classList(el).includes('record-panel'))!;
  panel.contains = () => true;
  const [capture, bubble] = [...form.listeners.get('keydown')!];
  const dropdown = { getClientRects: () => [{}] };
  class SearchInput {
    type = 'search';
    value = '米';
    readOnly = false;
    disabled = false;
    expanded = autocomplete;
    getAttribute(name: string) {
      if (name === 'aria-expanded') return String(this.expanded);
      return name === 'aria-controls' && autocomplete ? 'unit_list' : null;
    }
    closest(selector: string) {
      return autocomplete && selector === '.ant-select-auto-complete'
        ? { classList: { contains: (name: string) => name === 'ant-select-open' && this.expanded } }
        : null;
    }
  }
  vi.stubGlobal('HTMLInputElement', SearchInput);
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
  const input = new SearchInput();
  const overlays: object[] = [];
  Object.assign(document, {
    getElementById: (id: string) => id === 'unit_list' ? { closest: () => dropdown } : null,
    querySelectorAll: () => overlays,
  });
  async function press(options: Partial<KeyboardEvent> = {}) {
    const event = {
      target: input, key: 'Escape', keyCode: 27, isComposing: false, repeat: false, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...options,
    };
    capture(event);
    // Ant OptionList 先收起再阻止冒泡。原生 search 的默认清空排在整个 keydown 事件之后。
    if (event.key === 'Escape' && input.expanded && !event.isComposing && event.keyCode === 27) input.expanded = false;
    else bubble(event);
    if (!event.defaultPrevented && !event.isComposing && event.keyCode === 27 && event.key === 'Escape' && input.value && !input.readOnly) {
      input.value = '';
      if (autocomplete) {
        form.draft.unit = '';
        input.expanded = true;
      }
    }
    await nextTick();
    return event;
  }
  return { ...form, panel, input, overlays, dropdown, press };
}

describe('RecordPanel 的 Escape 按键顺序', () => {
  it('先收起自动补全，保留单位和干净基线，再按一次直接关闭，不受本下拉退场动画影响', async () => {
    const form = await mountSearch();
    expect((await form.press()).defaultPrevented).toBe(true);
    expect(form.input.expanded).toBe(false);
    expect(form.input.value).toBe('米');
    expect(form.draft.unit).toBe('米');
    expect(form.panelRef.value?.dirty).toBe(false);
    expect(form.open.value).toBe(true);
    form.overlays.push(form.dropdown);
    expect((await form.press()).defaultPrevented).toBe(true);
    expect(form.input.value).toBe('米');
    expect(form.closed).toHaveBeenCalledOnce();
    expect(form.open.value).toBe(false);
  });

  it('独立搜索框有文字时由浏览器清空，空搜索框才关闭弹窗', async () => {
    const form = await mountSearch(false);
    expect((await form.press()).defaultPrevented).toBe(false);
    expect(form.input.value).toBe('');
    expect(form.open.value).toBe(true);
    await form.press();
    expect(form.closed).toHaveBeenCalledOnce();
  });

  it('组合输入、输入法兼容键和其他按键不干预，长按不会连关两层或清空', async () => {
    const form = await mountSearch();
    expect((await form.press({ isComposing: true })).defaultPrevented).toBe(false);
    expect((await form.press({ keyCode: 229 })).defaultPrevented).toBe(false);
    expect((await form.press({ key: 'Tab', keyCode: 9 })).defaultPrevented).toBe(false);
    expect(form.input.expanded).toBe(true);
    await form.press();
    expect((await form.press({ repeat: true })).defaultPrevented).toBe(true);
    expect(form.input.value).toBe('米');
    expect(form.open.value).toBe(true);
    await form.press();
    expect(form.closed).toHaveBeenCalledOnce();
  });

  it('收起的自动补全不会越过其他浮层或内部已处理的 Escape', async () => {
    const form = await mountSearch();
    form.input.expanded = false;
    form.overlays.push(form.dropdown, { getClientRects: () => [{}] });
    await form.press();
    expect(form.open.value).toBe(true);
    form.overlays.length = 0;
    await form.press({ defaultPrevented: true });
    expect(form.closed).not.toHaveBeenCalled();
    expect(form.input.value).toBe('米');
    await form.press();
    expect(form.closed).toHaveBeenCalledOnce();
  });

  it('不对顶层面板外的搜索输入调用 preventDefault', async () => {
    const form = await mountSearch();
    form.panel.contains = () => false;
    expect((await form.press()).defaultPrevented).toBe(false);
    expect(form.closed).not.toHaveBeenCalled();
  });
});

describe('停靠列表与详情共用工作区', () => {
  it('扣除侧栏后给列表和滚动条预留位置，宽屏仍保留默认六成宽度', () => {
    expect(canDock(919)).toBe(false);
    expect(canDock(920)).toBe(true);
    expect(panelWidth(1024, undefined, 824)).toBe(1024);
    expect(panelWidth(1120, undefined, 920)).toBe(540);
    expect(panelWidth(1366, undefined, 1166)).toBe(786);
    expect(panelWidth(1920, undefined, 1720)).toBe(1152);
    expect(resizeIntent(1166, 786)).toBe('resize');
    expect(resizeIntent(1166, 787)).toBe('full');
    expect(resizeIntent(1166, 539)).toBe('close');
  });

  it('侧栏调宽后自动全屏，再缩回时保留手调宽度、草稿与手动全屏选择', async () => {
    let measure!: () => void;
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { measure = callback; }
      observe() {}
      disconnect = disconnect;
    });
    const layout = { clientWidth: 1160 };
    const { body, draft, panelRef, open } = mountRecordPanel({ draft: { name: '原名' }, layout });
    await nextTick();
    const panel = flatten(body).find((el) => classList(el).includes('record-panel'))!;
    const splitter = () => flatten(panel).find((el) => classList(el).includes('record-splitter'));
    const key = async (key: string) => {
      splitter()!.props.onKeydown({ key, preventDefault: vi.fn() });
      await nextTick();
    };
    const measureAt = async (width: number) => {
      layout.clientWidth = width;
      measure();
      await nextTick();
    };
    await key('ArrowRight');
    expect(panel.style.width).toBe('688px');
    draft.name = '未保存';
    panel.focus.mockClear();
    Object.assign(document, { activeElement: document.body });
    await measureAt(919);
    expect(panel.style.width).toBe('1200px');
    expect(panel.props['aria-modal']).toBe(true);
    expect(panel.focus).toHaveBeenCalledOnce();
    expect(splitter()).toBeUndefined();
    await measureAt(920);
    expect(panel.style.width).toBe('540px');
    expect(panel.props['aria-modal']).toBe(false);
    await measureAt(1160);
    expect(panel.style.width).toBe('688px');
    await key('Enter');
    await measureAt(824);
    await measureAt(1160);
    expect(panel.style.width).toBe('1200px');
    await key('Enter');
    expect(panel.style.width).toBe('688px');
    expect(panelRef.value?.dirty).toBe(true);
    expect(draft.name).toBe('未保存');
    open.value = false;
    await nextTick();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('不把居中弹窗按停靠面板强制全屏', async () => {
    const { body } = mountRecordPanel({ draft: {}, layout: { clientWidth: 824 }, dialogWidth: 780 });
    await nextTick();
    const panel = flatten(body).find((el) => classList(el).includes('record-panel'))!;
    expect(classList(panel)).toContain('centered');
    expect(panel.style.width).toBe('min(780px, 96vw)');
  });
});

describe('未保存变更', () => {
  it('窄屏切换时保留草稿和可换行底栏，取消与确定不随正文滚动', async () => {
    const onOk = vi.fn();
    const { body, draft, listeners, panelRef } = mountRecordPanel({ draft: { name: '旧名称' }, onOk });
    await nextTick();
    draft.name = '已修改';
    Object.assign(window, { innerWidth: 390 });
    listeners.get('resize')!.forEach((handle) => handle());
    await nextTick();

    const panel = flatten(body).find((item) => classList(item).includes('record-panel'))!;
    expect(panel.style.width).toBe('390px');
    expect(panelRef.value?.dirty).toBe(true);
    const footer = panel.children.find((item) => item.type === 'footer')!;
    const actions = flatten(footer).find((item) => item.props.wrap !== undefined)!;
    const buttons = flatten(actions).filter((item) => item.type === 'button');
    expect(buttons.map(textContent)).toEqual(['取消', '确定']);
    buttons[1].props.onClick();
    expect(onOk).toHaveBeenCalledOnce();
    expect(draft.name).toBe('已修改');
  });

  it('捕获增加、删除、零值、布尔和嵌套变化，还原后取消标记', () => {
    const draft = { price: '0.00', enabled: false, notes: '原值', rows: [{ name: '绿' }] };
    const previous = snapshot(draft);
    draft.rows[0].name = '蓝';
    expect(changedKeys(previous, draft)).toEqual(['rows']);
    draft.rows[0].name = '绿';
    expect(changedKeys(previous, draft)).toEqual([]);
    expect(changedKeys(previous, { price: null, enabled: true, rows: draft.rows, extra: 0 })).toEqual(['price', 'enabled', 'notes', 'extra']);
  });

  it('清空回到初始状态不算修改，保留原来有值的清空、零、否和清空集合', () => {
    const previous = snapshot({ theme: null, rows: [{ code: 'A', name: '' }], unit: '原值' });
    expect(changedKeys(previous, { theme: '', rows: [{ code: 'A' }], unit: '原值', other: null })).toEqual([]);
    expect(changedKeys(previous, { rows: [{ code: 'A', name: null }], unit: '', qty: 0, flag: false, links: [] })).toEqual([
      'unit', 'qty', 'flag', 'links',
    ]);
  });
  it.each([
    ['stay', -1],
    ['discard', 0],
    ['save', 1],
  ] as const)('离开确认 %s', async (choice, index) => {
    modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
    const response = confirmChanges(['款名*'], true, '保存', '返回');
    const args = modal.confirm.mock.lastCall![0];
    expect(args.maskClosable).toBe(false);
    expect(args.closable).toBe(true);
    expect(args.title).toBe('是否保存修改后返回列表？');
    expect(args.footer.children).toHaveLength(2);
    expect(args.content.children[1].children[0].children).toBe('款名');
    if (index === -1) args.afterClose();
    else args.footer.children[index].props.onClick();
    expect(await response).toBe(choice);
  });

  it.each([
    [true, 0, 'discard'],
    [true, 1, 'save'],
    [false, 0, 'stay'],
  ] as const)('确认框退场期间保留首次选择 %s / %i', async (canSave, first, expected) => {
    const destroy = vi.fn();
    modal.confirm.mockReturnValueOnce({ destroy });
    const response = confirmChanges(['款名'], canSave, '保存', '返回');
    const { footer, afterClose } = modal.confirm.mock.lastCall![0];
    footer.children[first].props.onClick();
    footer.children[1 - first].props.onClick();
    afterClose();
    expect(await response).toBe(expected);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('无写权时不提供保存，关闭提示框默认继续留在原记录', async () => {
    const response = confirmChanges(['数量'], false);
    const args = modal.confirm.mock.lastCall![0];
    expect(args.footer.children).toHaveLength(2);
    args.afterClose();
    expect(await response).toBe('stay');
  });

  it('markChanges 提取字段名与明细单元格名，且不向 DOM 写入 data-record-modified 属性', () => {
    const nameField = createFieldElement({ labelFor: 'form_item_name', labelText: '款名：*' });
    const colorGroup = createFieldElement({ changeField: 'colors', cells: ['颜色', '色号', '颜色'] });
    const sizeGroup = createFieldElement({ changeField: 'sizes', cells: ['尺码', '排序', '状态', '备注'] });
    const untouchedField = createFieldElement({ labelFor: 'form_item_code', labelText: '款号' });
    const root = {
      querySelectorAll: vi.fn(() => [nameField, colorGroup, sizeGroup, untouchedField]),
    } as unknown as HTMLElement;

    const result = markChanges(root, ['name', 'colors', 'sizes', 'extra'], { colors: '款色', sizes: '款码' });
    expect(result).toEqual([
      { key: 'name', name: '款名' },
      { key: 'colors', name: '款色 · 颜色、色号' },
      { key: 'sizes', name: '款码' },
      { key: 'extra', name: '其他资料' },
    ]);

    for (const field of [nameField, colorGroup, sizeGroup, untouchedField]) {
      expect(field.toggleAttribute).not.toHaveBeenCalled();
      expect(field.hasAttribute('data-record-modified')).toBe(false);
    }

    expect(markChanges(root, [], { colors: '款色' })).toEqual([]);
  });

  it('RecordPanel 编辑时不渲染顶部 .record-dirty 条且不扫描 DOM，关闭时仍弹出变更确认弹窗', async () => {
    const saveChanges = vi.fn();
    const { body, open, draft, panelRef, closed } = mountRecordPanel({
      draft: { name: '经典款', remark: '初版' },
      changeLabels: { name: '款名', remark: '备注' },
      saveChanges,
    });
    await nextTick();

    const section = flatten(body).find((item) => item.type === 'section');
    expect(section).toBeDefined();
    section!.querySelectorAll.mockClear();

    // 修改草稿：记录脏状态，但不渲染顶部未保存条，也不在编辑期无谓扫描 DOM
    draft.name = '新款';
    await nextTick();

    expect(panelRef.value?.dirty).toBe(true);
    const nodes = flatten(body);
    expect(nodes.some((item) => classList(item).includes('record-dirty'))).toBe(false);
    expect(textContent(body)).not.toContain('未保存');
    expect(section!.querySelectorAll).not.toHaveBeenCalled();

    // 关闭时仅在 requestClose 中收集变更名称并弹出确认框
    modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
    const stayPromise = panelRef.value!.requestClose();
    await nextTick();
    expect(section!.querySelectorAll).toHaveBeenCalledTimes(1);
    const args = modal.confirm.mock.lastCall![0];
    const strongLabels = args.content.children[1].children.map((vnode: { children: string }) => vnode.children);
    expect(strongLabels).toEqual(['款名']);
    args.afterClose(); // 关闭提示，继续编辑
    expect(await stayPromise).toBe(false);
    expect(open.value).toBe(true);

    // 选择放弃修改后关闭窗口
    modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
    const discardPromise = panelRef.value!.requestClose();
    await nextTick();
    modal.confirm.mock.lastCall![0].footer.children[0].props.onClick(); // 放弃修改
    expect(await discardPromise).toBe(true);
    expect(open.value).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
    expect(saveChanges).not.toHaveBeenCalled();
  });

  it('离开时合并主表与独立扩展字段名称，去重且不显示草稿值', async () => {
    const form = mountRecordPanel({
      draft: { name: '旧名称' },
      changeLabels: { name: '款名' },
      extraChangeLabels: ['款名', '适用季节'],
    });
    await nextTick();
    form.draft.name = '新名称';
    await nextTick();
    const leaving = form.panelRef.value!.requestClose();
    const dialog = modal.confirm.mock.lastCall![0];
    expect(dialog.content.children[1].children.map((node: { children: string }) => node.children)).toEqual(['款名', '适用季节']);
    dialog.afterClose();
    expect(await leaving).toBe(false);
  });

  it('普通保存确认回填后留在原窗，明确选择保存并关闭才触发一次关闭', async () => {
    const saveChanges = vi.fn(async () => {
      await nextTick();
      form.panelRef.value!.resetChanges();
    });
    const form = mountRecordPanel({ draft: { name: '原值' }, saveChanges });
    await nextTick();
    form.draft.name = '第一次';
    await saveChanges();
    expect(form.open.value).toBe(true);
    expect(form.panelRef.value!.dirty).toBe(false);
    form.draft.name = '第二次';
    await nextTick();
    modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
    const leaving = form.panelRef.value!.requestClose();
    await nextTick();
    modal.confirm.mock.lastCall![0].footer.children[1].props.onClick();
    expect(await leaving).toBe(true);
    expect(saveChanges).toHaveBeenCalledTimes(2);
    expect(form.open.value).toBe(false);
    expect(form.closed).toHaveBeenCalledOnce();
  });

  it('保存并关闭遇到未通过校验或回读异常仍保留现场', async () => {
    const saveChanges = vi.fn(async () => undefined as boolean | undefined);
    const form = mountRecordPanel({ draft: { name: '原值' }, saveChanges });
    await nextTick();
    form.draft.name = '待确认';
    for (const failedRead of [false, true]) {
      modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
      if (failedRead) {
        saveChanges.mockImplementationOnce(async () => {
          form.panelRef.value!.resetChanges();
          return false;
        });
      }
      const leaving = form.panelRef.value!.requestClose();
      await nextTick();
      modal.confirm.mock.lastCall![0].footer.children[1].props.onClick();
      expect(await leaving).toBe(false);
      expect(form.open.value).toBe(true);
      expect(form.closed).not.toHaveBeenCalled();
    }
  });

  it('RecordPanel 草稿还原后自动清除脏状态，关闭时直接退出不弹窗', async () => {
    const { open, draft, panelRef, closed } = mountRecordPanel({
      draft: { name: '经典款' },
      changeLabels: { name: '款名' },
    });
    await nextTick();

    draft.name = '临时改动';
    await nextTick();
    expect(panelRef.value?.dirty).toBe(true);

    draft.name = '经典款';
    await nextTick();
    expect(panelRef.value?.dirty).toBe(false);

    expect(await panelRef.value!.requestClose()).toBe(true);
    expect(modal.confirm).not.toHaveBeenCalled();
    expect(open.value).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
  });
});
