import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { Mode } from '/@/constants/business/workstation/plan/plan-const';
import { mpsSourceVisible } from './modules';

type Rights = Parameters<typeof mpsSourceVisible>[0];

/** 列表、方案类型筛选和空引用共用制单与归属授权。工序、员工和机台明细继续单独核对。 */
export function workstationSourceVisible(user: Rights, mode?: Mode) {
  const view = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  if (!user.permissionsReady || !user.hasPermission('workstation:plan:query') || !user.hasPermission('mps:order:query') ||
      !view('workstationPlan', 'mode', 'mpsId') || !view('mpsOrder', 'number', 'status', 'lines') ||
      !mpsSourceVisible(user) || !canQueryItem(user)) return false;
  const team = mode !== 'MACHINE' && user.hasPermission('personnel:team:query') &&
    view('workstationPlan', 'teamId') && view('personnelTeam', 'name');
  const group = mode !== 'PERSON' && user.hasPermission('workstation:equipment:query') &&
    view('workstationPlan', 'groupId') && view('workstationEquipment', 'name', 'status', 'parentId');
  return team || group;
}
