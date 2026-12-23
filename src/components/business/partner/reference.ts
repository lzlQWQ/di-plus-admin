import { useUserStore } from '/@/store/modules/system/user';

export type PartnerKind = 'factory' | 'supplier';

export function canReference(kind: PartnerKind) {
  const user = useUserStore();
  const resource = kind === 'factory' ? 'partnerFactory' : 'partnerSupplier';
  return (
    user.hasPermission('partner:' + kind + ':query') &&
    user.canViewField(resource, 'name') &&
    (kind === 'supplier' || user.canViewField(resource, 'code'))
  );
}
