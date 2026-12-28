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
        { id: 'y', menuName: '公司自动化配置', visibleFlag: true, path: '/business/automation/list' },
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
  expect(searchMenuEntries(useMenuEntries().value, '自动化开关')).toEqual([]);
});

it.each(['公司参数', '自动化开关', '自动制单', '基础档案 按子款制单'])('搜索 %s 保留公司自动化配置的授权路径', (keyword) => {
  const entry = { label: '公司自动化配置', title: '档案管理 / 基础档案 / 公司自动化配置', path: '/business/automation/list' };
  expect(searchMenuEntries([entry], keyword)).toEqual([entry]);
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

const reports = [
  { label: '生产排产', title: '生产管理 / 生产排产', path: '/business/supply/schedule/list' },
  { label: '生产订单进度', title: '数据中心 / 订单报表 / 生产订单进度', path: '/business/track/list' },
  { label: '往来台账与季度对账', title: '数据中心 / 财务报表 / 往来台账与季度对账', path: '/business/finance/ledger/list' },
  { label: '制单成本核算', title: '财务管理 / 制单成本核算', path: '/business/cost/list' },
];

it.each([
  ['订单排期', 0],
  ['产线产能', 0],
  ['订单进度（分色分码）', 1],
  ['订单进度(汇总)', 1],
  ['订单报表 订单完工进度', 1],
  ['齐料', 1],
  ['应收发生额及余额表', 2],
  ['应付发生额及余额表', 2],
  ['应付汇总表', 2],
  ['应收汇总表', 2],
  ['应付款台账', 2],
  ['财务报表 应付季度对账表', 2],
  ['制单成本试算', 3],
] as const)('旧称或页签 %s 只命中可见入口，撤权后不返回', (keyword, index) => {
  expect(searchMenuEntries(reports, keyword)).toEqual([reports[index]]);
  expect(searchMenuEntries(reports.filter((_, i) => i !== index), keyword)).toEqual([]);
});

const operations = [
  ['订单任务与审批待办', '/business/tasks/list'],
  ['成品检验单', '/business/quality/finished/list'],
  ['外协加工单', '/business/cooperation/process/list'],
  ['物料加工单', '/business/cooperation/material/list'],
  ['阶梯损耗与采购价', '/business/material/pricing/list'],
  ['库存预警', '/business/stock/warning/list'],
  ['品质参数与抽检方案', '/business/quality/plan/list'],
  ['面料检验单', '/business/supply/fabric-quality/list'],
  ['辅料检验单', '/business/supply/accessory-quality/list'],
].map(([label, path]) => ({ title: label, label, path }));

it.each([
  ['逾期任务', [0]],
  ['我的审批', [0]],
  ['成品复检', [1]],
  ['外协调整', [2]],
  ['加工用料转采购', [3]],
  ['物料加工跟踪表', [3]],
  ['合同分期', [2, 3]],
  ['历史采购价', [4]],
  ['供应商价', [4]],
  ['BOM损耗设置', [4]],
  ['物料损耗率设置', [4]],
  ['材料价格档案', [4]],
  ['预警转采购', [5]],
  ['ＡＱＬ 客户检验方案', [6]],
  ['面料抽检率档案', [6]],
  ['辅料抽检率档案', [6]],
  ['客户品质要求档案', [6]],
  ['检验方案档案', [6]],
  ['分缸色差', [7]],
  ['辅料 检验统计', [8]],
  ['理化项目', [7, 8]],
] as const)('按业务名称 %s 查找原入口，并逐个排除已撤权页面', (keyword, indices) => {
  const matches = indices.map((i) => operations[i]);
  expect(searchMenuEntries(operations, keyword)).toEqual(matches);
  for (const target of matches) {
    expect(searchMenuEntries(operations.filter((item) => item !== target), keyword)).toEqual(matches.filter((item) => item !== target));
  }
});
