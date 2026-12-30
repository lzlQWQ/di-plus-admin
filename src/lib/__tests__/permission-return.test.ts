import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPermissionReturn } from '../permission-return';

// 只校验生命周期和失败路径。遮蔽范围、切换页签和键盘焦点由浏览器验收。
function setup(show: 'modal' | 'missing' | 'inactive') {
  class ElementStub extends EventTarget {
    attrs = new Map<string, string>();
    isConnected = true;
    textContent = '';
    append = vi.fn();
    remove = vi.fn();
    focus = vi.fn();
    setAttribute = (key: string, value: string) => this.attrs.set(key, value);
    hasAttribute = (key: string) => this.attrs.has(key);
    removeAttribute = (key: string) => this.attrs.delete(key);
  }
  const doc = new ElementStub();
  const input = new ElementStub();
  const body = new ElementStub();
  const status = new ElementStub();
  const dialog = Object.assign(new ElementStub(), {
    showModal: show === 'missing' ? undefined : vi.fn(() => {
      if (show === 'inactive') throw new Error('inactive document');
    }),
    close: show === 'missing' ? undefined : vi.fn(),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLElement', ElementStub);
  vi.stubGlobal('document', {
    body, documentElement: doc, activeElement: input, hidden: false,
    createElement: (tag: string) => tag === 'dialog' ? dialog : status,
  });
  return { doc, input, body, dialog, status, veil: createPermissionReturn() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('返回页面期间的权限遮蔽', () => {
  it('只打开一次，键盘关闭失效，解除后移除监听', () => {
    const { doc, body, dialog, status, veil } = setup('modal');
    const escape = () => window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
    veil.cover();
    veil.cover();
    expect(body.append).toHaveBeenCalledOnce();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
    expect(escape()).toBe(false);
    expect(status.textContent).toContain('正在核对');
    veil.update('retry');
    expect(status.textContent).toContain('自动重试');
    veil.update('changed');
    expect(status.textContent).toContain('登录状态已变化');
    veil.release();
    veil.release();
    expect(dialog.close).toHaveBeenCalledOnce();
    expect(dialog.remove).toHaveBeenCalledOnce();
    expect(doc.attrs.size).toBe(0);
    expect(escape()).toBe(true);
  });

  it.each(['missing', 'inactive'] as const)('%s 仍可隔离和解除，焦点只回到存在的旧元素', (mode) => {
    const { doc, dialog, input, veil } = setup(mode);
    veil.cover();
    expect(doc.hasAttribute('data-di-return-fallback')).toBe(true);
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.focus).toHaveBeenCalledOnce();
    veil.release();
    expect(input.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(doc.attrs.size).toBe(0);
    veil.cover();
    input.isConnected = false;
    veil.release();
    expect(input.focus).toHaveBeenCalledOnce();
    expect(dialog.remove).toHaveBeenCalledTimes(2);
  });
});
