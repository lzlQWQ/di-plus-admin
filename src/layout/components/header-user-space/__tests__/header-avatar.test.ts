import { expect, it, vi } from 'vitest';
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import HeaderAvatar from '../header-avatar.vue';

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('/@/api/system/login-api', () => ({ loginApi: {} }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: {} }));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('/@/router', () => ({ clearDynamicRoutes: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ avatar: '/avatar.png', realName: '' }) }));
vi.mock('../header-reset-password-modal/index.vue', () => ({ default: { render: () => null } }));

it('头像下拉只接受点击触发，使用键盘可激活的账户按钮', async () => {
  const app = createSSRApp(HeaderAvatar);
  let trigger: unknown;
  app.component('a-dropdown', defineComponent({
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      trigger = attrs.trigger;
      return () => h('div', slots.default?.());
    },
  }));
  for (const name of ['a-avatar', 'a-menu', 'a-menu-item']) app.component(name, { render: () => null });
  const html = await renderToString(app);
  expect(trigger).toEqual(['click']);
  expect(html).toContain('<button');
  expect(html).toContain('aria-haspopup="menu"');
  expect(html).toContain('aria-label="账户菜单"');
});
