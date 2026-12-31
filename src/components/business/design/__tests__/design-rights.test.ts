import { describe, expect, it, vi } from 'vitest';
import { canCreateRecord, canReadFieldHistory, designRights, modules, workspaceRights, type Module } from '../modules';
import { listButtonTrigger, rowLabel, webhookPath, webhookPermission } from '../page-design';
import { systemFieldOptions, systemFields } from '../required-fields';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { info: vi.fn(), warning: vi.fn(), success: vi.fn() } }));

describe('公司设计操作', () => {
  const user = (...points: string[]) => ({ permissionsReady: true, hasPermission: (code: string) => points.includes(code) });
  it('撤销最后一项款类查询权时同时隐藏目录、历史与工作簿，原业务授权和字段条件始终有效', () => {
    const base = {
      permissionsReady: true,
      canViewField: () => true,
      hasPermission: (code: string) => !['product:item:queryFormalItem', 'product:item:queryDesignItem'].includes(code),
    };
    for (const resource of ['productItem', 'productBarcode', 'productPrice', 'productItemRoute', 'supplyBom', 'supplySubstitute'] as const) {
      expect(workspaceRights(resource, base)).toEqual({ query: false, update: false, import: false, export: false });
      expect(canReadFieldHistory(resource, base)).toBe(false);
      for (const key of ['queryFormalItem', 'queryDesignItem']) {
        const allowed = { ...base, hasPermission: (code: string) => base.hasPermission(code) || code === 'product:item:' + key };
        expect(workspaceRights(resource, allowed).query).toBe(true);
        expect(workspaceRights(resource, { ...allowed, permissionsReady: false }).query).toBe(false);
        const noBusiness = { ...allowed, hasPermission: (code: string) =>
          code !== modules[resource].permission + ':query' && allowed.hasPermission(code) };
        expect(workspaceRights(resource, noBusiness).query).toBe(false);
      }
    }
    const onlyRoute = { ...user('product:route:query', 'product:item:queryDesignItem'), canViewField: () => true };
    expect(workspaceRights('productItemRoute', onlyRoute).query).toBe(true);
    expect(workspaceRights('customer', base).query).toBe(true);
  });

  it('设置工作周、路线保存和普通新建走各自授权，不借用修改权或只读来源', () => {
    expect(canCreateRecord('workday', user('basic:workday:generate'))).toBe(true);
    expect(canCreateRecord('workday', user('basic:workday:add', 'basic:workday:update'))).toBe(false);
    expect(canCreateRecord('productItemRoute', user(modules.productItemRoute.permission + ':save'))).toBe(true);
    expect(canCreateRecord('orderTask', user('order:task:add'))).toBe(false);
    expect(canCreateRecord('orderTask', user('order:task:add', 'order:task:assign'))).toBe(true);
    expect(canCreateRecord('finishedInspection', user('quality:finished:recheck'))).toBe(true);
    expect(canCreateRecord('finishedInspection', user('quality:finished:approve'))).toBe(false);
    expect(canCreateRecord('mpsOrder', user('mps:order:add'))).toBe(true);
    expect(canCreateRecord('noticeFabric', user('notice:accessory:add'))).toBe(false);
    expect(canCreateRecord('materialPlan', user('order:materialplan:add'))).toBe(false);
  });
  it('业务查询和编辑页面都是前提，发布不能代替操作权', () => {
    const query = 'order:productionorder:query';
    const edit = 'design:productionOrder:edit';
    const publish = 'design:productionOrder:publish';
    expect(designRights('productionOrder', user(edit, publish)).publish).toBe(false);
    expect(designRights('productionOrder', user(query, publish)).edit).toBe(false);
    const rights = designRights('productionOrder', user(query, edit, publish, 'design:productionOrder:layout'));
    expect(rights).toEqual({ edit: true, fields: false, layout: true, buttons: false, required: false, rows: false, remove: false, publish: true });
  });
  it('共享菜单不同资源独立授权，权限刷新期间收起入口', () => {
    const role = user('product:color:query', 'design:productColor:edit', 'design:productColor:fields');
    expect(designRights('productColor', role).fields).toBe(true);
    expect(designRights('productColorCategory', role).fields).toBe(false);
    expect(designRights('productColor', { ...role, permissionsReady: false }).edit).toBe(false);
  });
  it('只读来源页不出现设计入口', () => {
    for (const key of Object.keys(modules) as Module[]) {
      expect(designRights(key, { permissionsReady: true, hasPermission: () => true }).edit).toBe(modules[key].source === key);
    }
  });
  it('排产三档独立登记设计权、明细组标题与受保护字段，且不开放通用主档写入和导入导出', () => {
    expect(modules.apsNode).toEqual({ title: '生产节点', path: '/business/aps/node/list', permission: 'aps:node', source: 'apsNode' });
    expect(modules.apsWorkflow).toEqual({ title: '生产流程', path: '/business/aps/workflow/list', permission: 'aps:workflow', source: 'apsWorkflow' });
    expect(modules.apsPeriod).toEqual({ title: '生产周期', path: '/business/aps/period/list', permission: 'aps:period', source: 'apsPeriod' });

    const nodeDesigner = user('aps:node:query', 'design:apsNode:edit', 'design:apsNode:fields', 'design:apsNode:publish');
    expect(designRights('apsNode', nodeDesigner)).toEqual({
      edit: true, fields: true, layout: false, required: false, buttons: false, rows: false, remove: false, publish: true,
    });
    expect(designRights('apsWorkflow', nodeDesigner).edit).toBe(false);
    expect(designRights('apsPeriod', nodeDesigner).edit).toBe(false);

    const allAccess = { permissionsReady: true, hasPermission: () => true, canViewField: () => true };
    for (const resource of ['apsNode', 'apsWorkflow', 'apsPeriod'] as const) {
      expect(workspaceRights(resource, allAccess)).toEqual({ query: true, update: false, import: false, export: false });
      expect(webhookPermission(resource)).toBe(`design:${resource}:webhook`);
      expect(webhookPath(resource)).toBe(`/admin/pageFields/${resource}/webhook-events`);
      expect(systemFieldOptions(resource, []).every((option) => /[\u4e00-\u9fa5]/.test(option.label))).toBe(true);
    }

    expect(systemFields('apsNode')).toEqual(['name']);
    expect(systemFields('apsWorkflow')).toEqual(['name', 'orderType']);
    expect(systemFields('apsPeriod')).toEqual(['name', 'workflowId']);

    expect(rowLabel('apsWorkflow', 'rows')).toBe('流程节点');
    expect(rowLabel('apsWorkflow', 'calculations')).toBe('推算目标');
    expect(rowLabel('apsWorkflow', 'terms')).toBe('推算参与项');
    expect(rowLabel('apsWorkflow', 'children')).toBe('流程子节点');
    expect(rowLabel('apsPeriod', 'rows')).toBe('周期明细');
    expect(rowLabel('apsPeriod', 'children')).toBe('周期子节点');

    expect(listButtonTrigger('apsPeriod', '启用')).toBe('enable');
    expect(listButtonTrigger('apsPeriod', '禁用')).toBe('disable');
    expect(listButtonTrigger('apsNode', '禁用')).toBeUndefined();
  });
});
