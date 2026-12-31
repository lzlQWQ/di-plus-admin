import type { Item } from './item-model';

type StagePermission = { hasPermission: (permission: string) => boolean; administratorFlag?: boolean; permissionsReady?: boolean };

function granted(user: StagePermission, key: string) {
  return user.administratorFlag === true || user.hasPermission('product:item:' + key);
}

/** 业务入口只判断查询范围。原始菜单授权、字段、数据范围和记录版本仍各自校验。 */
export function canQueryItem(user: StagePermission) {
  return user.permissionsReady !== false && granted(user, 'query') &&
    (granted(user, 'queryFormalItem') || granted(user, 'queryDesignItem'));
}

export type ItemStage = 'formal' | 'design' | 'all';
interface StageUser extends StagePermission {
  permissionsReady: boolean;
  canViewField: (resource: string, field: string) => boolean;
}

/** 范围与基础动作分别授权。旧角色由版本迁移赋权，撤销最后一个来源后不能回退为全部。 */
export function itemStageAccess(user: StageUser) {
  const grant = (key: string) => !!user.permissionsReady && granted(user, key);
  return { formal: grant('queryFormalItem'), design: grant('queryDesignItem'), editFormal: grant('editFormalItem') };
}

export function canReadItem(user: StageUser, row?: Pick<Item, 'designFlag'>) {
  const { formal, design } = itemStageAccess(user);
  if ((!formal && !design) || !granted(user, 'query')) return false;
  if (!row || (formal && design)) return true;
  // 不可见字段由服务端按真实阶段收窄。已返回明确阶段时，客户端仍拒绝越界记录。
  if (typeof row.designFlag === 'boolean') return row.designFlag ? design : formal;
  return row.designFlag == null && !user.canViewField('productItem', 'designFlag');
}

export function canCreateItem(user: StageUser, initial?: boolean) {
  const { formal, design } = itemStageAccess(user);
  if (!user.hasPermission('product:item:add')) return false;
  if (initial === undefined) return formal || design;
  return canReadItem(user) && user.canViewField('productItem', 'designFlag') && (initial ? design : formal);
}

/** 仅判断款类的附加编辑限制。修改、强改及字段授权仍由各原入口复核。 */
export function canEditItemStage(user: StageUser, row: Pick<Item, 'designFlag'>) {
  if (!canReadItem(user, row)) return false;
  const { formal, editFormal } = itemStageAccess(user);
  if (editFormal || !formal) return true;
  return user.canViewField('productItem', 'designFlag') && row.designFlag === true;
}

export function itemStageOptions(user: StageUser): ItemStage[] {
  if (!canReadItem(user) || !user.canViewField('productItem', 'designFlag')) return [];
  const { formal, design } = itemStageAccess(user);
  return formal && design ? ['formal', 'design', 'all'] : [formal ? 'formal' : 'design'];
}
