import { computed } from 'vue';
import type { MenuVo } from '/@/types/user';
import { useUserStore } from '/@/store/modules/system/user';

// 衣智旧称和同页功能只参与匹配，结果仍显示当前菜单名称和完整层级。
const legacyNames = new Map([
  ['/business/automation/list', '公司参数 自动化开关 自动制单 按子款制单'],
  ['/business/stock/finished/list', '成品库存查询'],
  ['/business/stock/month/list', '成品库存月结'],
  ['/business/stock/selfin/list', '成品入库单'],
  ['/business/stock/sale/list', '成品出库单'],
  ['/business/stock/factoryreject/list', '次品退厂单'],
  ['/business/stock/transfer/list', '成品调拨单'],
  ['/business/stock/count/list', '成品盘点单'],
  ['/business/supply/inventory/list', '物料库存查询'],
  ['/business/stock/report/list', '物料进销存报表'],
  ['/business/supply/schedule/list', '订单排期 拆分排期 产线产能 锁排 顺延'],
  ['/business/track/list', '订单进度(分色分码) 订单进度(汇总) 订单完工进度 齐料'],
  ['/business/finance/ledger/list', '应付发生额及余额表 应收发生额及余额表 应付汇总表 应收汇总表 应付款台账 应收款台账 应付季度对账表 应收季度对账表'],
  ['/business/cost/list', '制单成本试算'],
  ['/business/tasks/list', '订单节点任务 任务指派 任务提醒 逾期任务 我的待办 我的审批'],
  ['/business/quality/finished/list', '成品复检 制单检验 缺陷图'],
  ['/business/cooperation/process/list', '外协调整 外协加工调整 工序计价 合同分期'],
  ['/business/cooperation/material/list', '物料加工调整 物料加工进度 物料加工跟踪表 加工用料转采购 工序计价 合同分期'],
  ['/business/material/pricing/list', 'bom损耗设置 物料损耗率设置 材料价格档案 物料价格审批 历史采购价 供应商价'],
  ['/business/stock/warning/list', '预警转采购 安全库存预警'],
  ['/business/quality/plan/list', '客户检验方案 检验方案档案 客户品质要求档案 面料抽检率档案 辅料抽检率档案 抽检配置 抽检规则 aql'],
  ['/business/supply/fabric-quality/list', '面料检验统计 分缸色差 理化项目 面料理化单'],
  ['/business/supply/accessory-quality/list', '辅料检验统计 理化项目 辅料理化单'],
]);

export function searchMenuEntries<T extends { path: string; title: string; label: string }>(entries: readonly T[], keyword: string) {
  const words = keyword.trim().normalize('NFKC').toLowerCase().split(/\s+/);
  return entries
    .filter((item) => {
      const title = item.title.normalize('NFKC').toLowerCase();
      const legacyName = legacyNames.get(item.path);
      return words.every((word) => title.includes(word) || legacyName?.includes(word));
    })
    .sort((a, b) => Number(b.label.includes(words[0])) - Number(a.label.includes(words[0])));
}

// 首页和侧栏搜索只使用可见菜单树与可访问路由的交集。
export function useMenuEntries() {
  const user = useUserStore();
  return computed(() => {
    const result: { value: string; label: string; title: string; path: string; group: string; groupId: string }[] = [];
    const routes = new Set(user.getMenuRouterList.map((item) => item.id));
    function walk(nodes: MenuVo[], parents: string[], groupId?: string) {
      for (const item of nodes) {
        if (!item.visibleFlag || item.disabledFlag || item.deletedFlag) continue;
        const label = item.menuName || '';
        const chain = [...parents, label];
        if (item.path && routes.has(item.id))
          result.push({ value: item.id, label, title: chain.join(' / '), path: item.path, group: chain[0], groupId: groupId ?? item.id });
        if (item.children?.length) walk(item.children, chain, groupId ?? item.id);
      }
    }
    if (user.permissionsReady) walk(user.getMenuTree, []);
    return result;
  });
}
