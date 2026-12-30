import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindModalEscape } from '../modal-escape';

class Input extends EventTarget {
  modal?: EventTarget = new EventTarget();
  open = false;
  expanded = false;
  completion = false;
  classList = {
    contains: (key: string) => (key === 'ant-select-open' && this.open) || (key === 'ant-select-auto-complete' && this.completion),
  };
  getAttribute(key: string) {
    return key === 'aria-expanded' ? String(this.expanded) : null;
  }
  closest(selector: string) {
    return selector === '.ant-modal-content' ? this.modal : selector === '.ant-select' ? this : null;
  }
}

function setup() {
  vi.stubGlobal('Element', Input);
  const input = new Input();
  const unbind = bindModalEscape(input as unknown as Document);
  const key = (values = {}) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }, values);
    const stop = vi.spyOn(event, 'stopPropagation');
    input.dispatchEvent(event);
    // 模拟选项列表先收起，弹窗随后收到同一个原生事件。
    input.open = input.expanded = false;
    input.modal?.dispatchEvent(event);
    return { stop, prevented: event.defaultPrevented };
  };
  return { input, key, unbind };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('弹窗内的下拉框按键', () => {
  it.each(['open', 'expanded'] as const)('捕获 %s 后只保护本次 Esc，下一次 Esc 可关闭弹窗', (flag) => {
    const { input, key, unbind } = setup();
    input[flag] = true;
    const result = key();
    expect(result.stop).toHaveBeenCalledOnce();
    expect(result.prevented).toBe(false);
    expect(key().stop).not.toHaveBeenCalled();
    unbind();
  });
  it('保留自动完成的原始输入，不拦截确认、普通按键或弹窗之外的输入', () => {
    const { input, key, unbind } = setup();
    input.open = input.completion = true;
    expect(key().prevented).toBe(true);
    input.open = true;
    expect(key({ key: 'Enter' }).stop).not.toHaveBeenCalled();
    input.modal = undefined;
    input.open = true;
    expect(key().prevented).toBe(false);
    unbind();
  });
  it('长按和输入法按键不能穿透，卸载时移除监听', () => {
    const { input, key, unbind } = setup();
    expect(key({ repeat: true }).stop).toHaveBeenCalledOnce();
    expect(key({ isComposing: true }).stop).toHaveBeenCalledOnce();
    expect(key({ keyCode: 229 }).stop).toHaveBeenCalledOnce();
    unbind();
    input.open = input.completion = true;
    const last = key();
    expect(last.stop).not.toHaveBeenCalled();
    expect(last.prevented).toBe(false);
  });
});
