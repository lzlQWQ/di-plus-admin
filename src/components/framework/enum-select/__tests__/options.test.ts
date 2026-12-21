/** 枚举及远程编码选项。 @author lzl */
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import EnumSelect from '../index.vue';
import enumPlugin from '/@/plugins/enum-plugin';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));
describe('枚举选择外部选项', () => {
  it('不传选项保留枚举、过滤禁用和变更事件', async () => {
    const root = node('root');
    const changes: unknown[] = [];
    const app = renderer.createApp(EnumSelect, {
      enumName: 'TEST',
      value: 1,
      hiddenOption: [3],
      disabledOption: [2],
      onChange: (value: unknown) => changes.push(value),
    });
    app.use(enumPlugin, {
      TEST: { COMPANY: { value: 1, desc: '公司库' }, OPERATION: { value: 2, desc: '运营库' }, MANUFACTURER: { value: 3, desc: '厂家库' } },
    });
    app.component('a-select', container('select'));
    app.component('a-select-option', container('option'));
    app.mount(root);
    cleanup.push(() => app.unmount());
    await settle();
    expect(content(root)).toContain('公司库');
    expect(content(root)).not.toContain('厂家库');
    expect(all(root).find((x) => x.type === 'option' && x.props.value === 2)!.props.disabled).toBe(true);
    all(root)
      .find((x) => x.type === 'select')!
      .props.onChange(1);
    expect(changes).toEqual([1]);
  });
  it('异步外部选项无需 enumName，响应选项更新', async () => {
    const options = ref<{ value: string; desc: string }[]>([]);
    const root = node('root');
    const app = renderer.createApp(defineComponent({ setup: () => () => h(EnumSelect, { options: options.value }) }));
    app.component('a-select', container('select'));
    app.component('a-select-option', container('option'));
    app.mount(root);
    cleanup.push(() => app.unmount());
    await settle();
    options.value = [{ value: 'SF', desc: '顺丰' }];
    await settle();
    expect(content(root)).toContain('顺丰');
    expect(all(root).find((x) => x.type === 'option')!.props.value).toBe('SF');
    options.value = [{ value: 'ZTO', desc: '中通' }];
    await settle();
    expect(content(root)).not.toContain('顺丰');
    expect(content(root)).toContain('中通');
  });
});
