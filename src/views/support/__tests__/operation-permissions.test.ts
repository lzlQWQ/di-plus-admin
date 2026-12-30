import { readFileSync } from 'node:fs';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

const views = new URL('../../', import.meta.url);

// 运行页面当前函数，避免用测试副本代替真实的请求前权限判断。
function operation(file: string, name: string, dependencies: Record<string, unknown>) {
  const descriptor = parse(readFileSync(new URL(file, views), 'utf8')).descriptor;
  const source = ts.createSourceFile(file, descriptor.scriptSetup!.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let target: ts.FunctionDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) target = node;
    ts.forEachChild(node, visit);
  };
  visit(source);
  expect(target, `${file} 中的 ${name}`).toBeDefined();
  const code = ts.transpileModule(`${target!.getText(source)}\nreturn ${name};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  return new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
}

describe('页面请求按当前操作权限执行', () => {
  it.each([
    ['system/position/list.vue', 'queryData', 'system:position:query', 'positionApi', 'queryPage', { list: [], total: 0 }],
    ['support/change-log/list.vue', 'queryData', 'support:changeLog:query', 'changeLogApi', 'queryPage', { list: [], total: 0 }],
    ['support/config/list.vue', 'ajaxQuery', 'support:config:query', 'configApi', 'queryList', { list: [], total: 0 }],
    ['support/cache/list.vue', 'ajaxQuery', 'support:cache:keys', 'cacheApi', 'queryNames', []],
    ['support/feedback/list.vue', 'queryList', 'support:feedback:query', 'feedbackApi', 'queryPage', { list: [], total: 0 }],
    ['support/message/list.vue', 'queryData', 'system:message:query', 'messageApi', 'queryAdminPage', { list: [], total: 0 }],
    ['support/file/list.vue', 'queryData', 'support:file:query', 'fileApi', 'queryPage', { list: [], total: 0 }],
  ] as const)('%s 自动加载和刷新都先检查 %s 的权限', async (file, name, permission, api, method, data) => {
    const permissions = new Set<string>();
    const request = vi.fn().mockResolvedValue({ data });
    const loading = { value: false };
    const query = operation(file, name, {
      useUserStore: () => ({ hasPermission: (value: string) => permissions.has(value) }),
      captureSession: () => ({}),
      isCurrentSession: () => true,
      list: { clear: vi.fn() },
      [api]: { [method]: request },
      tableLoading: loading,
      requestSeq: 0,
      tableData: { value: [] },
      total: { value: 0 },
      queryForm: { pageNum: 2, keyword: '测试查询' },
      errorReporter: { captureError: vi.fn() },
    });
    await query();
    expect(request).not.toHaveBeenCalled();
    expect(loading.value).toBe(false);
    permissions.add(permission);
    await query();
    expect(request).toHaveBeenCalledTimes(1);
    expect(loading.value).toBe(false);
  });

  it.each([
    [undefined, 'support:changeLog:add', 'add'],
    ['123', 'support:changeLog:update', 'update'],
  ] as const)('更新日志保存按当前记录选择新增或修改权限：%s', async (id, permission, method) => {
    const permissions = new Set<string>();
    const add = vi.fn();
    const update = vi.fn();
    const form = { id, content: '测试内容' };
    const save = operation('support/change-log/form.vue', 'save', {
      useUserStore: () => ({ hasPermission: (value: string) => permissions.has(value) }),
      form,
      changeLogApi: { add, update },
      Loading: { show: vi.fn(), hide: vi.fn() },
      message: { success: vi.fn() },
      emits: vi.fn(),
      onClose: vi.fn(),
      errorReporter: { captureError: vi.fn() },
    });
    permissions.add(method === 'add' ? 'support:changeLog:update' : 'support:changeLog:add');
    await save();
    expect(add).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    permissions.add(permission);
    await save();
    expect(method === 'add' ? add : update).toHaveBeenCalledWith(form);
  });

  it.each([
    [undefined, 'system:position:add', 'add'],
    ['123', 'system:position:update', 'update'],
  ] as const)('职务保存按新建或编辑检查权限：%s', async (id, permission, method) => {
    const permissions = new Set<string>();
    const add = vi.fn();
    const update = vi.fn();
    const form = { id, positionName: '测试职务', sort: 0 };
    const save = operation('system/position/form.vue', 'save', {
      useUserStore: () => ({ hasPermission: (value: string) => permissions.has(value) }),
      form,
      positionApi: { add, update },
      Loading: { show: vi.fn(), hide: vi.fn() },
      message: { success: vi.fn() },
      emits: vi.fn(),
      onClose: vi.fn(),
      errorReporter: { captureError: vi.fn() },
    });
    await save();
    expect(add).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    permissions.add(permission);
    await save();
    expect(method === 'add' ? add : update).toHaveBeenCalledWith(form);
  });

  it('只允许查看消息时仍可打开内容，标记已读单独检查更新权限', async () => {
    const permissions = new Set(['support:message:query']);
    const markRead = vi.fn();
    const refresh = vi.fn();
    const emit = vi.fn();
    const read = operation('system/account/components/message/components/message-detail.vue', 'read', {
      useUserStore: () => ({ hasPermission: (value: string) => permissions.has(value), queryUnreadMessageCount: refresh }),
      messageApi: { markRead },
      emit,
    });
    const unread = { id: '123', readFlag: false };
    await read(unread);
    expect(markRead).not.toHaveBeenCalled();
    permissions.add('support:message:update');
    await read(unread);
    expect(markRead).toHaveBeenCalledWith('123');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('refresh');
    await read({ ...unread, readFlag: true });
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  it('文件查询权限不会开放上传弹窗', () => {
    const permissions = new Set(['support:file:query']);
    const visible = { value: false };
    const open = operation('support/file/list.vue', 'showUploadModal', {
      useUserStore: () => ({ hasPermission: (value: string) => permissions.has(value) }),
      uploadModalFlag: visible,
    });
    open();
    expect(visible.value).toBe(false);
    permissions.add('support:file:upload');
    open();
    expect(visible.value).toBe(true);
  });
});
