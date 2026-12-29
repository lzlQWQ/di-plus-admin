import { computed } from 'vue';
import { useRoute } from 'vue-router';
import type { MenuVo } from '/@/types/user';
import { useUserStore } from '/@/store/modules/system/user';

// 衣智旧称和同页功能只参与匹配，结果仍显示当前菜单名称和完整层级。
const legacyNames = new Map([
  ['/business/material/item/list', '面料库(新) 新面料库 面料规范库 面料待整理 面辅料库'],
  ['/business/material/accessory/list', '辅料库(新) 新辅料库 辅料规范库 辅料待整理 面辅料库'],
  ['/support/srm-settings/list', '评分与公司配置 供应商业务开关 组织与周期 审批人 评估周期'],
  ['/business/srm/rules/list', '评分与公司配置 评级规则 评分试算'],
  ['/business/srm/profile/list', '供方准入与变更 供应商准入 加工厂准入 资料变更 清退申请'],
  ['/business/srm/relation/list', '供货组合与交接 主供分类 维护人移交'],
  ['/business/srm/score/list', '分类评分档案 供应商评级 评分申请 评分审批'],
  ['/business/srm/review/list', '我的待办 半年评估 供应商评估'],
  ['/business/srm/migration/list', '供应商迁移及异常 批次预检 迁移异常 衣智对账'],
  ['/business/srm/bid/list', '内部询价与定标 比价 中标 换标'],
  ['/business/srm/selection/list', '选商监控与等级分布 未选优质 等级分布'],
  ['/business/automation/list', '公司参数 自动化开关 自动制单 按子款制单'],
  ['/business/stock/finished/list', '成品库存查询'],
  ['/business/stock/month/list', '成品库存月结'],
  ['/business/stock/selfin/list', '自制成品入库单 自制入库'],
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

function normalize(text: string) {
  return text.normalize('NFKC').trim().toLowerCase();
}

export function searchMenuEntries<T extends { path: string; title: string; label: string }>(entries: readonly T[], keyword: string) {
  const query = normalize(keyword);
  if (!query) return [...entries];
  const words = query.split(/\s+/);
  // 同名页面优先于含该词的长标题和上级目录，同一优先级保留菜单顺序。
  function rank(item: T) {
    const name = normalize(item.label);
    if (name === query) return 2;
    return words.some((word) => name.includes(word)) ? 1 : 0;
  }
  return entries
    .filter((item) => {
      const title = normalize(item.title);
      const legacyName = legacyNames.get(item.path);
      return words.every(
        (word) =>
          title.includes(word) ||
          legacyName?.includes(word) ||
          (word === '库存管理' && /库存查询与预警|库存作业|备料与领退/.test(title))
      );
    })
    .sort((a, b) => rank(b) - rank(a));
}

// 所有导航和搜索只展示有可访问页面的目录，尤其是菜单重组后只剩隐藏旧入口的目录。
export function useNavigationTree() {
  const user = useUserStore();
  return computed(() => {
    if (!user.permissionsReady) return [];
    const routes = new Set(user.getMenuRouterList.map((item) => item.id));
    function collect(nodes: MenuVo[]): MenuVo[] {
      const result: MenuVo[] = [];
      for (const item of nodes) {
        if (!item.visibleFlag || item.disabledFlag || item.deletedFlag) continue;
        const children = item.children?.length ? collect(item.children) : [];
        if (children.length) result.push({ ...item, path: routes.has(item.id) ? item.path : undefined, children });
        else if (item.path && routes.has(item.id)) result.push({ ...item, children: undefined });
      }
      return result;
    }
    return collect(user.getMenuTree);
  });
}

export function useMenuEntries() {
  const tree = useNavigationTree();
  return computed(() => {
    const result: { value: string; label: string; title: string; path: string; group: string; groupId: string; section: string }[] = [];
    function walk(nodes: MenuVo[], parents: string[], groupId?: string) {
      for (const item of nodes) {
        const label = item.menuName || '';
        const chain = [...parents, label];
        if (item.path) {
          result.push({
            value: item.id,
            label,
            title: chain.join(' / '),
            path: item.path,
            group: chain[0],
            groupId: groupId ?? item.id,
            section: parents.slice(1).join(' / '),
          });
        }
        if (item.children?.length) walk(item.children, chain, groupId ?? item.id);
      }
    }
    walk(tree.value, []);
    return result;
  });
}

// 保留旧地址的初始筛选和原权限。仅当档案本身在当前用户可见菜单中时才指向它。
const archivePaths = new Map([
  ['/business/material/fabric-library/list', '/business/material/item/list'],
  ['/business/material/accessory-library/list', '/business/material/accessory/list'],
]);

export function visibleArchive(menu: MenuVo | undefined, user: ReturnType<typeof useUserStore>) {
  if (!menu?.path || menu.visibleFlag) return;
  const path = archivePaths.get(menu.path);
  if (!path) return;
  return user.getMenuRouterList.find((item) => item.path === path && item.visibleFlag && user.getMenuParentIdListMap.has(item.id));
}

export function useCurrentMenu() {
  const route = useRoute();
  const user = useUserStore();
  return computed(() => {
    const name = typeof route.name === 'string' ? route.name : '';
    const menus = user.getMenuRouterList;
    const current = menus.find((item) => item.id === name);
    const active = visibleArchive(current, user) ?? current;
    const key = active?.id ?? name;
    return { key, title: active?.menuName ?? route.meta.title, parents: user.getMenuParentIdListMap.get(key) ?? [] };
  });
}
