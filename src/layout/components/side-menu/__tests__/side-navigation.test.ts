import { defineComponent, h, nextTick, reactive } from 'vue';
import { expect, it, vi } from 'vitest';
import { node, renderer } from '/@/test-utils/renderer';
import { useSideNavigation } from '../../use-side-navigation';

const route = reactive({ name: 'home' });
vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('/@/store/modules/system/app-config', () => ({ useAppConfigStore: () => ({ sideMenuWidth: 420 }) }));

it('宽侧栏切到窄屏后自动收起，临时展开仍保留分组导航空间，跳转后恢复收起状态', async () => {
  const viewport = { innerWidth: 1440, innerHeight: 900, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', viewport);
  let state!: ReturnType<typeof useSideNavigation>;
  const app = renderer.createApp(defineComponent({
    setup() {
      state = useSideNavigation();
      return () => h('div');
    },
  }));
  try {
    app.mount(node('main'));
    const resize = viewport.addEventListener.mock.calls[0][1];
    expect(state.sideMenuWidth.value).toBe(420);
    expect(state.collapsed.value).toBe(false);
    viewport.innerWidth = 390;
    resize();
    expect(state.collapsed.value).toBe(true);
    state.collapsed.value = false;
    expect(viewport.innerWidth - state.sideMenuWidth.value).toBeGreaterThanOrEqual(160);
    route.name = 'payment';
    await nextTick();
    expect(state.collapsed.value).toBe(true);
    viewport.innerWidth = 1366;
    resize();
    expect(state.collapsed.value).toBe(false);
    expect(state.sideMenuWidth.value).toBe(420);
    app.unmount();
    expect(viewport.removeEventListener).toHaveBeenCalledWith('resize', resize);
  } finally {
    vi.unstubAllGlobals();
  }
});
