import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { expect, it, vi } from 'vitest';
import QuickFilter from '/@/components/business/design/quick-filter.vue';
import { container } from '/@/test-utils/renderer';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ permissionsReady: false }) }));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('/@/components/business/design/page-design', async (load) => {
  const designApi = await load<typeof import('/@/components/business/design/page-design')>();
  return {
    ...designApi,
    provideDesign(...args: Parameters<typeof designApi.provideDesign>) {
      const design = designApi.provideDesign(...args);
      design.fields.value = [{
        field: { code: 'ext_amount', name: '抽检量', anchor: 'record', kind: 'NUMBER', active: true, searchable: true, inList: true },
        options: [], create: false, edit: false,
      }];
      design.filters.value = { ext_amount: ['0'], ext_hidden: ['1'] };
      return design;
    },
  };
});
vi.mock('/@/components/business/design/filter-settings.vue', () => {
  return {
    default: {
      props: ['base'],
      emits: ['apply'],
      setup(props: { base?: Record<string, string> }, { emit }: { emit: (event: string, base: Record<string, string>) => void }) {
        emit('apply', { ...props.base, status: 'APPROVED' });
        return () => null;
      },
    },
  };
});

it('检验单同时应用单据和动态默认条件，其他页面继续只返回动态条件', async () => {
  const onApply = vi.fn(), onApplyDefaults = vi.fn();
  const render = (base?: Record<string, string>) => {
    const app = createSSRApp(() => h(QuickFilter, { module: 'supplyFabricQuality', base, onApply, onApplyDefaults }));
    app.component('a-popover', container('popover'));
    app.component('a-button', container('button'));
    return renderToString(app);
  };
  await render({ keyword: 'JY' });
  expect(onApply).not.toHaveBeenCalled();
  expect(onApplyDefaults).toHaveBeenCalledExactlyOnceWith({ keyword: 'JY', status: 'APPROVED' }, '{"ext_amount":["0"]}');
  await render();
  expect(onApply).toHaveBeenCalledExactlyOnceWith('{"ext_amount":["0"]}');
  expect(onApplyDefaults).toHaveBeenCalledTimes(1);
});
