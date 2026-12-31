import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { useRowColumns } from '/@/components/business/design/row-columns';
import { useInlineFields } from '/@/components/business/design/inline';
import type { provideDesign } from '/@/components/business/design/page-design';
import { canSelectArchive, visibleArchiveRows, type LinkField } from '/@/components/business/delivery/linked-archive';
import { deliveryArchives } from '/@/components/business/delivery/fields';
import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
import type { BasicCovenantVO } from '/@/api/business/basic/covenant/covenant-model';
import { basicBankAccountApi } from '/@/api/business/basic/bank-account/bank-account-api';
import type { BasicBankAccountVO } from '/@/api/business/basic/bank-account/bank-account-model';
import { productStandardApi } from '/@/api/business/product/standard/standard-api';
import type { ProductStandardVO } from '/@/api/business/product/standard/standard-model';
import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
import type { BasicFreightVO } from '/@/api/business/basic/freight/freight-model';
import { basicTradeApi } from '/@/api/business/basic/trade/trade-api';
import type { BasicTradeVO } from '/@/api/business/basic/trade/trade-model';
import { basicTransportApi } from '/@/api/business/basic/transport/transport-api';
import type { BasicTransportVO } from '/@/api/business/basic/transport/transport-model';
import { warehouseRuleApi } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
import type { WarehouseRuleVO } from '/@/api/business/basic/warehouse-rule/warehouse-rule-model';
import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
import type { BasicDeliveryAddressVO } from '/@/api/business/basic/delivery-address/delivery-address-model';
import { basicDeliveryCategoryApi } from '/@/api/business/basic/delivery-category/delivery-category-api';
import type { BasicDeliveryCategoryVO } from '/@/api/business/basic/delivery-category/delivery-category-model';
import { basicDeliveryCompanyApi } from '/@/api/business/basic/delivery-company/delivery-company-api';
import type { BasicDeliveryCompanyVO } from '/@/api/business/basic/delivery-company/delivery-company-model';
import { partnerSupplierAddressApi } from '/@/api/business/partner/supplier-address/supplier-address-api';
import type { PartnerSupplierAddressVO } from '/@/api/business/partner/supplier-address/supplier-address-model';
import { basicCompanyApi } from '/@/api/business/basic/company/company-api';
import type { BasicCompanyVO } from '/@/api/business/basic/company/company-model';
import { basicCountryApi } from '/@/api/business/basic/country/country-api';
import type { BasicCountryVO } from '/@/api/business/basic/country/country-model';
import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
import type { BasicCurrencyVO } from '/@/api/business/basic/currency/currency-model';
import { displayDecimal } from '/@/lib/decimal';
import { archiveSummaryFields } from '/@/components/business/archive-summary';
import { useArchiveTabs } from '/@/components/business/archive-tabs';
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { message, type FormInstance } from 'ant-design-vue';
import { materialCategoryApi } from '/@/api/business/material/category/category-api';
import type { MaterialCategoryVO } from '/@/api/business/material/category/category-model';
import { materialConversionApi } from '/@/api/business/material/conversion/conversion-api';
import type { MaterialConversionVO } from '/@/api/business/material/conversion/conversion-model';
import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
import { materialColorLabel, type MaterialItemVO, type MaterialItemQueryDTO, type MaterialItemInput } from '/@/api/business/material/item/item-model';
import { canReadMaterialLink, materialLinks } from '/@/constants/business/material/item/item-const';
import { productApplicationApi } from '/@/api/business/product/application/application-api';
import type { ProductApplicationVO } from '/@/api/business/product/application/application-model';
import { productBrandApi } from '/@/api/business/product/brand/brand-api';
import { productCategoryApi } from '/@/api/business/product/category/category-api';
import { productColorApi, productColorCategoryApi } from '/@/api/business/product/color/color-api';
import { productSizeApi, productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
import type { ProductStyleVO } from '/@/api/business/product/style/style-model';
import type { ProductBrandVO } from '/@/api/business/product/brand/brand-model';
import type { ProductColorCategoryVO, ProductColorVO } from '/@/api/business/product/color/color-model';
import type { ProductSizeGroupVO, ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import { canReference } from '/@/components/business/partner/reference';
import { useUserStore } from '/@/store/modules/system/user';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { Id } from '/@/types/id';
import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
import { permittedColumns } from '/@/components/business/design/company-order';
import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
import { buildTree, filterCategories } from './category-tree-select/tree';
import './catalog.less';

type BatchAction = 'disabled' | 'approve' | 'delete';
type CatalogAction = BatchAction | 'up' | 'down';

// 共享读写流程，不向其他档案复制接口授权。表单仅使用自身声明的可编辑字段。
const catalog = {
  productCategory: { api: productCategoryApi, permission: 'category', title: '款号分类' },
  productStyle: { api: productStyleApi, permission: 'style', title: '款式风格' },
  materialCategory: { api: materialCategoryApi, permission: 'category', title: '物料分类' },
  materialConversion: { api: materialConversionApi, permission: 'conversion', title: '单位换算' },
  materialItem: { api: materialItemApi, permission: 'item', title: '面料档案' },
  materialAccessory: { api: materialAccessoryApi, permission: 'accessory', title: '辅料档案' },
  basicCurrency: { api: basicCurrencyApi, permission: 'currency', title: '币种' },
  basicCountry: { api: basicCountryApi, permission: 'country', title: '国家地区' },
  basicCovenant: { api: basicCovenantApi, permission: 'covenant', title: '合同条款' },
  basicBankAccount: { api: basicBankAccountApi, permission: 'bankaccount', title: '银行账号' },
  productStandard: { api: productStandardApi, permission: 'standard', title: '执行标准' },
  basicFreight: { api: basicFreightApi, permission: 'freight', title: '分段运价' },
  basicTrade: { api: basicTradeApi, permission: 'trade', title: '港口与进出口费用' },
  basicTransport: { api: basicTransportApi, permission: 'transport', title: '运输方式' },
  basicWarehouseRule: { api: warehouseRuleApi, permission: 'warehouseRule', title: '默认仓库规则' },
  basicDeliveryAddress: { api: basicDeliveryAddressApi, permission: 'deliveryaddress', title: '送货地址' },
  basicDeliveryCategory: { api: basicDeliveryCategoryApi, permission: 'deliverycategory', title: '送货公司分类' },
  basicDeliveryCompany: { api: basicDeliveryCompanyApi, permission: 'deliverycompany', title: '送货公司' },
  partnerSupplierAddress: { api: partnerSupplierAddressApi, permission: 'supplieraddress', title: '供应商地址' },
  basicCompany: { api: basicCompanyApi, permission: 'company', title: '公司' },
  productApplication: { api: productApplicationApi, permission: 'application', title: '款号申请' },
  productBrand: { api: productBrandApi, permission: 'brand', title: '品牌' },
  productColorCategory: { api: productColorCategoryApi, permission: 'color', title: '颜色分类' },
  productColor: { api: productColorApi, permission: 'color', title: '颜色' },
  productSizeGroup: { api: productSizeGroupApi, permission: 'sizeGroup', title: '尺码组' },
  productSize: { api: productSizeApi, permission: 'sizeGroup', title: '尺码' },
};
export type CatalogResource = keyof typeof catalog;
export type CatalogRow = ProductCategoryVO &
  ProductStyleVO &
  MaterialCategoryVO &
  MaterialConversionVO &
  MaterialItemVO &
  BasicCurrencyVO &
  BasicCountryVO &
  BasicCovenantVO &
  BasicBankAccountVO &
  ProductStandardVO &
  BasicFreightVO &
  BasicTradeVO &
  BasicTransportVO &
  WarehouseRuleVO &
  BasicDeliveryAddressVO &
  BasicDeliveryCategoryVO &
  BasicDeliveryCompanyVO &
  PartnerSupplierAddressVO &
  BasicCompanyVO &
  ProductApplicationVO &
  ProductBrandVO &
  ProductColorCategoryVO &
  ProductColorVO &
  ProductSizeGroupVO &
  ProductSizeVO;
type Field = keyof CatalogRow;
type Values = Partial<CatalogRow>;
function materialLink(resource: CatalogResource, key: Field) {
  if (resource === 'materialItem' || resource === 'materialAccessory') {
    return materialLinks.find((link) => link.key === key || link.label === key);
  }
}
export interface FieldSpec {
  key: Field;
  linkedId?: LinkField;
  title: string;
  required?: boolean;
  move?: boolean;
}
export type CatalogColumn = { title: string; dataIndex: Field; width: number; fixed?: 'right'; ellipsis?: boolean };
// 与衣智档案的枚举取值保持一致，未维护资料显示空值，不能将 0 当成空。
export const catalogOptions = {
  categoryType: [{ value: 0, label: '通用' }, { value: 1, label: '成衣' }, { value: 2, label: '物料' }],
  groupType: [{ value: 1, label: '通用' }, { value: 2, label: '女装' }, { value: 3, label: '男装' }, { value: 4, label: '童装' }, { value: 5, label: '其他' }],
  weaveType: [{ value: 1, label: '针织' }, { value: 2, label: '梭织' }],
  sizeRuleType: [{ value: 0, label: '无' }, { value: 1, label: '拉链' }, { value: 2, label: '垫肩' }, { value: 3, label: '抽绳' }],
};

function optionLabel(key: Field, value: unknown) {
  const options = (catalogOptions as Partial<Record<Field, { value: number; label: string }[]>>)[key];
  return options?.find((entry) => entry.value === value)?.label ?? '—';
}

export const translations = [
  { title: '繁体中文名', key: 'nameTw', width: 150 },
  { title: '英文名', key: 'nameEn', width: 150 },
  { title: '越南语名', key: 'nameVi', width: 150 },
  { title: '日文名', key: 'nameJa', width: 150 },
] as const;
export const translationColumns: CatalogColumn[] = translations.map(({ key, title, width }) => ({ dataIndex: key, title, width }));

// 只对声明过的小数列启用格式化。型号、条码、规格和字典键即使外观像小数也保留原文。
const decimalFields = new Set<Field>([
  'price', 'creditLimit', 'taxRate', 'exchangeRate', 'inExchangeRate', 'outExchangeRate',
  'gramWeight', 'fabricWidth', 'shrinkWarp', 'shrinkWeft', 'lossRate', 'costPrice', 'purchasePrice', 'netPrice',
  'minOrder', 'safetyStock', 'purchaseQty', 'processQty', 'workMinutes', 'grossMarginRate',
]);

export function useCatalogAccess(resource: CatalogResource) {
  const user = useUserStore();
  const { permission, api, title } = catalog[resource];
  const can = (action: string) => user.hasPermission(`${resource.startsWith('partner') ? 'partner' : resource.startsWith('basic') ? 'basic' : resource.startsWith('material') ? 'material' : 'product'}:${permission}:${action}`);
  const relatedFields: Partial<Record<Field, Field>> =
    resource === 'basicFreight' ? { supplierName: 'supplierId', transportName: 'transportId', currencyName: 'currencyId' } :
    resource === 'basicTrade' ? { parentName: 'parentId', transportName: 'transportId' } :
    resource === 'basicCurrency' ? {standardName: 'standardId'} :
    resource === 'basicWarehouseRule' ? { warehouseName: 'warehouseId', categoryName: 'categoryId', departmentName: 'departmentId' } :
    resource === 'basicDeliveryCategory' ? {parentName: 'parentId'} :
    resource === 'basicDeliveryCompany' ? {categoryName: 'categoryId'} :
    resource === 'partnerSupplierAddress' ? {supplierName: 'supplierId', countryName: 'countryId', currencyName: 'currencyId'} :
    resource === 'basicCompany' ? {currencyName: 'currencyId', settleCurrencyName: 'settleCurrencyId', seal: 'sealFileId'} :
    resource === 'materialItem' || resource === 'materialAccessory'
      ? { supplierId: 'supplierName', specs: 'specifications', elements: 'composition', imageNotes: 'imageIds', attachmentNotes: 'attachmentIds' }
      : {};
  const auditFields: Partial<Record<Field, Field>> = { createByName: 'createBy', updateByName: 'updateBy', approvedByName: 'approvedBy' };
  const view = (key: Field) => {
    const link = materialLink(resource, key);
    if (link) return canReadMaterialLink(user, resource, link);
    if (resource === 'productApplication' && key === 'quoteNumber') {
      return user.canViewField(resource, key) && user.canViewField(resource, 'itemId')
        && canQueryItem(user) && user.canViewField('productItem', 'code')
        && user.canViewField('productItem', 'name') && user.hasPermission('sample:quote:query')
        && user.canViewField('sampleQuote', 'number') && user.canViewField('sampleQuote', 'styleId');
    }
    if (resource === 'basicFreight' || resource === 'basicTrade') {
      const field = relatedFields[key] ?? key;
      if (field === 'currencyId' && !(user.hasPermission('basic:currency:query') && ['code', 'name'].every(k => user.canViewField('basicCurrency', k)))) return false;
      if (field === 'transportId' && !(user.hasPermission('basic:transport:query') && user.canViewField('basicTransport', 'name'))) return false;
      if (field === 'supplierId' && !(user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name'))) return false;
      if (field === 'parentId' && !(user.canViewField(resource, 'name') && user.canViewField(resource, 'tradeKind'))) return false;
    }
    if (resource === 'basicWarehouseRule') {
      const field = relatedFields[key] ?? key;
      if (field === 'warehouseId' && !(user.hasPermission('basic:warehouse:query') && ['code', 'name'].every(k => user.canViewField('basicWarehouse', k)))) return false;
      if (field === 'categoryId' && !(user.hasPermission('material:category:query') && ['code', 'name'].every(k => user.canViewField('materialCategory', k)))) return false;
      if (field === 'departmentId' && !user.hasPermission('system:department:query')) return false;
    }
    if (resource === 'materialItem' || resource === 'materialAccessory') {
      if (key === 'supplierArchiveCode' || key === 'supplierArchiveName') {
        return user.canViewField(resource, 'supplierName') && user.hasPermission('partner:supplier:query')
          && user.canViewField('partnerSupplier', 'name') && user.canViewField('partnerSupplier', key === 'supplierArchiveCode' ? 'code' : 'name');
      }
      if (['mainName', 'firstName', 'srmCategoryName', 'normalizeIssue'].includes(key)) {
        return user.canViewField(resource, 'categoryId') && user.hasPermission('material:category:query')
          && (user.canViewField('materialCategory', 'name') || user.canViewField('materialCategory', 'code'))
          && user.hasPermission('srm:directory:query')
          && ['mainName', 'firstName', 'name', 'materialCategoryIds', 'enabled'].every(field => user.canViewField('srmDirectory', field))
          && (key !== 'normalizeIssue' || user.canViewField(resource, key));
      }
    }
    if ((resource === 'materialItem' || resource === 'materialAccessory') && (key === 'locations' || key === 'locationNames')) {
      return user.canViewField(resource, 'locations') && user.canViewField(resource, 'locationId')
        && user.hasPermission('basic:warehouse:query') && user.hasPermission('basic:location:query') && user.canViewField('basicLocation', 'name');
    }
    return user.canViewField(resource, auditFields[key] ?? relatedFields[key] ?? key);
  };
  const edit = (key: Field) => user.canEditField(resource, relatedFields[key] ?? key);
  function label(row: CatalogRow) {
    if (resource === 'basicTrade') return [view('tradeKind') && row.tradeKind, view('name') && row.name].filter(Boolean).join(' · ') || '未授权名称';
    if (resource === 'basicCountry') return (view('name') && row.name) || (view('shortCode') && row.shortCode) || '未授权名称';
    return [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ') || row.id;
  }
  return { user, can, view, edit, label, api, title };
}

export function useCatalogTable(resource: CatalogResource, baseColumns: CatalogColumn[], tree = false, design?: ReturnType<typeof provideDesign>) {
  const { user, can, view, edit, label, api } = useCatalogAccess(resource);
  const query = reactive<
    HeaderQuery & MaterialItemQueryDTO & {
      pageNum: number;
      pageSize: number;
      keyword?: string;
      extensionFilter?: string;
      bankName?: string;
      covenantType?: string;
      business?: string;
      warehouseId?: Id;
      departmentId?: Id;
      standardId?: Id;
      periodStart?: string;
      periodEnd?: string;
      defaultFlag?: boolean;
      parentId?: Id;
      supplierId?: Id;
      categoryId?: Id;
      groupId?: Id;
      approvedFlag?: boolean;
      disabledFlag?: boolean;
      commonFlag?: boolean;
      hasImage?: boolean;
    }
  >({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    headerFilters: [],
    headerSort: undefined,
    keyword: undefined,
    ...((resource === 'materialItem' || resource === 'materialAccessory')
      ? { customerId: undefined, bindItemId: undefined, clothingCategoryId: undefined, voucherSubjectId: undefined, normalized: undefined } : {}),
    categoryId: undefined,
    groupId: undefined,
    approvedFlag: undefined,
    disabledFlag: undefined,
    commonFlag: undefined,
    hasImage: undefined,
  });
  // 把查询草稿和最后一次实际检索分开。翻页、刷新和操作后重查不提交正在键入的关键字。
  let applied = { ...query };
  if (resource === 'materialItem' || resource === 'materialAccessory') {
    // 撤权后不再沿用不可见的条件导出或翻页。
    for (const { key, filter } of materialLinks) {
      watch(() => view(key), (visible) => {
        if (!visible) {
          query[filter] = undefined;
          applied[filter] = undefined;
        }
      }, { flush: 'sync' });
    }
    for (const [field, filter] of [
      ['normalizeIssue', 'normalized'],
      ['code', 'code'], ['name', 'name'], ['firstName', 'firstName'], ['srmCategoryName', 'srmCategoryId'],
      ['supplierArchiveCode', 'supplierArchiveCode'], ['supplierArchiveName', 'supplierArchiveName'],
    ] as const) {
      watch(() => view(field), visible => {
        if (!visible) {
          delete query[filter];
          delete applied[filter];
        }
      }, { flush: 'sync' });
    }
    watch(() => view('locationNames'), (visible) => {
      if (!visible) {
        delete query.locationName;
        delete applied.locationName;
      }
    }, { flush: 'sync' });
  }
  const loading = ref(false);
  const failed = ref(false);
  const rows = shallowRef<CatalogRow[]>([]);
  const pageTotal = ref(0);
  let sequence = 0;
  const session = captureSession();
  let mounted = true;
  const current = () => mounted && isCurrentSession(session) && can('query');
  onBeforeUnmount(() => {
    mounted = false;
  });
  const allowed = computed(() => {
    const all: CatalogColumn[] = [
      ...baseColumns,
      { title: '创建人', dataIndex: 'createByName', width: 128, ellipsis: true },
      { title: '创建时间', dataIndex: 'createTime', width: 180 },
      { title: '更新人', dataIndex: 'updateByName', width: 128, ellipsis: true },
      { title: '更新时间', dataIndex: 'updateTime', width: 180 },
    ];
    const visible = all.filter(({ dataIndex }) => view(dataIndex)).map((column) => {
      if (resource === 'productApplication' && ['generatedFlag','unitId','quoteNumber','createByName','updateByName'].includes(column.dataIndex)) return { ...column, headerQuery: false };
      if (['basicTrade', 'basicFreight'].includes(resource) && ['transportName', 'parentName', 'supplierName', 'currencyName'].includes(column.dataIndex)) return { ...column, headerQuery: false };
      if (materialLink(resource, column.dataIndex)) return { ...column, headerQuery: false };
      if (resource === 'basicWarehouseRule' && ['departmentName', 'categoryName', 'warehouseName', 'createByName', 'updateByName'].includes(column.dataIndex)) return { ...column, headerQuery: false };
      if (['basicDeliveryCategory','basicDeliveryCompany','partnerSupplierAddress'].includes(resource) && ['supplierName','categoryName','countryName','parentName'].includes(column.dataIndex)) return {...column,headerQuery:false};
      if (column.dataIndex === 'defaultFlag' || column.dataIndex === 'standardName' || column.dataIndex === 'currencyName' || column.dataIndex === 'settleCurrencyName') return { ...column, headerQuery: false };
      if (['materialItem', 'materialAccessory'].includes(resource)
        && ['mainName', 'firstName', 'srmCategoryName', 'normalizeIssue', 'supplierArchiveCode', 'supplierArchiveName'].includes(column.dataIndex)) {
        return { ...column, headerQuery: false };
      }
      if (column.dataIndex === 'locationNames') return { ...column, headerQuery: false };
      if (column.dataIndex === 'supplierName' && !canReference('supplier')) return { ...column, headerQuery: false };
      if (column.dataIndex in catalogOptions) {
        return { ...column, customRender: ({ text }: { text: unknown }) => optionLabel(column.dataIndex, text) };
      }
      if (decimalFields.has(column.dataIndex)) {
        return { ...column, customRender: ({ text }: { text?: string }) => displayDecimal(text) };
      }
      if (['createByName', 'updateByName', 'approvedByName'].includes(column.dataIndex)) {
        return { ...column, customRender: ({ text }: { text?: string }) => text || '—' };
      }
      return column;
    });
    if (design) visible.splice(3,0,...(design.columns.value as CatalogColumn[]));
    if (!visible.length) visible.push({ title: 'ID', dataIndex: 'id', width: 210 });
    return visible;
  });
  const columns = ref<CatalogColumn[]>([]);
  const signature = computed(() => JSON.stringify(allowed.value.map((c) => [c.dataIndex,c.title])));
  watch(
    signature,
    () => {
      columns.value = [...allowed.value];
    },
    { immediate: true }
  );
  function changeColumns(order: CatalogColumn[]) {
    columns.value = permittedColumns(order, (c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
  }
  async function refresh(retry = true) {
    if (!current()) return;
    if (sequence === 0) applied = { ...query };
    const request = ++sequence;
    loading.value = true;
    failed.value = false;
    try {
      if (tree && 'queryList' in api) {
        const response = await api.queryList({
          ...(applied.extensionFilter ? { extensionFilter: applied.extensionFilter } : {}),
          keyword: resource === 'basicCountry' ? undefined : applied.keyword,
          ...(resource === 'materialCategory' ? { disabledFlag: applied.disabledFlag } : {}),
        });
        if (request !== sequence || !current()) return;
        rows.value = response.data;
      } else {
        const { data } = await api.queryPage({ ...applied, pageNum: query.pageNum, pageSize: query.pageSize });
        if (request !== sequence || !current()) return;
        pageTotal.value = data.total;
        const last = Math.max(1, Math.ceil(data.total / query.pageSize));
        if (retry && query.pageNum > last) {
          query.pageNum = last;
          return await refresh(false);
        }
        rows.value = data.list;
      }
    } catch (e) {
      if (request === sequence && current() && !isStaleSessionError(e)) {
        failed.value = true;
        rows.value = [];
        errorReporter.captureError(e);
      }
    } finally {
      if (request === sequence) loading.value = false;
    }
  }
  const headerActive = computed(() => !!query.headerSort || !!query.headerFilters?.length);
  const displayRows = computed(() => {
    if (resource === 'partnerSupplierAddress' || resource === 'basicBankAccount') return visibleArchiveRows(user, rows.value);
    if (!tree) return rows.value;
    const nodes = buildTree(rows.value, label, view('parentId'));
    if (resource === 'basicCountry' && applied.keyword) {
      // 地区以整棵可见树定位，保持同名地区的父级路径。
      const matched = filterCategories(nodes, applied.keyword, (node: BasicCountryVO) =>
        [node.name, node.shortCode, node.enName, node.gspFormNo, node.categoryIdentification, node.nameEn, node.nameVi, node.nameTw, node.nameJa].filter(Boolean).join(' ')
      );
      return queryLocal(matched, applied);
    }
    return queryLocal(nodes, applied);
  });
  const total = computed(() => {
    if (!tree) return pageTotal.value;
    const count = (items: readonly CatalogRow[]): number =>
      items.reduce((sum, row) => sum + 1 + count((row as { children?: CatalogRow[] }).children ?? []), 0);
    return count(displayRows.value);
  });
  const busy = ref(false);
  const asking = ref(false);
  const form = shallowRef<{
    open: boolean;
    saving: boolean;
    requestClose: () => Promise<boolean>;
    showModal: (row?: CatalogRow, seed?: Values, detail?:boolean, notifyOpen?:boolean, copy?: boolean) => Promise<void>;
  }>();
  const manage = ref(false);
  const locked = computed(() => !current() || loading.value || busy.value || asking.value || !!form.value?.saving || manage.value);
  const list = useRecordList<CatalogRow>(() => displayRows.value, {
    disabled: () => locked.value,
    open: (row) => form.value?.showModal(row),
    isOpen: () => !!form.value?.open,
    beforeLeave: (row): Promise<boolean> | boolean => {
      if (form.value?.open && list.current?.id === row.id) return false;
      return leave();
    },
  });
  let pendingRefresh: Promise<void> | undefined;
  async function leave() {
    if (locked.value) return false;
    if (!form.value?.open) return true;
    asking.value = true;
    try {
      if (!(await form.value.requestClose())) return false;
      // 选择保存后再切换时，等 reloadList 刷新结束，按最新列表重新定位。
      await pendingRefresh;
      return current() && !loading.value && !busy.value && !manage.value;
    } finally {
      asking.value = false;
    }
  }
  function valid(row: CatalogRow) {
    return current() && rows.value.some((r) => r.id === row.id && r.version === row.version);
  }
  async function search() {
    if (!(await leave())) {
      Object.assign(query, applied, { pageNum: query.pageNum, pageSize: query.pageSize });
      return;
    }
    query.pageNum = 1;
    applied = { ...query };
    await refresh();
  }
  async function reset(scope: { groupId?: Id } = { groupId: query.groupId }) {
    if (!(await leave())) return;
    if (design) design.filters.value = {};
    Object.assign(query, {
      pageNum: 1,
      keyword: undefined,
      extensionFilter: undefined,
      ...(resource === 'materialItem' || resource === 'materialAccessory'
        ? { normalized: undefined, code: undefined, name: undefined, firstName: undefined, srmCategoryId: undefined, supplierArchiveCode: undefined,
          supplierArchiveName: undefined, locationName: undefined, customerId: undefined, bindItemId: undefined, clothingCategoryId: undefined, voucherSubjectId: undefined } : {}),
      ...(resource === 'basicDeliveryAddress' ? { defaultFlag: undefined } : {}),
      ...(resource === 'basicTrade' ? { parentId: undefined } : {}),
      bankName: undefined,
      covenantType: undefined,
      ...(resource === 'basicWarehouseRule' ? { business: undefined, warehouseId: undefined, departmentId: undefined } : {}),
      periodStart: undefined,
      periodEnd: undefined,
      standardId: undefined,
      disabledFlag: undefined,
      approvedFlag: undefined,
      commonFlag: undefined,
      hasImage: undefined,
      categoryId: undefined,
      groupId: scope.groupId,
      headerSort: undefined,
      headerFilters: [],
    });
    applied = { ...query };
    await refresh();
  }
  async function pageChange(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    await refresh();
  }
  async function requestRefresh() {
    if (await leave()) await refresh();
  }
  function saved(id?: Id) {
    const grants = user.fieldPermissionMap;
    pendingRefresh = list.refreshAfterSave(async () => {
      await refresh();
      // 查询权限或字段范围变动时，不按旧列表重新定位和勾选。
      return current() && grants === user.fieldPermissionMap && !loading.value && !failed.value;
    }, asking.value ? undefined : id).then(() => undefined);
    return pendingRefresh;
  }
  async function create(seed: Values = {}, copy = false) {
    if (!can('add') || !(await leave())) return;
    list.locate(undefined);
    if (copy) await form.value?.showModal(undefined, seed, false, false, true);
    else await form.value?.showModal(undefined, seed);
  }
  function applicable(row: CatalogRow, action: CatalogAction, target?: boolean) {
    if (action === 'delete') return can('delete') && !(resource === 'productColor' && row.approvedFlag === true);
    if (action === 'disabled') {
      const permission = resource === 'basicWarehouseRule' ? ((target ?? !row.disabledFlag) ? 'disable' : 'enable') : 'disabled';
      return can(permission) && edit('disabledFlag') && typeof row.disabledFlag === 'boolean' && row.disabledFlag !== target;
    }
    if (action === 'approve') return can('approve') && edit('approvedFlag') && typeof row.approvedFlag === 'boolean' && row.approvedFlag !== target;
    return can('update') && edit('sortOrder') && (resource !== 'productBrand' || applied.disabledFlag == null) && !applied.extensionFilter && !applied.keyword && !query.keyword && !headerActive.value;
  }
  async function execute(row: CatalogRow, action: CatalogAction, target?: boolean) {
    if (!valid(row) || !applicable(row, action, target)) throw new Error('记录或权限已变更，请刷新核对');
    const { id, version } = row;
    if (action === 'delete') return api.delete({ id, version });
    if (action === 'disabled' && 'updateDisabled' in api) return api.updateDisabled({ id, version, disabledFlag: target ?? !row.disabledFlag });
    if (action === 'approve' && 'updateApproval' in api) return api.updateApproval({ id, version, approvedFlag: target ?? !row.approvedFlag });
    if ((action === 'up' || action === 'down') && 'updatePosition' in api) return api.updatePosition({ id, version, direction: action });
    throw new Error('当前档案不支持此操作');
  }
  async function perform(row: CatalogRow | undefined, action: CatalogAction) {
    if (!row || !valid(row) || !applicable(row, action) || !(await leave()) || !valid(row) || busy.value) return;
    busy.value = true;
    try {
      await execute(row, action);
      if (current()) message.success('更新成功');
    } catch (error) {
      if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      try {
        if (current()) await refresh();
      } finally {
        busy.value = false;
      }
    }
  }
  function batchRows(action: BatchAction, target?: boolean) {
    const selection = list.targets;
    if (action === 'delete') {
      if (resource === 'basicCountry' && selection.some((row) => String(row.id) === '1')) return [];
      if (selection.some((row) => !applicable(row, action))) return [];
      // 树节点按先子后父的顺序提交，勾选父级不隐式勾选后代。
      return tree ? [...selection].reverse() : [...selection];
    }
    return selection.filter((row) => applicable(row, action, target));
  }
  async function batch(action: BatchAction, target?: boolean) {
    const selected = batchRows(action, target);
    if (!selected.length || !(await leave()) || !selected.every(valid)) return;
    const verb = action === 'delete' ? '删除' : action === 'disabled' ? (target ? '停用' : '启用') : target ? '审核' : '撤审';
    await runRecordBatch({
      action: verb,
      rows: selected,
      label,
      execute: (row) => execute(row, action, target),
      refresh,
      busy,
    });
  }
  return {
    query,
    appliedQuery: () => ({ ...applied }),
    loading,
    failed,
    rows,
    displayRows,
    headerActive,
    total,
    refresh,
    requestRefresh,
    pageChange,
    search,
    reset,
    busy,
    form,
    list,
    locked,
    saved,
    create,
    batch,
    batchRows,
    perform,
    manage,
    leave,
    columns,
    signature,
    changeColumns,
    can,
    view,
    edit,
    label,
    user,
  };
}

function normalize(input: CatalogRow[Field]) {
  return typeof input === 'string' ? input.trim() || null : input ?? null;
}

// 新增省略空选填值；编辑只有显式清空才发送 null，false 与 0 均为有效输入。
export function changes(fields: FieldSpec[], draft: Values, original: Values, writable: (field: FieldSpec) => boolean): Values {
  const result: Values = {};
  for (const field of fields) {
    if (!writable(field)) continue;
    const value = normalize(draft[field.key]);
    if (field.key === 'customerIds' && Array.isArray(value)
      && JSON.stringify([...value].sort()) === JSON.stringify([...(original.customerIds ?? [])].sort())) continue;
    // 兼容旧文字。关联由服务端按 ID 取名称，手填时显式解除旧关联，名称相同也要记录切换。
    if (field.linkedId) {
      const key = field.linkedId;
      const linked = draft[key] ?? null;
      if (linked !== (original[key] ?? null)) {
        result[key] = linked;
        if (!linked) Object.assign(result, { [field.key]: value });
      }
      if (linked) continue;
    }
    if (Array.isArray(value) && JSON.stringify(value) === JSON.stringify(original[field.key] ?? [])) continue;
    if (value !== normalize(original[field.key])) Object.assign(result, { [field.key]: value });
  }
  return result;
}

// 整组提交时仅携带基础列和允许写入的扩展列。原档匹配用的规格行 ID 不可用于复制新增。
export function writableMaterialRows(input: Values, existing: boolean, editable: (key: string) => boolean) {
  if (input.colors) {
    if (!editable('colors')) delete input.colors;
    else input.colors = input.colors.map(({ id, code, name }) => ({ ...(existing && id ? { id } : {}), code, name }));
  }
  if (input.locations) {
    if (!editable('locations')) delete input.locations;
    else input.locations = input.locations.map(({ id, specName, colorCode, locationId }) => ({
      ...(existing && id ? { id } : {}),
      ...(editable('locationSpecName') ? { specName } : {}),
      ...(editable('locationColorCode') ? { colorCode } : {}),
      ...(editable('locationId') ? { locationId } : {}),
    }));
  }
  if (input.specs) {
    input.specs = input.specs.map(({ id, name, code, remark, ...extra }) => ({
      ...(existing && id ? { id } : {}),
      name,
      code,
      remark,
      ...Object.fromEntries(Object.entries(extra).filter(([key]) => editable(key))),
    }));
  }
  if (input.units) {
    input.units = input.units.map(({ unitId, purchaseQty, unitQty, remark, ...extra }) => ({
      unitId,
      purchaseQty,
      unitQty,
      remark,
      ...Object.fromEntries(Object.entries(extra).filter(([key]) => editable(key))),
    }));
  }
}

export function useCatalogEditor(resource: CatalogResource, fields: FieldSpec[], reload: (id?: Id, updated?: boolean) => void,
  design?: ReturnType<typeof provideDesign>,
  materialSelection?: () => Pick<MaterialItemInput, 'srmCategoryId' | 'selectionConfirmed' | 'selectionReason' | 'selectionStamp'>) {
  const rowColumns=useRowColumns();
  const rowGroups=['specs','units','seasons','elements','attributes','risks'];

  const { user, can, view: canView, edit, api, title } = useCatalogAccess(resource);
  const original = shallowRef<Values>({});
  // 关联为空时服务端返回空标签。缺少标签代表原来源不可见，不能当作空值重绑。
  function view(key: Field) {
    const link = materialLink(resource, key);
    return canView(key) && (!link || !original.value.id || original.value[link.label] != null);
  }
  const extra = design ? undefined : useInlineFields(resource);
  const formRef = ref<FormInstance>();
  const { tab, tabs, resetTab, revealField } = useArchiveTabs(resource, (key,label) => {
    const linked = !!materialLink(resource, key as Field);
    const shown = !linked || !design || design.shown(key);
    return (shown && view(key as Field))
      || (label !== '成分明细' && !!design?.fields.value.some(f => f.field.anchor === key && (!linked || design.shown(f.field.code))));
  });
  const open = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const draft = ref<Values>({});
  const unavailable = ref(false);
  // 仅标识已加载的原记录，不把未保存的名称、上条记录或无权查看的字段带到标题里。
  const panelTitle = computed(() => {
    const row = original.value;
    if (unavailable.value) return title + '详情';
    if (!loading.value && !row.id) return '新建' + title;
    if (loading.value || !can('query')) return title + '详情';
    const key = (['code', 'shortCode', 'name'] as const).find((key) => fields.some((field) => field.key === key) && view(key) && row[key]);
    const status = view('disabledFlag') && row.disabledFlag === true ? '（停用）' : '';
    return (readOnly.value ? title + '详情' : '编辑' + title) + status + (key ? ' · ' + row[key] : '');
  });
  const session = captureSession();
  const panel = shallowRef<{
    requestClose: () => Promise<boolean>;
    captureScroll?: () => () => Promise<void>;
    resetChanges?: () => void;
  }>();
  const requestClose = async () => !open.value || (await panel.value?.requestClose()) === true;
  const blocked = ref('');
  const changeLabels = Object.fromEntries(fields.flatMap(({ key, title, linkedId }) =>
    linkedId ? [[key, title], [linkedId, title]] : [[key, title]]));
  const forceReadOnly = ref(false);
  const readOnly = computed(() => forceReadOnly.value || loading.value || (!fields.some(canChange) && !((design?.writable.value || extra?.writable.value) && can(original.value.id ? 'update' : 'add'))));
  const initial = shallowRef<Values>({});
  // 面板只跟踪可提交的业务差异，权限收回后不在高亮或退出提示中列出该字段。
  const trackedDraft = computed(() => (open.value && !readOnly.value ? changes(fields, draft.value, initial.value, canChange) : {}));
  const dirty = computed(() => Object.keys(trackedDraft.value).length > 0 ||
    (open.value && !readOnly.value && (!!extra?.dirty.value || (!!design && Object.keys(design.patch.value).length > 0))));
  // 仅维护已存档的扩展值时，历史规格、关联和未填写的旧主表属性不参与本次提交。
  const onlyExtensions = computed(() =>
    !!original.value.id && dirty.value && !Object.keys(trackedDraft.value).length
  );
  const related = shallowRef<CatalogRow>();
  const source = useCatalogAccess(resource === 'productColor' ? 'productColorCategory' : resource === 'productSize' ? 'productSizeGroup' : resource);
  const relation = fields.find((field) => field.move);
  const details = computed(() => {
    if (!can('query') || !original.value.id) return [];
    const record = original.value;
    const summary = archiveSummaryFields(record, view, user.administratorFlag);
    if (!readOnly.value) return summary;
    const business = fields
      .filter(({ key }) => !(resource === 'productApplication' && key === 'unitId') && key !== 'supplierId' && !['createBy', 'updateBy', 'approvedBy'].includes(key) && view(key) && key in record)
      .map(({ key, title }) => {
        const value = record[key];
        let text = '—';
        const link = materialLink(resource, key);
        if (link) {
          const label = record[link.label];
          text = (Array.isArray(label) ? label.join('、') : label) || '—';
        }
        else if (key === 'colors') text = record.colors?.map(materialColorLabel).join('、') || '—';
        else if (key === 'currencyId') text = record.currencyName || '—';
        else if (key === 'settleCurrencyId') text = record.settleCurrencyName || '—';
        else if (key === 'multipleVouchers') text = value ? '多张' : '单张';
        else if (key === 'sealFileId') text = record.seal?.fileName || '—';
        else if (key === relation?.key) {
          if (source.can('query') && related.value && related.value.id === value) text = source.label(related.value);
        } else if (key in catalogOptions) {
          text = optionLabel(key, value);
        } else if (typeof value === 'boolean') {
          if (key === 'approvedFlag') text = value ? '已审核' : '未审核';
          else if (key === 'disabledFlag') text = value ? '停用' : '启用';
          else text = value ? '是' : '否';
        } else if (decimalFields.has(key) && typeof value === 'string') text = displayDecimal(value);
        else if (key !== 'imageFileId' && (typeof value === 'number' || typeof value === 'string')) text = String(value) || '—';
        return { key, title, text };
      });
    return [...business, ...summary];
  });
  let target: Id | undefined;
  let epoch = 0;
  let copyWarehouseRule = false;
  let submitted = false;

  function close() {
    epoch++;
    extra?.discardLoad();
    unavailable.value = false;
    target = undefined;
    copyWarehouseRule = false;
    blocked.value = '';
    related.value = undefined;
    initial.value = {};
    open.value = false;
    loading.value = false;
    if (design) design.designing.value=false;
    original.value = {};
    draft.value = {};
  }
  onBeforeUnmount(close);
  const delivery = Object.hasOwn(deliveryArchives, resource);
  const separateCreate = delivery || resource === 'productApplication' || resource === 'basicWarehouseRule';
  function createField(key: Field) {
    return separateCreate || materialLink(resource, key) ? view(key) && user.canEditField(resource+'Create', key) : edit(key);
  }
  function canChange(field: FieldSpec) {
    if (!can('query') || !can(original.value.id ? 'update' : 'add') || !(original.value.id ? edit(field.key) : createField(field.key))) return false;
    if (materialLink(resource, field.key)) return view(field.key);
    if (resource === 'basicWarehouseRule') {
      // 可见的空条件由服务端明确标记为“不限”，无权查看的关联则不返回键和名称。
      if (original.value.id) {
        if (field.key === 'warehouseId' && !original.value.warehouseName) return false;
        if (field.key === 'categoryId' && !original.value.categoryName) return false;
        if (field.key === 'departmentId' && !original.value.departmentName) return false;
      }
      if (field.key === 'warehouseId' || field.key === 'categoryId') return view('business') && view(field.key);
      return view(field.key);
    }
    if (field.key === 'locations') return view('locations') && ['locationSpecName', 'locationColorCode', 'locationId'].some((key) => user.canEditField(resource, key));
    if (delivery) {
      if (!view(field.key)) return false;
      if (field.linkedId && (original.value[field.linkedId] || draft.value[field.linkedId]) && !canSelectArchive(user, field.linkedId)) return false;
      if ((resource === 'basicTrade' || resource === 'basicFreight') && field.key === 'price' && original.value.id && !can('adjust')) return false;
      if (resource === 'basicTrade' && field.key === 'parentId') return view('name') && view('tradeKind');
      if (resource === 'basicFreight' && original.value.approvedFlag) return false;
      if (resource === 'basicFreight' && field.key === 'currencyId' && original.value.id && !(can('adjust') && edit('price') && view('price'))) return false;
      if (field.key === 'categoryId' || field.key === 'parentId') return user.hasPermission('basic:deliverycategory:query') && user.canViewField('basicDeliveryCategory','name');
      if (field.key === 'exchangeRate') return user.hasPermission('basic:currency:query') && ['code','name','exchangeRate'].every(key => user.canViewField('basicCurrency',key));
      if (field.key === 'countryId') return user.hasPermission('basic:country:query') && user.canViewField('basicCountry','name');
      if (field.key === 'supplierId') return user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier','name');
    }
    if ((delivery || resource === 'basicCompany') && (field.key === 'currencyId' || field.key === 'settleCurrencyId')) {
      return user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency','code') && user.canViewField('basicCurrency','name');
    }
    if (resource === 'basicCurrency' && field.key === 'standardId') return view('code') && view('name') && view('baseFlag');
    if (resource === 'basicCountry' && field.key === 'parentId') return view('name');
    // 编码来源不决定修改权，已有档案和手填旧码共用同一套字段与业务状态校验。
    if (resource === 'productColor' && original.value.approvedFlag === true) return false;
    if (!field.move || !original.value.id) return true;
    // 分类或组必填，但原关联可能因行级范围不可见，不能按空关联重设。
    if (field.required && !original.value[field.key]) return false;
    return can('move');
  }
  const writable = (key: Field) => !readOnly.value && !blocked.value && fields.some((field) => field.key === key && canChange(field));
  const missing = (copyRule = copyWarehouseRule) => fields
    .filter((f) => (f.required || (copyRule && f.key !== 'remark')) && !createField(f.key))
    .map((f) => f.title);
  // 写请求已经发出，撤权或回读失败时不能把旧草稿当成可再次提交的新建表单。
  function clearUnavailable() {
    if (unavailable.value) return;
    unavailable.value = true;
    blocked.value = '资料已不可访问，正在核对保存结果';
    forceReadOnly.value = true;
    related.value = undefined;
    initial.value = {};
    original.value = {};
    draft.value = {};
    if (extra) {
      extra.discardLoad();
      extra.ready.value = false;
      extra.recordId.value = undefined;
      if (extra.visible.value.length && !extra.problem.value) extra.problem.value = '动态字段暂不可用，请重新打开档案';
    }
    (design ?? extra?.design)?.reset({}, false);
  }
  // 权限热更新后撤回失效草稿，防止稍后重新授权时把旧值写回。
  watch(
    () => [can('query'), can('add'), can('update'), can('move'), ...fields.map(({ key }) => edit(key)),
      ...(separateCreate || resource === 'materialItem' || resource === 'materialAccessory' ? fields.map(canChange) : [])],
    () => {
      if (!open.value || unavailable.value) return;
      if (!can('query') || (!target && (!can('add') || missing().length))) {
        if (submitted) return clearUnavailable();
        return close();
      }
      for (const field of fields) {
        if (!canChange(field)) {
          Object.assign(draft.value, { [field.key]: initial.value[field.key] });
          const link = materialLink(resource, field.key);
          if (link) Object.assign(draft.value, { [link.label]: initial.value[link.label] });
          if (field.linkedId) draft.value[field.linkedId] = initial.value[field.linkedId];
        }
      }
    },
    { flush: 'sync' }
  );
  // 打开和保存后的回读共用同一套记录、扩展、来源和业务状态判定。回读不重复触发详情动作。
  async function readRecord(id: Id, request: number, detail: boolean, notifyOpen: boolean, saved?: { version?: number }) {
    const permission = user.permissionVersion;
    const grants = user.fieldPermissionMap;
    const current = () => request === epoch && open.value && !unavailable.value && target === id &&
      isCurrentSession(session) && can('query') && permission === user.permissionVersion && grants === user.fieldPermissionMap;
    if (!current()) return false;
    const { data } = await api.queryDetail(id);
    if (!current() || data?.id !== id) return false;
    // 服务端规范化后无实际变更可保留原版本，不允许旧响应倒退或猜测下一版本。
    if (saved && (!Number.isSafeInteger(data.version) || data.version < 0 ||
      (saved.version !== undefined && data.version < saved.version))) return false;
    const rootCountry = resource === 'basicCountry' && id === '1';
    if (extra && !rootCountry) {
      if (resource === 'productApplication') {
        const application = data as ProductApplicationVO;
        await extra.load(data.id, data.version, false, application,
          application.generatedFlag === false && application.withdrawnFlag !== undefined && can('update') && !detail, !!saved);
      } else await extra.load(data.id, data.version, false, undefined, undefined, !!saved);
      if (!current() || (saved && (!extra.ready.value || extra.problem.value || extra.recordId.value !== id))) return false;
    }
    related.value = undefined;
    original.value = data;
    forceReadOnly.value = detail || rootCountry ||
      ((resource === 'materialItem' || resource === 'materialAccessory') &&
        ((view('mergedIntoId') && original.value.mergedIntoId != null) || (view('changeState') && original.value.changeState === 'PENDING'))) ||
      (resource === 'basicFreight' && !!original.value.approvedFlag) ||
      (resource === 'productApplication' && (original.value.generatedFlag !== false || original.value.withdrawnFlag === undefined));
    if (notifyOpen && design?.callable('详情', 'click')) void design.runHook('详情', [data.id]);
    design?.reset(data, false, !!saved);
    initial.value = data;
    draft.value = resource === 'materialItem' || resource === 'materialAccessory' ? JSON.parse(JSON.stringify(data)) : { ...data };
    if (detail || !fields.some(canChange)) {
      const linkedId = relation && view(relation.key) && original.value[relation.key];
      if (typeof linkedId === 'string' && linkedId && linkedId !== '0' && source.can('query')) {
        try {
          const linked = await source.api.queryDetail(linkedId);
          if (!current()) return false;
          if (linked.data.id === linkedId && source.can('query') && relation && view(relation.key)) related.value = linked.data;
        } catch (error) {
          if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
        }
      }
    }
    return current();
  }
  async function showModal(row?: Pick<CatalogRow, 'id'>, seed: Values = {}, detail = false,notifyOpen=false, copy=false) {
    if (saving.value || submitted || !isCurrentSession(session) || !can('query') || (!row && (detail || !can('add')))) return;
    if (row && target === row.id && open.value) return;
    const copyingRule = resource === 'basicWarehouseRule' && !row && copy;
    // 缺失的关联不是“不限”。禁止将不可见的条件、无新增权的条件或优先级默认为全公司规则。
    if (copyingRule && (!seed.warehouseId || !seed.warehouseName || !seed.categoryName || !seed.departmentName ||
      !seed.business || seed.priority == null || missing(true).length)) {
      message.warning('无法完整复制规则，请检查业务、部门、分类、仓库和优先级的查看、新增及来源权限');
      return;
    }
    if (!row && missing(copyingRule).length) {
      message.warning('缺少必填字段修改权限：' + missing(copyingRule).join('、'));
      return;
    }
    close();
    resetTab();
    const request = epoch;
    forceReadOnly.value = detail || (resource === 'basicCountry' && String(row?.id) === '1');
    target = row?.id;
    copyWarehouseRule = copyingRule;
    open.value = true;
    loading.value = !!row;
    try {
      if (row) {
        if (!(await readRecord(row.id, request, detail, notifyOpen)) && request === epoch && isCurrentSession(session)) {
          close();
          reload();
        }
      } else {
        for (const field of fields) {
          if (field.key === 'locations') continue;
          const link = materialLink(resource, field.key);
          if (link) {
            if (canChange(field) && seed[link.label] != null && seed[link.key] != null) {
              Object.assign(draft.value, { [link.key]: seed[link.key], [link.label]: seed[link.label] });
            }
            continue;
          }
          if (copyingRule && field.key === 'name') continue;
          if ((field.key !== 'code' || resource === 'basicCurrency') && canChange(field) && seed[field.key] !== undefined) {
            if (field.linkedId && seed[field.linkedId]) {
              if (!canSelectArchive(user, field.linkedId)) continue;
              draft.value[field.linkedId] = seed[field.linkedId];
            }
            Object.assign(draft.value, { [field.key]: seed[field.key] });
          }
        }
        if (resource === 'materialItem' || resource === 'materialAccessory') {
          draft.value = JSON.parse(JSON.stringify(draft.value));
          rowColumns.resetCopy(draft.value,rowGroups);
          if (canChange({ key: 'imageIds', title: '物料图片' })) draft.value.imageFiles = seed.imageFiles;
          if (canChange({ key: 'attachmentIds', title: '附件' })) draft.value.attachmentFiles = seed.attachmentFiles;
        }
        if (extra) {
          if (copyingRule) await extra.load(seed.id, seed.version, true);
          else {
            await extra.load();
            if (copy) extra.design.markCopy();
          }
        }
        if (request !== epoch || !isCurrentSession(session)) return;
        design?.reset(seed,true);
        initial.value = { ...draft.value };
      }
    } catch (error) {
      if (request === epoch && isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
        close();
        reload();
      }
    } finally {
      if (request === epoch) loading.value = false;
    }
  }
  async function save(): Promise<Id | false | undefined> {
    if (readOnly.value || blocked.value || !open.value || !formRef.value || saving.value || submitted || loading.value || !isCurrentSession(session)) return;
    const request = epoch;
    const { id, version } = original.value;
    const current = () => request === epoch && open.value && isCurrentSession(session);
    let committed = false;
    let focusInvalid = false;
    saving.value = true;
    try {
      if (extra && !extra.validate()) return;
      if (!onlyExtensions.value) await formRef.value.validateFields();
      if (
        request !== epoch ||
        !isCurrentSession(session) ||
        readOnly.value ||
        !can('query') ||
        !can(id ? 'update' : 'add') ||
        (!id && missing().length)
      )
        return;
      const changeset = changes(fields, draft.value, original.value, canChange);
      const body = extra ? extra.attach(changeset) : changeset;
      if (design && Object.keys(design.patch.value).length) Object.assign(body,{extensions:design.patch.value});
      if (resource === 'materialItem' || resource === 'materialAccessory') {
        const material = materialSelection?.();
        if (material && body.categoryId && material.srmCategoryId) Object.assign(body, { srmCategoryId: material.srmCategoryId });
        if (material?.selectionStamp && (body.categoryId || body.supplierId) && draft.value.supplierId && writable('supplierName')) {
          const { selectionConfirmed, selectionReason, selectionStamp } = material;
          Object.assign(body, { selectionConfirmed, selectionReason, selectionStamp });
        }
        writableMaterialRows(body, !!id, (key) => {
          if (key === 'locationSpecName' && !view('specifications')) return false;
          if (key === 'locationColorCode' && !view('colors')) return false;
          return user.canViewField(resource, key) && user.canEditField(resource, key);
        });
        for (const key of rowGroups) {
          const rows=Reflect.get(body,key);
          if (Array.isArray(rows)) {
            const clean=[...rows];
            rowColumns.prepare(key,draft.value,original.value,clean);
            Reflect.set(body,key,clean);
          }
        }
      }
      const config=(design ?? extra?.design)?.actionConfig();
      const extraArgs=config?[config] as const:[] as const;
      if (id && !Object.keys(body).length) {
        message.info('没有需要保存的修改');
        return;
      }
      const activeTab = tab.value;
      const restore = panel.value?.captureScroll?.();
      submitted = true;
      let savedId = id;
      if (id && version !== undefined) {
        if (extra && onlyExtensions.value && !['productApplication', 'basicFreight', 'basicTrade'].includes(resource)) await extra.saveOnly();
        else await api.update({ id, version, ...body },...extraArgs);
      } else if (!id) savedId = (await api.create(body,...extraArgs))?.data;
      else throw new Error('编辑数据没有版本号，请刷新后再操作');
      committed = true;
      if (!current()) return;
      // 写入成功后只能按本次返回的主键回读，不能用列表顺序推测新档案或沿用复制来源。
      if (typeof savedId !== 'string' || savedId.trim() !== savedId || !savedId || savedId === '0') savedId = undefined;
      target = savedId;
      copyWarehouseRule = false;
      let loaded = false;
      try {
        loaded = !!savedId && await readRecord(savedId, request, false, false, { version });
      } catch (error) {
        if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
      }
      if (!current()) return;
      if (loaded && !unavailable.value) {
        if (tabs.value.includes(activeTab)) tab.value = activeTab;
        await nextTick();
        if (current() && !unavailable.value) {
          formRef.value?.clearValidate?.();
          panel.value?.resetChanges?.();
          await restore?.();
        }
      }
      if (!current()) return;
      if (!loaded || unavailable.value) {
        clearUnavailable();
        blocked.value = savedId ? '已保存，无法读取最新的完整档案，请关闭后刷新列表核对' : '已保存，未取得档案编号，请关闭后刷新列表核对';
        message.warning(blocked.value);
        if (can('query')) reload(savedId, false);
        return false;
      }
      message.success('保存成功');
      reload(savedId, !!id && Object.keys(body).some((key) => key !== 'extensions'));
      return savedId;
    } catch (error) {
      if (request !== epoch || !isCurrentSession(session) || isStaleSessionError(error)) return;
      if (committed || unavailable.value) {
        errorReporter.captureError(error);
        blocked.value = committed ? '已保存，刷新页面内容时出错，请关闭后刷新列表核对' : '权限已变化，请关闭后刷新列表核对';
        message.warning(blocked.value);
        return false;
      }
      if (error && typeof error === 'object' && 'errorFields' in error) {
        const first = Array.isArray(error.errorFields) && error.errorFields[0]?.name?.[0];
        if (first) {
          if (tabs.value.length) revealField(first);
          focusInvalid = true;
        }
        return;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      else if (code === 30038 || (id && (code === 30002 || code === 30005))) {
        blocked.value = '数据或权限已发生变化，请核对修改，并关闭窗口后重新查询';
      }
    } finally {
      if (request === epoch && !isCurrentSession(session)) close();
      submitted = false;
      saving.value = false;
      // 提交期间表单会禁用交互，解除后再聚焦校验失败的控件。
      if (focusInvalid) {
        await nextTick();
        if (current() && !saving.value) {
          const root = formRef.value?.$el as HTMLElement | undefined;
          const item = root?.querySelector<HTMLElement>('.ant-form-item-has-error');
          item?.scrollIntoView({ block: 'center' });
          item?.querySelector<HTMLElement>('input,textarea')?.focus({ preventScroll: true });
        }
      }
    }
  }
  return {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    onlyExtensions,
    revealField,
    blocked,
    unavailable,
    formRef,
    open,
    saving,
    loading,
    title,
    panelTitle,
    tab,
    tabs,
    dirty,
    readOnly,
    details,
    draft,
    original,
    initial,
    writable,
    view,
    save,
    showModal,
    close,
  };
}

// 关联名称只取本次查询可见的档案；停用记录仍能回显，不能用仅含启用项的下拉替代。
export function useCatalogNames(
  sourceResource: 'productColorCategory' | 'productSizeGroup' | 'materialCategory',
  visible: () => boolean,
  refresh: () => Promise<void>
) {
  const source = useCatalogAccess(sourceResource);
  const names = ref(new Map<Id, string>());
  const nameError = ref(false);
  const pickerKey = ref(0);
  let request = 0;
  onBeforeUnmount(() => {
    request++;
  });
  async function refreshNames() {
    if (!source.can('query') || !visible() || !('queryList' in source.api)) return;
    const session = captureSession();
    const seq = ++request;
    try {
      const { data } = await source.api.queryList();
      if (!isCurrentSession(session) || seq !== request || !visible()) return;
      names.value = new Map(data.map((row) => [row.id, source.label(row)]));
      nameError.value = false;
    } catch (error) {
      if (seq !== request || !isCurrentSession(session) || isStaleSessionError(error)) return;
      names.value.clear();
      nameError.value = true;
      errorReporter.captureError(error);
    }
  }
  function reload() {
    pickerKey.value++;
    void refreshNames();
    void refresh();
  }
  return { names, nameError, pickerKey, reload };
}
