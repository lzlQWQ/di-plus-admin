import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { baseParse, NodeTypes, type DirectiveNode, type ElementNode, type RootNode, type TemplateChildNode } from '@vue/compiler-dom';
import { parse } from '@vue/compiler-sfc';
import { createPinia, setActivePinia } from 'pinia';
import { privilegeDirective } from '../privilege';
import { useUserStore } from '/@/store/modules/system/user';

vi.mock('/@/utils/local-util', () => ({ localRead: () => '', localSave: vi.fn(), localRemove: vi.fn() }));
vi.mock('/@/api/support/message-api', () => ({ messageApi: { queryUnreadCount: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const projectRoot = new URL('../../../', import.meta.url);
const controllerRoot = new URL('../di-plus-server/di-plus-boot/src/main/java/com/diluxue/diplus/boot/module/support/', projectRoot);
const databaseSqlUrl = new URL('../di-plus-server/sql/mysql/di_plus.sql', projectRoot);
const hasServerFiles = existsSync(databaseSqlUrl) && existsSync(controllerRoot);
const databaseSql = hasServerFiles ? readFileSync(databaseSqlUrl, 'utf8') : '';
const catalogFile = 'src/views/support/help-doc/management/components/help-doc-catalog-tree.vue';
const cases = [
  { label: '新建帮助目录', file: catalogFile, click: 'addTop', permission: 'support:helpDoc:add', controller: 'helpdoc/controller/admin/AdminHelpDocController.java' },
  { label: '添加下级目录', file: catalogFile, click: 'addHelpDocCatalog(', permission: 'support:helpDoc:add', controller: 'helpdoc/controller/admin/AdminHelpDocController.java' },
  { label: '查看帮助目录', file: catalogFile, click: 'showHelpDocCatalog(', permission: 'support:helpDoc:query', controller: 'helpdoc/controller/admin/AdminHelpDocController.java' },
  { label: '删除帮助目录', file: catalogFile, click: 'deleteHelpDocCatalog(', permission: 'support:helpDoc:delete', controller: 'helpdoc/controller/admin/AdminHelpDocController.java' },
  { label: '执行热加载', file: 'src/views/support/reload/list.vue', click: 'doReload(', permission: 'support:reload:update', controller: 'reload/controller/admin/AdminReloadController.java' },
  { label: '查询与重置反馈', file: 'src/views/support/feedback/list.vue', tag: 'a-space', permission: 'support:feedback:query', controller: 'feedback/controller/admin/FeedbackController.java' },
];

function elements(node: RootNode | TemplateChildNode): ElementNode[] {
  const children = node.type === NodeTypes.ROOT || node.type === NodeTypes.ELEMENT ? node.children.flatMap(child => elements(child)) : [];
  return node.type === NodeTypes.ELEMENT ? [node, ...children] : children;
}

function expression(directive?: DirectiveNode): string {
  return directive?.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? directive.exp.content : '';
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('支撑页面真实模板与普通管理员权限', () => {
  it('帮助目录详情与保存分别检查查询和更新权限', () => {
    const form = readFileSync(new URL(catalogFile.replace('catalog-tree', 'catalog-form-modal'), projectRoot), 'utf8');
    expect(form).toContain("user.hasPermission('support:helpDoc:update')");
    expect(form).toContain(':save-changes="writable ? submitOnce : undefined"');
  });

  it.each(cases)('$label：当前权限允许显示，未授权则隐藏', entry => {
    const source = readFileSync(new URL(entry.file, projectRoot), 'utf8');
    const template = parse(source).descriptor.template!.content;
    const target = elements(baseParse(template)).find(node => {
      if (entry.tag) return node.tag === entry.tag;
      const click = node.props.find((prop): prop is DirectiveNode => prop.type === NodeTypes.DIRECTIVE && prop.name === 'on' && prop.arg?.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.content === 'click');
      return expression(click).startsWith(entry.click!);
    });
    expect(target).toBeDefined();
    const binding = target!.props.find((prop): prop is DirectiveNode => prop.type === NodeTypes.DIRECTIVE && prop.name === 'privilege');
    const literal = expression(binding).match(/^'([^']+)'$/)?.[1];
    expect(literal).toBe(entry.permission);
    if (hasServerFiles) {
      const controller = readFileSync(new URL(entry.controller, controllerRoot), 'utf8');
      expect(controller).toContain(`@SaCheckPermission(value = "${entry.permission}", type = "admin")`);
      expect(databaseSql).toContain(`'${entry.permission}'`);
    }

    const store = useUserStore();
    store.administratorFlag = false;
    const removeChild = vi.fn();
    const element = { parentNode: { removeChild } };
    const directiveBinding = { value: literal } as Parameters<typeof privilegeDirective>[1];
    store.pointsList = [{ webPerms: entry.permission } as never];
    privilegeDirective(element, directiveBinding);
    expect(removeChild).not.toHaveBeenCalled();
    store.pointsList = [];
    privilegeDirective(element, directiveBinding);
    expect(removeChild).toHaveBeenCalledTimes(1);
    expect(removeChild).toHaveBeenCalledWith(element);
  });
});
