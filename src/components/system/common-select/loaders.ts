import { customerApi } from '/@/api/business/customer/customer-api';
import type { CustomerOptionQueryDTO } from '/@/api/business/customer/customer-model';
import { productCategoryApi } from '/@/api/business/product/category/category-api';
import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
import { productStandardApi } from '/@/api/business/product/standard/standard-api';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
import { basicCountryApi } from '/@/api/business/basic/country/country-api';
import { basicDeliveryCategoryApi } from '/@/api/business/basic/delivery-category/delivery-category-api';
import { partnerSupplierAddressApi } from '/@/api/business/partner/supplier-address/supplier-address-api';
import { basicTransportApi } from '/@/api/business/basic/transport/transport-api';
import { basicBankAccountApi } from '/@/api/business/basic/bank-account/bank-account-api';
import { basicDeliveryCompanyApi } from '/@/api/business/basic/delivery-company/delivery-company-api';
import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
import { basicCompanyApi } from '/@/api/business/basic/company/company-api';
import { productBrandApi } from '/@/api/business/product/brand/brand-api';
import { productColorApi } from '/@/api/business/product/color/color-api';
import { productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';
import { departmentApi } from '/@/api/system/department-api';
import { userApi } from '/@/api/system/user-api';
import { userGroupApi } from '/@/api/system/user-group/user-group-api';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

/** 通用下拉查询参数，不接受 URL 或请求函数。 */
export interface CommonSelectParams {
  keyword?: string;
  selectedId?: string;
  parentCompanyOnly?: boolean;
  includeDisabled?: boolean;
  excludeId?: Id;
}

/** 平铺远程候选的统一加载入口。 */
export const COMMON_SELECT_LOADER_MAP = {
  customer: async (params?: CommonSelectParams) => {
    const query: CustomerOptionQueryDTO = {};
    if (params?.parentCompanyOnly !== undefined) query.parentCompanyOnly = params.parentCompanyOnly;
    if (params?.includeDisabled !== undefined) query.includeDisabled = params.includeDisabled;
    if (params?.excludeId !== undefined) query.excludeId = params.excludeId;
    return (await customerApi.queryOptions(Object.keys(query).length ? query : undefined)).data;
  },
  productCategory: async () => (await productCategoryApi.queryOptions()).data,
  basicCovenant: async () => (await basicCovenantApi.queryOptions()).data,
  productStandard: async () => (await productStandardApi.queryOptions()).data,
  productStyle: async () => (await productStyleApi.queryOptions()).data,
  basicCurrency: async () => (await basicCurrencyApi.queryOptions()).data,
  basicCountry: async () => (await basicCountryApi.queryOptions()).data,
  basicDeliveryCategory: async () => (await basicDeliveryCategoryApi.queryOptions()).data,
  deliverySupplier: async () => (await partnerSupplierAddressApi.suppliers()).data,
  basicTransport: async () => (await basicTransportApi.queryOptions()).data,
  basicBankAccount: async () => (await basicBankAccountApi.queryOptions()).data,
  basicDeliveryCompany: async () => (await basicDeliveryCompanyApi.queryOptions()).data,
  basicDeliveryAddress: async () => (await basicDeliveryAddressApi.queryOptions()).data,
  basicCompany: async () => (await basicCompanyApi.queryOptions()).data,
  productBrand: async () => (await productBrandApi.queryOptions()).data,
  productColor: async () => (await productColorApi.queryOptions()).data,
  productSizeGroup: async () => (await productSizeGroupApi.queryOptions()).data,
  department: async (params?: CommonSelectParams) =>
    (await departmentApi.queryOptions(params?.keyword ? { keywords: params.keyword } : undefined)).data,
  user: async () => (await userApi.queryOptions()).data,
  userGroup: async () => (await userGroupApi.queryOptions()).data,
} satisfies Record<string, (params?: CommonSelectParams) => Promise<SelectOption[]>>;

export type CommonSelectType = keyof typeof COMMON_SELECT_LOADER_MAP;

/** 只排除明确指定的字符串主键，保留后端顺序、标签和原始模型。 */
export function excludeOptions<T extends SelectOption>(options: T[], excludeValues: Id[] = []): T[] {
  return options.filter((option) => !excludeValues.includes(option.value as Id));
}
