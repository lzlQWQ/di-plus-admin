import { expect, it, vi } from 'vitest';
import { searchMenuEntries, useMenuEntries } from '../use-menu-entries';
const user = vi.hoisted(() => ({
  permissionsReady: false,
  getMenuRouterList: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
  getMenuTree: [
    {
      id: '1',
      menuName: '物料管理',
      visibleFlag: true,
      children: [
        { id: 'a', menuName: '面料档案', visibleFlag: true, path: '/fabric' },
        { id: 'b', menuName: '辅料档案', visibleFlag: false, path: '/accessory' },
        { id: 'c', disabledFlag: true, visibleFlag: true, path: '/disabled' },
        { id: 'd', deletedFlag: true, visibleFlag: true, path: '/deleted' },
        { id: 'x', visibleFlag: true, path: '/business/stock/finished/list' },
      ],
    },
    { id: '2', visibleFlag: false, children: [{ id: 'e', visibleFlag: true, path: '/business/stock/month/list' }] },
  ],
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
it('首页和搜索均等待权限就绪，只列出可见、可路由且祖先可见的菜单', () => {
  expect(useMenuEntries().value).toEqual([]);
  user.permissionsReady = true;
  expect(useMenuEntries().value).toEqual([
    { value: 'a', title: '物料管理 / 面料档案', label: '面料档案', path: '/fabric', group: '物料管理', groupId: '1' },
  ]);
  expect(searchMenuEntries(useMenuEntries().value, '成品库存查询')).toEqual([]);
  expect(searchMenuEntries(useMenuEntries().value, '成品库存月结')).toEqual([]);
});

const inventory = [
  ['成品库存查询', '成品库存台账', '/business/stock/finished/list'],
  ['成品库存月结', '成品月结报表', '/business/stock/month/list'],
  ['成品入库单', '自制成品入库单', '/business/stock/selfin/list'],
  ['成品出库单', '成品销售出库单', '/business/stock/sale/list'],
  ['次品退厂单', '成品次品退厂单', '/business/stock/factoryreject/list'],
  ['成品调拨单', '库存调拨单', '/business/stock/transfer/list'],
  ['成品盘点单', '库存盘点单', '/business/stock/count/list'],
  ['物料库存查询', '库存台账', '/business/supply/inventory/list'],
  ['物料进销存报表', '收发存报表', '/business/stock/report/list'],
];
const entries = inventory.map(([, label, path]) => ({ label, path, title: '库存管理 / ' + label }));

it.each(inventory)('旧称 %s 只命中一次，保留真实菜单 %s 和路径', (keyword, label, path) => {
  expect(searchMenuEntries(entries, keyword)).toEqual([{ label, path, title: '库存管理 / ' + label }]);
});

it('可组合现目录与旧称搜索，仍按当前名称优先且同优先级保持原序', () => {
  expect(searchMenuEntries(entries, ' 库存管理  成品调拨 ')).toEqual([entries[5]]);
  const original = [...entries];
  expect(searchMenuEntries(entries, '库存')).toEqual([entries[0], entries[5], entries[6], entries[7], entries[1], entries[2], entries[3], entries[4], entries[8]]);
  expect(searchMenuEntries(entries, '')).toEqual(original);
});
