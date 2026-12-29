/*
 * 往来单位档案受控操作日志组件单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
vi.mock('/@/components/framework/record-panel/index.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('record-panel'),
}));

import { applyPageSettings, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ArchiveLog from '../components/archive-log.vue';
import DataChangeLog from '/@/components/support/data-change-log/index.vue';
import DataChangeLogTimeline from '/@/components/support/data-change-log/data-change-log-timeline.vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { PartnerArchiveType, PartnerLogVO } from '/@/api/business/partner/archive/archive-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';

const { queryLogsMock, defaultQueryPageMock, grantedPermissions } = vi.hoisted(() => ({
  queryLogsMock: vi.fn(),
  defaultQueryPageMock: vi.fn().mockResolvedValue({ code: 0, ok: true, dataType: 1, data: { list: [], total: 0 } }),
  grantedPermissions: new Set<string>(['partner:factory:logQuery', 'partner:supplier:logQuery']),
}));

vi.mock('/@/api/business/partner/archive/archive-api', () => ({
  partnerArchiveApi: {
    queryLogs: queryLogsMock,
  },
}));

vi.mock('/@/api/support/data-change-log-api', () => ({
  dataChangeLogApi: {
    queryPage: defaultQueryPageMock,
  },
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (code: string) => grantedPermissions.has(code),
  }),
}));

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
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

ensureClientRender(ArchiveLog as Record<string, any>, '../components/archive-log.vue');
ensureClientRender(DataChangeLog as Record<string, any>, '../../../../../components/support/data-change-log/index.vue');
ensureClientRender(DataChangeLogTimeline as Record<string, any>, '../../../../../components/support/data-change-log/data-change-log-timeline.vue');

function buildResponse(list: PartnerLogVO[]): ResponseModel<PageResultModel<PartnerLogVO>> {
  return {
    code: 0,
    ok: true,
    dataType: 1,
    data: {
      list,
      total: list.length,
    },
  };
}

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.config.warnHandler = () => {};
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-form',
    'a-row',
    'a-form-item',
    'a-button-group',
    'a-button',
    'a-card',
    'a-spin',
    'a-modal',
    'a-timeline',
    'a-timeline-item',
    'a-empty',
  ]) {
    app.component(name, container(name));
  }
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let unmount: () => void = () => {};

afterEach(() => {
  unmount();
  unmount = () => {};
  queryLogsMock.mockReset();
  defaultQueryPageMock.mockClear();
  grantedPermissions.clear();
  grantedPermissions.add('partner:factory:logQuery');
  grantedPermissions.add('partner:supplier:logQuery');
  unbindTabSession();
});

describe('往来单位档案受控日志组件', () => {
  it('已打开的变更日志保留仍可用的条数，失效后按新默认值重新查询', async () => {
    const previous = { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
    const factoryId: Id = '1933058779095904256';
    const app = renderer.createApp(ArchiveLog, { archiveType: 'factory', archiveId: factoryId });
    registerAntStubs(app);
    queryLogsMock.mockResolvedValue(buildResponse([]));
    try {
      applyPageSettings({ defaultSize: 20, options: [20, 100] });
      app.mount(node('root'));
      await settle();
      applyPageSettings({ defaultSize: 50, options: [20, 50] });
      await settle();
      expect(queryLogsMock).toHaveBeenCalledTimes(1);
      expect(queryLogsMock).toHaveBeenCalledWith('factory', factoryId, expect.objectContaining({ pageSize: 20 }));
      applyPageSettings({ defaultSize: 50, options: [50] });
      await settle();
      expect(queryLogsMock).toHaveBeenLastCalledWith('factory', factoryId, expect.objectContaining({ pageNum: 1, pageSize: 50 }));
    } finally {
      app.unmount();
      applyPageSettings(previous);
    }
  });

  it('按固定身份与长整型字符串 ID 注入受控日志接口，不触发通用日志 API', async () => {
    const factoryId: Id = '1933058779095904256';
    queryLogsMock.mockResolvedValue(
      buildResponse([
        {
          id: '7001',
          targetDataId: factoryId,
          businessType: 4,
          operation: '修改加工厂档案',
          changeSummary: '修改加工厂档案，变更字段 1 个',
          createTime: '2026-12-23 10:00:00',
          operatorUserName: '李四',
        },
      ])
    );

    const app = renderer.createApp(ArchiveLog, { archiveType: 'factory', archiveId: factoryId });
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    expect(queryLogsMock).toHaveBeenCalledWith('factory', factoryId, expect.objectContaining({ pageNum: 1 }));
    expect(defaultQueryPageMock).not.toHaveBeenCalled();
    expect(all(root).some((el) => el.props.innerHTML === '修改加工厂档案，变更字段 1 个')).toBe(true);
    // 受控日志不含原始差异，不展示“（查看修改）”详情链接
    expect(all(root).filter((el) => el.type === 'a')).toHaveLength(0);
  });

  it('切换档案时丢弃前一档案的迟到响应，避免串档回填', async () => {
    const firstId: Id = '1933058779095904256';
    const secondId: Id = '1933058779095904257';
    const firstRequest = createDeferred<ResponseModel<PageResultModel<PartnerLogVO>>>();
    const secondRequest = createDeferred<ResponseModel<PageResultModel<PartnerLogVO>>>();

    queryLogsMock
      .mockImplementationOnce(() => firstRequest.promise)
      .mockImplementationOnce(() => secondRequest.promise);

    const activeId = ref<Id>(firstId);
    const activeType = ref<PartnerArchiveType>('supplier');
    const Host = defineComponent({
      setup() {
        return () => h(ArchiveLog, { archiveType: activeType.value, archiveId: activeId.value });
      },
    });

    const app = renderer.createApp(Host);
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 切到第二个档案，此时第一个请求尚未返回
    activeId.value = secondId;
    await settle();

    // 第二个档案响应先到达并展示
    secondRequest.resolve(
      buildResponse([
        {
          id: '8002',
          targetDataId: secondId,
          businessType: 5,
          changeSummary: '档案B操作摘要',
          createTime: '2026-12-23 10:05:00',
        },
      ])
    );
    await settle();
    expect(all(root).some((el) => el.props.innerHTML === '档案B操作摘要')).toBe(true);

    // 第一个档案响应迟到返回，必须被丢弃
    firstRequest.resolve(
      buildResponse([
        {
          id: '8001',
          targetDataId: firstId,
          businessType: 5,
          changeSummary: '档案A迟到摘要',
          createTime: '2026-12-23 10:01:00',
        },
      ])
    );
    await settle();

    expect(all(root).some((el) => el.props.innerHTML === '档案B操作摘要')).toBe(true);
    expect(all(root).some((el) => el.props.innerHTML === '档案A迟到摘要')).toBe(false);
  });

  it('登录会话变更后到达的迟到响应必须丢弃，不得回填列表', async () => {
    const deferred = createDeferred<ResponseModel<PageResultModel<PartnerLogVO>>>();
    queryLogsMock.mockImplementationOnce(() => deferred.promise);

    const app = renderer.createApp(ArchiveLog, { archiveType: 'factory', archiveId: '1933058779095904256' });
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 模拟切换账号导致会话代次推进
    advanceSession();

    deferred.resolve(
      buildResponse([
        {
          id: '9001',
          targetDataId: '1933058779095904256',
          businessType: 4,
          changeSummary: '旧会话迟到日志',
        },
      ])
    );
    await settle();

    expect(all(root).some((el) => el.props.innerHTML === '旧会话迟到日志')).toBe(false);
  });

  it('未保存档案或缺少本身份日志权限时不发请求，且通用组件默认沿用原 API', async () => {
    const unsavedApp = renderer.createApp(ArchiveLog, { archiveType: 'supplier', archiveId: null });
    registerAntStubs(unsavedApp);
    unsavedApp.mount(node('root'));
    await settle();
    expect(queryLogsMock).not.toHaveBeenCalled();
    unsavedApp.unmount();

    // 仅授加工厂日志权时打开供应商日志页签不发请求
    grantedPermissions.delete('partner:supplier:logQuery');
    const deniedApp = renderer.createApp(ArchiveLog, { archiveType: 'supplier', archiveId: '1933058779095904257' });
    registerAntStubs(deniedApp);
    const deniedRoot = node('root');
    deniedApp.mount(deniedRoot);
    await settle();
    expect(queryLogsMock).not.toHaveBeenCalled();
    expect(all(deniedRoot).some((el) => el.type === 'a-empty')).toBe(true);
    deniedApp.unmount();

    // 通用 DataChangeLog 组件不传 queryPage 时继续沿用 dataChangeLogApi.queryPage
    const fallbackApp = renderer.createApp(DataChangeLog, { targetDataId: '100', businessType: 3 });
    registerAntStubs(fallbackApp);
    const fallbackRoot = node('root');
    fallbackApp.mount(fallbackRoot);
    unmount = () => fallbackApp.unmount();
    await settle();
    expect(defaultQueryPageMock).toHaveBeenCalledWith(expect.objectContaining({ targetDataId: '100', businessType: 3 }));
    expect(content(fallbackRoot)).toBeDefined();
  });
});
