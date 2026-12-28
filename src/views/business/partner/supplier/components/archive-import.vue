<!--
  * 供应商档案 Excel 导入弹窗组件（复用公共 ExcelImport，支持普通 31 列与多语言 6 列双模式）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <ExcelImport
    ref="standardImportRef"
    title="导入供应商档案（31 列普通模板）"
    :columns="standardColumns"
    :guidance="subjectGuidance"
    :api="supplierImportApi"
    @success="handleSuccess"
  />
  <ExcelImport
    ref="translationImportRef"
    title="导入供应商多语言（6 列译名模板）"
    :columns="TRANSLATION_COLUMNS"
    :api="supplierTranslationImportApi"
    @success="handleSuccess"
  />
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { canSelectSubject } from '/@/components/business/delivery/linked-archive';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { supplierImportApi, supplierTranslationImportApi } from '/@/api/business/partner/supplier/supplier-api';
  import type { PartnerSupplierImportRow, PartnerTranslationImportRow } from '/@/api/business/partner/supplier/supplier-model';

  export type SupplierImportMode = 'standard' | 'translation';

  const emit = defineEmits<{
    success: [mode: SupplierImportMode];
  }>();

  /** 严格对齐后端 PartnerSupplierImporter 的 31 列顺序 */
  const STANDARD_COLUMNS: ExcelImportColumn<PartnerSupplierImportRow>[] = [
    { field: 'supplierType', title: '类型', width: 120 },
    { field: 'name', title: '名称', width: 180 },
    { field: 'code', title: '编码', width: 150 },
    { field: 'shortName', title: '简称', width: 150 },
    { field: 'bankName1', title: '开户银行', width: 180 },
    { field: 'bankAccount1', title: '银行账号', width: 180 },
    { field: 'payee', title: '收款人', width: 150 },
    { field: 'contactPhone', title: '联系电话', width: 150 },
    { field: 'address', title: '联系地址', width: 220 },
    { field: 'remark', title: '备注', width: 200 },
    { field: 'supplierCategory', title: '供应商分类', width: 140 },
    { field: 'firstCategoryName', title: '一级分类', width: 140 },
    { field: 'firstCategoryCode', title: '一级分类编码', width: 140 },
    { field: 'secondCategoryName', title: '二级分类', width: 140 },
    { field: 'secondCategoryCode', title: '二级分类编码', width: 140 },
    { field: 'thirdCategoryName', title: '三级分类', width: 140 },
    { field: 'thirdCategoryCode', title: '三级分类编码', width: 140 },
    { field: 'contactName', title: '联系人', width: 130 },
    { field: 'taxRate', title: '税率', width: 120 },
    { field: 'payType', title: '付款方式', width: 140 },
    { field: 'invoiceTax', title: '票点', width: 120 },
    { field: 'enterpriseTaxNumber', title: '企业税号', width: 180 },
    { field: 'invoiceType', title: '发票类型', width: 150 },
    { field: 'extendStr1', title: '备用字段1', width: 160 },
    { field: 'deliveryType', title: '交货方式', width: 140 },
    { field: 'exchangeRate', title: '汇率',width:170 },
    { field: 'orderCompanies', title: '接单公司',width:170 },
    { field: 'currency', title: '币种',width:170 },
    { field: 'country', title: '国家地区',width:170 },
    { field: 'covenantName', title: '合同条款',width:170 },
    { field: 'voucherSubjectName', title: '凭证科目', width: 180 },
  ];

  const user = useUserStore();
  const subjectGuidance = computed(() => {
    if (!user.canViewField('partnerSupplier', 'voucherSubjectId') || !canSelectSubject(user)) return;
    const create = user.hasPermission('partner:supplier:create') && user.canEditField('partnerSupplierCreate', 'voucherSubjectId');
    const update = user.hasPermission('partner:supplier:update') && user.canEditField('partnerSupplier', 'voucherSubjectId');
    if (!create && !update) return;
    const scope = create && update ? '' : create ? '仅新增供应商可填此列。' : '仅按编码更新已有供应商时可填此列。';
    return '凭证科目请填写「编码 · 名称」或唯一的已审科目名称。' + scope;
  });
  const standardColumns = computed(() => STANDARD_COLUMNS.filter(({ field }) => field !== 'voucherSubjectName' || !!subjectGuidance.value));

  /** 严格对齐后端 PartnerTranslationImporter 的 6 列顺序 */
  const TRANSLATION_COLUMNS: ExcelImportColumn<PartnerTranslationImportRow>[] = [
    { field: 'code', title: '编号', width: 160 },
    { field: 'name', title: '名称', width: 200 },
    { field: 'nameTw', title: '繁体中文', width: 200 },
    { field: 'nameEn', title: '英语', width: 220 },
    { field: 'nameVi', title: '越南语', width: 220 },
    { field: 'nameJa', title: '日语', width: 220 },
  ];

  const standardImportRef = ref<{ open: () => void }>();
  const translationImportRef = ref<{ open: () => void }>();
  const activeMode = ref<SupplierImportMode>('standard');

  /** 打开指定模式的导入面板 */
  function open(mode: SupplierImportMode = 'standard') {
    activeMode.value = mode;
    if (mode === 'translation') {
      translationImportRef.value?.open();
      return;
    }
    standardImportRef.value?.open();
  }

  function handleSuccess() {
    emit('success', activeMode.value);
  }

  defineExpose({ open });
</script>
