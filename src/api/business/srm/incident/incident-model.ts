import { useUserStore } from '/@/store/modules/system/user';
import { reviewAccess } from '/@/constants/business/srm/review/review-const';

export type TaskIncident = 'unclaimed' | 'noticeFailed';
export type RetryKind = TaskIncident | 'scan';

export function canReadIncident(kind: RetryKind | 'migration') {
  const user = useUserStore();
  if (!user.permissionsReady || !user.hasPermission('srm:incident:query')) return false;
  if (kind === 'migration') return user.hasPermission('srm:migration:query') && user.canViewField('srmMigration', 'failCount');
  const { can, view } = reviewAccess(user);
  return can('exceptions') && (kind === 'scan' ? user.hasPermission('srm:relation:query') : view('status') && view(kind));
}

export function canRetry(kind: RetryKind) {
  const user = useUserStore();
  return (
    canReadIncident(kind) &&
    user.hasPermission('srm:incident:retry') &&
    user.hasPermission('srm:review:scan') &&
    (kind === 'scan' || (canReadIncident('unclaimed') && canReadIncident('noticeFailed')))
  );
}
