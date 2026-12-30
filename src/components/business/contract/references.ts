import { canReference } from '/@/components/business/partner/reference';
import { useUserStore } from '/@/store/modules/system/user';

export const contractSources = {
  companyId: { source: 'basicCompany', label: '所属公司' },
  partyId: { source: 'basicContractParty', label: '合同主体' },
  supplierId: { source: 'partnerSupplier', label: '供应商' },
  factoryId: { source: 'partnerFactory', label: '加工厂' },
} as const;

export type ContractKey = keyof typeof contractSources;

export function hasContractSource(key: string): key is ContractKey {
  return Object.hasOwn(contractSources, key);
}

export function canReadContractSource(key: ContractKey) {
  if (key === 'factoryId' || key === 'supplierId') return canReference(key === 'factoryId' ? 'factory' : 'supplier');
  const user = useUserStore();
  return user.hasPermission(key === 'companyId' ? 'basic:company:query' : 'basic:contractParty:query')
    && user.canViewField(contractSources[key].source, 'name');
}
