import type { Id } from '/@/types/id';

export interface ProductApplicationVO {
  id: Id;
  version: number;
  number?: string;
  name?: string | null;
  designDescription?: string | null;
  unitId?: Id | null;
  estimateQty?: number | null;
  withdrawnFlag?: boolean;
  generatedFlag?: boolean;
  itemId?: Id;
  quoteNumber?: string | null;
  extensions?: Record<string, string[]>;
}
export type ProductApplicationInput = Pick<ProductApplicationVO, 'name' | 'unitId' | 'designDescription' | 'estimateQty'> & {
  extensions?: Record<string, string[]>;
};
export type ApplicationIdentity = Pick<ProductApplicationVO, 'id' | 'version'>;
export function applicationIdentity({ id, version }: ApplicationIdentity): ApplicationIdentity {
  return { id, version };
}
